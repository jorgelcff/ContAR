import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import AvatarCreatorModal from './AvatarCreatorModal';
import TransformControls from './TransformControls';
import AudioPanel from './AudioPanel';
import ReadyCharacters from './ReadyCharacters';
import DialoguePanel from './DialoguePanel';
import SecondCharacterPanel from './SecondCharacterPanel';
import { TONE } from './dialogueStyles';
import Icon from './Icon';
import StoryQrModal from './StoryQrModal';
import MobileStoryScenes from './MobileStoryScenes';
import { TooltipIcon } from './Tooltip';
import { useSceneStore } from '../../store/useSceneStore';
import { keepCharacter, uploadModel } from '../../api/sceneApi';
import { useToast } from '../../context/ToastContext';
import { useAuth } from '../../auth/AuthContext';
import { canonicalModelUrl, isAvaturnUrl } from '../../utils/modelUrl';
import { fileTitle, MAX_MODEL_MB, MAX_PICKED_MB, optimizeModel } from '../../utils/optimizeModel';

// Cloudinary's free plan refuses more than this. Checked after compressing, so
// a larger file gets a chance to fit.

// The two less-travelled ways in, kept under "more options".
const AVATAR_CREATORS = [
  { id: 'characterstudio', labelKey: 'acCharacterStudio', icon: 'palette' },
  { id: 'valid',           labelKey: 'acValid',           icon: 'avatar' },
];

const TAB_DEFS = [
  { id: 'avatar',   labelKey: 'tabAvatar',   icon: 'avatar' },
  { id: 'fala',     labelKey: 'tabFala',     icon: 'speech' },
  { id: 'cena',     labelKey: 'tabCena',     icon: 'scene' },
  { id: 'historia', labelKey: 'tabHistoria', icon: 'story' },
];

// Animations the user has uploaded before, so a story that reuses one does not
// mean uploading the same file per scene. Kept on the device: the upload
// endpoint has no listing, and this covers the case that actually hurts —
// building several scenes in a row.
// The four the interface speaks; the backend drops anything else.
const NARRATION_LANGUAGES = [
  { code: 'pt', label: 'PT' },
  { code: 'en', label: 'EN' },
  { code: 'es', label: 'ES' },
  { code: 'fr', label: 'FR' },
];

/** How tall the drawer is while the stage is above it, not behind it. */
const SHARED_DRAWER = '46dvh';

const VRMA_RECENTS_KEY = 'contar:vrma-recents';

// One solid button per tab — the next thing to do there. When every button was
// solid urucum, none of them was the main one.
const PRIMARY = 'flex w-full min-h-12 items-center justify-center gap-2 rounded-lg bg-cyan-700 px-4 text-sm font-semibold text-white transition-colors hover:bg-cyan-600 disabled:opacity-50';
const SECONDARY = 'flex min-h-10 pointer-coarse:min-h-11 items-center justify-center gap-2 rounded-lg border border-gray-600 px-3 text-sm font-medium text-gray-200 transition-colors hover:bg-gray-700 disabled:opacity-50';
const FIELD = 'w-full rounded-lg border border-gray-600 bg-gray-900 px-3 py-2.5 text-sm text-white placeholder-gray-400 focus:border-cyan-500 focus:outline-none';
const HEADING = 'text-sm font-semibold text-gray-200';
/** A chosen chip is ink on paper (or the reverse), so it never reads as a button to press. */
const chip = (selected) => `rounded-lg px-3 py-1.5 text-sm font-medium transition-colors pointer-coarse:min-h-11 ${
  selected ? 'bg-gray-200 text-gray-900' : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
}`;


/** The panel's scrolling part. Another tab, or character, starts from its top. */
function Scroller({ of, children }) {
  const ref = useRef(null);
  useEffect(() => { if (ref.current) ref.current.scrollTop = 0; }, [of]);
  return <div ref={ref} className="flex-1 overflow-y-auto p-4 flex flex-col gap-5">{children}</div>;
}

/** Everything an author can do without: closed until asked for. */
function More({ label, children }) {
  const [open, setOpen] = useState(false);
  return (
    <details className="group border-t border-gray-700 pt-3" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="flex cursor-pointer list-none items-center gap-1.5 py-1 text-sm font-medium text-gray-300 hover:text-gray-100 [&::-webkit-details-marker]:hidden">
        <Icon name="chevron-right" className="h-4 w-4 transition-transform group-open:rotate-90" />
        {label}
      </summary>
      {open && <div className="flex flex-col gap-5 pt-3">{children}</div>}
    </details>
  );
}

export default function LeftPanel({
  onAddCurrentSceneToStory,
  onAddSceneIdToStory,
  onSaveStory,
  onPublishStory,
  onUnpublishStory,
  isStorySaving,
  isStoryLinked,
  isStoryPublic,
  audio,
  vrmaUrl,
  onLoadVrma,
  mobilePanelTab,
  onMobilePanelClose,
  onStageShared,
  onMobileTab,
  textDisplayMode = 'bubble',
  onTextDisplayModeChange,
  avatarClips = [],
  jawApi,
}) {
  const { t } = useTranslation();
  const { addToast } = useToast();
  const { user } = useAuth();
  const TABS = TAB_DEFS.map((tab) => ({ ...tab, label: t(tab.labelKey) }));
  const CREATORS = AVATAR_CREATORS.map((c) => ({ ...c, label: t(c.labelKey) }));

  const {
    avatarUrl, setAvatarUrl,
    transform, setTransform, setFullTransform,
    posePreset, setPosePreset,
    speechText, setSpeechText,
    narrationLanguage, editingLanguage, setEditingLanguage, filledNarrationLanguages,
    lipsyncCapability,
    sceneTitle, setSceneTitle,
    storyTitle, setStoryTitle,
    storyDescription, setStoryDescription,
    currentSceneId,
    currentStoryId: linkedStoryId,
    animSpeed, setAnimSpeed,
    animLoopOnce, setAnimLoopOnce,
    vrmExpression, setVrmExpression,
  } = useSceneStore();

  const DEFAULT_TRANSFORM = { positionX: 0, positionY: 0, positionZ: 0, rotationX: 0, rotationY: 0, rotationZ: 0, scale: 1 };
  // Per-pose transform memory: keyed by pose name, values are transform objects.
  // Initialized with the current pose's transform so an existing scene's settings aren't lost.
  const [transformByPose, setTransformByPose] = useState(() => ({ [posePreset]: { ...transform } }));

  const handlePoseChange = (newPose) => {
    setTransformByPose((prev) => ({ ...prev, [posePreset]: { ...transform } }));
    setFullTransform(transformByPose[newPose] ?? DEFAULT_TRANSFORM);
    setPosePreset(newPose);
  };

  const handleResetTransform = () => {
    setTransformByPose((prev) => ({ ...prev, [posePreset]: DEFAULT_TRANSFORM }));
    setFullTransform(DEFAULT_TRANSFORM);
  };

  const handleNewScene = () => {
    if (!window.confirm(t('lpNewSceneConfirm'))) return;
    audio?.stop?.();
    setSpeechInput('');
    setTransformByPose({ idle: DEFAULT_TRANSFORM });
    const hasStory = useSceneStore.getState().storyScenes.length > 0;
    const keepAvatarUrl = hasStory ? avatarUrl : '';
    setUrlInput(keepAvatarUrl);
    useSceneStore.setState({
      currentSceneId: '',
      avatarUrl: keepAvatarUrl,
      speechText: '',
      sceneTitle: '',
      posePreset: 'idle',
      narrativeAudioUrl: '',
      transform: DEFAULT_TRANSFORM,
      timelineBlocks: [],
      dialogueLines: [],
      ...(hasStory ? {} : { second: null, voices: [{}, {}] }),
    });
  };

  const [activeTab, setActiveTab] = useState('avatar');
  // Narration or dialogue in the Fala tab: what the author picked for this
  // scene, else dialogue when the scene already has one.
  const [falaChoice, setFalaChoice] = useState({ scene: null, mode: null });
  // A new scene gets its id on the first autosave: the choice made before
  // that goes with it.
  // Which character the Characters tab is on: '' for the first, or the second's
  // view, 'choose' or 'adjust'. Of one scene, like the choice above.
  const [secondSetup, setSecondSetup] = useState({ scene: null, view: '' });
  const [secondUploading, setSecondUploading] = useState(false);
  // The ready characters show by themselves while the scene has none. Once one
  // is picked they stay, or trying the next one would take an extra tap.
  const [readyOpen, setReadyOpen] = useState(null);
  const [falaScene, setFalaScene] = useState(currentSceneId);
  if (falaScene !== currentSceneId) {
    setFalaScene(currentSceneId);
    if (falaScene !== '') setReadyOpen(null);
    if (falaScene === '' && falaChoice.scene === '') setFalaChoice((c) => ({ ...c, scene: currentSceneId }));
    if (falaScene === '' && secondSetup.scene === '') setSecondSetup((c) => ({ ...c, scene: currentSceneId }));
  }
  const { dialogueLines, second: secondCharacter } = useSceneStore();
  const sceneHasDialogue = Boolean(secondCharacter) || dialogueLines.length > 0;
  const falaMode = (falaChoice.scene === currentSceneId && falaChoice.mode) || (sceneHasDialogue ? 'dialogue' : 'narration');
  const linesHere = dialogueLines.some((l) => String(l.line?.[editingLanguage]?.text || '').trim() || l.line?.[editingLanguage]?.audioUrl);

  // Sync desktop tab when mobile nav changes
  useEffect(() => {
    if (mobilePanelTab) setActiveTab(mobilePanelTab);
  }, [mobilePanelTab]);

  // Avatar tab state
  const [urlInput, setUrlInput] = useState(avatarUrl);
  const [showCreatorModal, setShowCreatorModal]             = useState(false);
  const [selectedCreator, setSelectedCreator]     = useState('avaturn');
  const [isUploadingGlb, setIsUploadingGlb] = useState(false);
  const localGlbInputRef = useRef(null);
  const localBlobUrlRef = useRef('');
  const vrmaInputRef = useRef(null);
  const vrmaBlobUrlRef = useRef('');

  // Fala tab state
  const [speechInput, setSpeechInput] = useState(speechText);
  // Which languages already have something recorded or written, so the picker
  // can show at a glance what is still missing.
  const filledLanguages = filledNarrationLanguages();

  // História tab state
  const [manualSceneId, setManualSceneId] = useState('');
  const [copiedStory, setCopiedStory] = useState(false);
  const [showStoryQr, setShowStoryQr] = useState(false);

  useEffect(() => { setUrlInput(avatarUrl || ''); }, [avatarUrl]);
  // Keep the speech input in sync with the store — e.g. when a scene is loaded
  // for editing, its narration text should appear in the field, ready to edit.
  // Also on a language change: without it, switching languages left whatever
  // was in the box still sitting there, so the Portuguese draft looked like it
  // had become the English one.
  useEffect(() => { setSpeechInput(speechText || ''); }, [speechText, editingLanguage]);

  useEffect(() => () => {
    if (localBlobUrlRef.current) {
      const activeBlobUrl = localBlobUrlRef.current;
      const currentAvatarUrl = useSceneStore.getState().avatarUrl;
      if (currentAvatarUrl !== activeBlobUrl) {
        URL.revokeObjectURL(activeBlobUrl);
        localBlobUrlRef.current = '';
      }
    }
    if (vrmaBlobUrlRef.current) {
      URL.revokeObjectURL(vrmaBlobUrlRef.current);
      vrmaBlobUrlRef.current = '';
    }
  }, []);

  // ── Avatar handlers ────────────────────────────────────────
  // "Meus personagens" is a convenience: failing to add to it must never get
  // in the way of the scene.
  const remember = (url, { name = '', source = '', thumbUrl = '' } = {}) => {
    if (user && /^https?:/i.test(url)) keepCharacter({ url, name, source, thumbUrl }).catch(() => {});
  };

  const handleLoad = () => {
    const url = canonicalModelUrl(urlInput);
    if (!url) return;
    setUrlInput(url);
    setAvatarUrl(url);
    remember(url, { source: 'link' });
  };

  /**
   * Shows a file at once, compresses it, uploads it, and swaps in the address
   * that lasts. One path for every file: CharacterStudio's import used to stop
   * at the blob address, which is gone when the page is.
   *
   * `shown` is an address already on stage that works by itself: then the copy
   * is made in the background, and a failure is not worth a message.
   */
  const adoptFile = async (file, meta, shown = '') => {
    // Prevent a second upload while one is already in flight
    if (isUploadingGlb) return;
    const tooLarge = (bytes) => addToast(t('lpModelTooLarge', { size: (bytes / 1024 / 1024).toFixed(1), max: MAX_MODEL_MB }), 'error', 8000);
    if (file.size > MAX_PICKED_MB * 1024 * 1024) { if (!shown) tooLarge(file.size); return; }

    if (localBlobUrlRef.current) URL.revokeObjectURL(localBlobUrlRef.current);
    localBlobUrlRef.current = shown ? '' : URL.createObjectURL(file);
    const blobUrl = localBlobUrlRef.current;
    if (!shown) {
      setUrlInput(blobUrl);
      setAvatarUrl(blobUrl);
    }

    setIsUploadingGlb(true);
    let size = file.size;
    try {
      const smaller = await optimizeModel(file);
      size = smaller.size;
      if (size > MAX_MODEL_MB * 1024 * 1024) { if (shown) remember(shown, meta); else tooLarge(size); return; }
      const serverUrl = await uploadModel(smaller);
      remember(serverUrl, meta);
      // Another character may have been chosen meanwhile; that choice stands.
      if (useSceneStore.getState().avatarUrl === (shown || blobUrl)) {
        setUrlInput(serverUrl);
        setAvatarUrl(serverUrl);
      }
      if (blobUrl) URL.revokeObjectURL(blobUrl);
      if (localBlobUrlRef.current === blobUrl) localBlobUrlRef.current = '';
      // Warn if the returned URL is localhost (backend BACKEND_URL env var not configured)
      if (/localhost|127\.0\.0\.1/.test(serverUrl)) {
        addToast('Avatar salvo localmente. Configure BACKEND_URL no servidor para persistência em produção.', 'warning', 8000);
      } else {
        addToast(t('epAvatarSaved'), 'success');
      }
    } catch (err) {
      const status = err?.response?.status;
      if (shown) {
        remember(shown, meta);
      } else if (status === 413) {
        tooLarge(size);
      } else if (status === 401 || status === 403) {
        addToast(t('lpModelUploadAuth'), 'error', 6000);
      } else if (status === 429) {
        addToast(t('lpModelUploadRateLimit'), 'warning', 6000);
      } else {
        addToast(t('lpModelUploadFailed'), 'warning', 6000);
      }
    } finally {
      setIsUploadingGlb(false);
    }
  };

  const handleCharacterPicked = (url, meta = {}) => {
    setShowCreatorModal(false);
    if (meta.file) {
      URL.revokeObjectURL(url);
      adoptFile(meta.file, { source: meta.source, name: fileTitle(meta.file) });
      return;
    }
    if (!meta.exported || !isAvaturnUrl(url)) {
      const address = canonicalModelUrl(url);
      setUrlInput(address);
      setAvatarUrl(address);
      remember(address, meta);
      return;
    }
    // Fresh out of Avaturn, which can answer an edit with the address it gave
    // before: the stamp keeps the browser from showing the old look. Nobody
    // else needs it, and it made every pick a new download (utils/modelUrl.js).
    const stamped = `${url}${url.includes('?') ? '&' : '?'}_t=${Date.now()}`;
    setUrlInput(url);
    setAvatarUrl(stamped);
    // Then a compressed copy of our own takes its place. Visitors download the
    // small one, and the story does not depend on another service staying up.
    if (!user) return;
    fetch(stamped)
      .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.blob(); })
      .then((blob) => adoptFile(new File([blob], 'avaturn.glb', { type: 'model/gltf-binary' }), { source: 'avaturn' }, stamped))
      .catch(() => remember(stamped, meta));
  };

  const handlePickLocalGlb = () => localGlbInputRef.current?.click();

  const handleLocalGlbChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const lower = file.name.toLowerCase();
    const valid = lower.endsWith('.glb') || lower.endsWith('.vrm')
      || file.type === 'model/gltf-binary' || file.type === 'model/vrm'
      || file.type === 'application/octet-stream';
    e.target.value = '';
    if (valid) await adoptFile(file, { source: 'upload', name: fileTitle(file) });
  };

  const [vrmaRecents, setVrmaRecents] = useState(() => {
    try {
      const raw = JSON.parse(localStorage.getItem(VRMA_RECENTS_KEY) || '[]');
      return Array.isArray(raw) ? raw.filter((r) => r?.url && r?.name).slice(0, 5) : [];
    } catch { return []; }
  });

  const rememberVrma = (name, url) => {
    // Blob URLs die with the page, so only a real uploaded one is worth keeping.
    if (!url || url.startsWith('blob:')) return;
    setVrmaRecents((prev) => {
      const next = [{ name, url }, ...prev.filter((r) => r.url !== url)].slice(0, 5);
      try { localStorage.setItem(VRMA_RECENTS_KEY, JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  };

  const handleVrmaChange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    // Preview from a blob straight away, then swap in the uploaded URL. Without
    // the upload the animation only existed for the life of the page, so a
    // scene saved with a custom .vrma reopened without it.
    if (vrmaBlobUrlRef.current) URL.revokeObjectURL(vrmaBlobUrlRef.current);
    const blobUrl = URL.createObjectURL(file);
    vrmaBlobUrlRef.current = blobUrl;
    onLoadVrma?.(blobUrl);

    try {
      const serverUrl = await uploadModel(file);
      URL.revokeObjectURL(blobUrl);
      vrmaBlobUrlRef.current = '';
      onLoadVrma?.(serverUrl);
      rememberVrma(file.name.replace(/\.vrma$/i, ''), serverUrl);
    } catch (err) {
      // Keep the blob so the animation still plays this session, but say so —
      // it will not survive a reload.
      const status = err?.response?.status;
      addToast(
        status === 413 ? t('lpModelTooLarge', { size: (file.size / 1024 / 1024).toFixed(1), max: 10 })
          : t('lpVrmaUploadFailed'),
        'warning',
        6000,
      );
    }
  };

  const handleClearVrma = () => {
    if (vrmaBlobUrlRef.current) {
      URL.revokeObjectURL(vrmaBlobUrlRef.current);
      vrmaBlobUrlRef.current = '';
    }
    onLoadVrma?.('');
  };

  // ── Speech handlers ─────────────────────────────────────────
  const handleAddSpeech = () => setSpeechText(speechInput.trim());
  const speechIsUnsaved = speechInput.trim() !== String(speechText || '').trim();
  // Voicing the line also commits it: having to press "set text" first, and
  // hearing the old line when you forgot, was a step nobody needed.
  const withSpeechSaved = (speak) => (text, ...rest) => {
    if (speechIsUnsaved) handleAddSpeech();
    return speak(text, ...rest);
  };
  const showReady = readyOpen ?? !avatarUrl;
  const secondView = secondSetup.scene === currentSceneId ? secondSetup.view : '';
  const openSecond = (view) => setSecondSetup({ scene: currentSceneId, view });
  // On a phone the open tab belongs to the page's bottom bar.
  const goToTab = (id) => { setActiveTab(id); if (mobilePanelTab) onMobileTab?.(id); };

  const openCreator = (id) => { setSelectedCreator(id); setShowCreatorModal(true); };

  // What each tab already has, shown on the tab itself.
  const tabDone = {
    avatar: Boolean(avatarUrl),
    fala: Boolean(speechText || audio?.audioUrl),
    cena: Boolean(currentSceneId),
    historia: Boolean(isStoryPublic),
  };
  const handleClearSpeech = () => { setSpeechInput(''); setSpeechText(''); };

  // ── Story handlers ──────────────────────────────────────────
  const storyShareUrl = linkedStoryId
    ? `${window.location.origin}/story/${encodeURIComponent(linkedStoryId)}`
    : '';

  const copyStoryLink = async () => {
    if (!storyShareUrl) return;
    try { await navigator.clipboard.writeText(storyShareUrl); } catch { /* ignore */ }
    setCopiedStory(true);
    setTimeout(() => setCopiedStory(false), 1500);
  };

  // Desktop only: on a phone the bottom bar is the tab bar, and the drawer
  // repeating it showed the same four tabs twice.
  const tabBar = (
      <div data-tour="panel-tabs" className="flex shrink-0 border-b border-gray-700">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            data-tour={`tab-${tab.id}`}
            onClick={() => setActiveTab(tab.id)}
            className={`relative flex flex-auto flex-col px-1 items-center gap-1 border-b-2 py-2.5 text-sm font-medium transition-colors ${
              activeTab === tab.id
                ? 'border-cyan-400 text-white'
                : 'border-transparent text-gray-400 hover:text-gray-200'
            }`}
          >
            <span className="relative">
              <Icon name={tab.icon} className="h-5 w-5" />
              {tabDone[tab.id] && (
                <span className="absolute -right-2.5 -top-1 rounded-full bg-gray-800 text-emerald-400">
                  <Icon name="check" className="h-3.5 w-3.5" />
                </span>
              )}
            </span>
            {tab.label}
          </button>
        ))}
      </div>
  );

  // ── Shared inner content ─────────────────────────────────────
  const innerContent = (
    <>
      {/* Tab content */}
      <Scroller of={`${activeTab}|${secondView}`}>

        {/* ══ AVATAR TAB ══════════════════════════════════════ */}
        {activeTab === 'avatar' && (
          <div role="radiogroup" aria-label={t('dlgOnStage')} className="grid grid-cols-2 gap-1 rounded-lg bg-gray-900 p-1">
            {[0, 1].map((n) => {
              const on = n === (secondView ? 1 : 0);
              return (
                <button
                  key={n}
                  role="radio"
                  aria-checked={on}
                  onClick={() => openSecond(n ? (secondCharacter ? 'adjust' : 'choose') : '')}
                  className={`flex min-h-11 items-center justify-center gap-2 rounded-md px-1 text-sm font-semibold ${on ? 'bg-gray-200 text-gray-900' : 'text-gray-300 hover:bg-gray-700'}`}
                >
                  <span aria-hidden className={`h-2.5 w-2.5 shrink-0 rounded-full ${TONE[n].dot}`} />
                  {n && !secondCharacter ? '+ ' : ''}{t(n ? 'dlgSecondShort' : 'dlgFirst')}
                </button>
              );
            })}
          </div>
        )}
        {activeTab === 'avatar' && secondView && (
          <SecondCharacterPanel
            view={secondView}
            onView={openSecond}
            onRemoved={() => openSecond('')}
            onWriteLines={() => { setFalaChoice({ scene: currentSceneId, mode: 'dialogue' }); goToTab('fala'); }}
            uploading={secondUploading}
            setUploading={setSecondUploading}
          />
        )}
        {activeTab === 'avatar' && !secondView && (
          <>
            <div className="flex flex-col gap-2">
              <button
                type="button"
                aria-expanded={showReady}
                onClick={() => setReadyOpen(!showReady)}
                className="flex min-h-11 items-center gap-1.5 text-left text-sm font-semibold text-gray-200 hover:text-white"
              >
                <Icon name="chevron-right" className={`h-4 w-4 transition-transform ${showReady ? 'rotate-90' : ''}`} />
                {t('rcTitle')}
              </button>
              {showReady && (
                <>
                  <ReadyCharacters
                    current={avatarUrl}
                    onSelect={(url) => { setReadyOpen(true); setUrlInput(url); setAvatarUrl(url); }}
                  />
                  <p className="text-xs text-gray-400">
                    {t('rcCredit')}{" "}
                    <a href={`${import.meta.env.BASE_URL}licenses.txt`} target="_blank" rel="noreferrer" className="underline">{t('licencesLink')}</a>
                  </p>
                </>
              )}
            </div>

            <div className="flex flex-col gap-2">
              <p className={HEADING}>{t('rcOther')}</p>
              <button data-tour="avatar-upload" onClick={() => openCreator('avaturn')} className={PRIMARY}>
                {avatarUrl ? t('editAvatar') : t('openAvatarCreator')}
              </button>
              <div className="grid grid-cols-2 gap-2">
                <button onClick={() => openCreator('gallery')} className={SECONDARY}>{t('lpGallery')}</button>
                <button onClick={() => openCreator('mine')} className={SECONDARY}>{t('mcTitle')}</button>
              </div>
              <button onClick={handlePickLocalGlb} disabled={isUploadingGlb} title="GLB / VRM" className={SECONDARY}>
                <Icon name="upload" className="h-4 w-4" />
                {isUploadingGlb ? t('uploading') : t('lpUploadModel')}
              </button>
            </div>

            <input ref={localGlbInputRef} type="file" accept=".glb,.vrm,model/gltf-binary,model/vrm" onChange={handleLocalGlbChange} className="hidden" />

            {/* Opens in a full-screen modal (Avaturn's SDK needs a sizable container) */}
            {showCreatorModal && (
              <AvatarCreatorModal
                creator={selectedCreator}
                onExport={handleCharacterPicked}
                onClose={() => setShowCreatorModal(false)}
              />
            )}

            {/* Pose */}
            <div data-tour="pose-selector" className="flex flex-col gap-2">
              <div className="flex items-center gap-1">
                <p id="pose-selector-label" className={HEADING}>{t('lpPoseHeading')}</p>
                <TooltipIcon text={t('lpPoseTooltip')} />
              </div>
              {/* Named by the heading above it: a <p> sitting next to a select
                  looks like a label and is tied to nothing. */}
              <select
                aria-labelledby="pose-selector-label"
                value={posePreset} onChange={(e) => handlePoseChange(e.target.value)}
                className={FIELD}>
                {/* When a model's embedded animation is active, posePreset is
                    "clip:<name>", which matches none of the options below — the
                    browser would then show the first option (idle), making it
                    look like idle was selected. This hidden, matching option
                    keeps the dropdown reflecting the active model animation. */}
                {String(posePreset).startsWith('clip:') && (
                  <option value={posePreset} hidden>
                    {t('lpModelAnimations')}: {avatarClips.find((c) => `clip:${c.index}` === posePreset)?.name || String(posePreset).slice(5)}
                  </option>
                )}
                <optgroup label="Animadas">
                  <option value="idle">{t('poseIdle')}</option>
                  <option value="walk">{t('poseWalk')}</option>
                  <option value="walk_circle">{t('poseWalkCircle')}</option>
                  <option value="slow_run">{t('poseSlowRun')}</option>
                  <option value="run">{t('poseRun')}</option>
                  <option value="dance">{t('poseDance')}</option>
                  <option value="dance_samba">{t('poseDanceSamba')}</option>
                  <option value="speaker">{t('poseSpeaker')}</option>
                  <option value="speaker_wide">{t('poseSpeakerWide')}</option>
                  <option value="speaker_left">{t('poseSpeakerLeft')}</option>
                  <option value="speaker_right">{t('poseSpeakerRight')}</option>
                  <option value="speaker_excited">{t('poseSpeakerExcited')}</option>
                  <option value="speaker_calm">{t('poseSpeakerCalm')}</option>
                  <option value="agree">{t('poseAgree')}</option>
                  <option value="disagree">{t('poseDisagree')}</option>
                  <option value="sad">{t('poseSad')}</option>
                  <option value="sneak">{t('poseSneak')}</option>
                </optgroup>
                <optgroup label="Estáticas">
                  <option value="neutral">{t('poseNeutral')}</option>
                  <option value="wave">{t('poseWave')}</option>
                  <option value="hands_on_hips">{t('poseHandsOnHips')}</option>
                  <option value="salute">{t('poseSalute')}</option>
                  <option value="arms_crossed">{t('poseArmsCrossed')}</option>
                  <option value="think">{t('poseThink')}</option>
                  <option value="point">{t('posePoint')}</option>
                  <option value="bow">{t('poseBow')}</option>
                  <option value="pray">{t('posePray')}</option>
                  <option value="shrug">{t('poseShrug')}</option>
                  <option value="celebrate">{t('poseCelebrate')}</option>
                  <option value="present">{t('posePresent')}</option>
                  <option value="t_pose">{t('poseTPose')}</option>
                </optgroup>
              </select>
            </div>

            {/* Model's own embedded animations — selectable directly, in
                addition to the Mixamo-based poses above. */}
            {avatarClips.length > 0 && (
              <div className="flex flex-col gap-2">
                <div className="flex items-center gap-1">
                  <p className={HEADING}>{t('lpModelAnimations')}</p>
                  <TooltipIcon text={t('lpModelAnimationsTooltip')} />
                </div>
                <div className="flex flex-col gap-1.5">
                  {avatarClips.map(({ name, index }) => {
                    const value = `clip:${index}`;
                    const active = posePreset === value;
                    return (
                      <button
                        key={index}
                        onClick={() => handlePoseChange(value)}
                        title={name}
                        className={`flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-left transition-colors ${
                          active
                            ? 'bg-gray-200 text-gray-900'
                            : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
                        }`}
                      >
                        <Icon name="play" className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* VRM Expressions — only shown for .vrm avatars */}
            {avatarUrl && /\.vrm(\?|$)/i.test(avatarUrl) && (
            <div className="flex flex-col gap-2">
              <p className={HEADING}>{t('lpExpressionVrm')}</p>
              <div className="grid grid-cols-3 gap-1.5">
                {[
                  { value: '',          label: t('lpExprNeutral') },
                  { value: 'happy',     label: t('lpExprHappy') },
                  { value: 'sad',       label: t('lpExprSad') },
                  { value: 'angry',     label: t('lpExprAngry') },
                  { value: 'surprised', label: t('lpExprSurprised') },
                  { value: 'relaxed',   label: t('lpExprRelaxed') },
                ].map(({ value, label }) => (
                  <button
                    key={value}
                    onClick={() => setVrmExpression(value)}
                    className={`py-1.5 rounded-lg text-xs font-medium transition-colors ${
                      (vrmExpression ?? '') === value
                        ? 'bg-gray-200 text-gray-900'
                        : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            )}

            <More label={t('moreOptions')}>
              {/* Animation speed + loop */}
              {(['idle','walk','walk_circle','slow_run','run','dance','dance_samba','speaker','agree','disagree','sad','sneak'].includes(posePreset) || String(posePreset).startsWith('clip:')) && (
                <div className="flex flex-col gap-2">
                  <p className={HEADING}>{t('lpAnimation')}</p>
                  <div className="flex items-center gap-3">
                    <label className="text-xs text-gray-400 w-16 shrink-0">{t('lpSpeed')}</label>
                    <input
                      type="range"
                      min="0.1" max="3" step="0.05"
                      aria-label={t('lpSpeed')}
                      value={animSpeed ?? 1}
                      onChange={(e) => setAnimSpeed(parseFloat(e.target.value))}
                      className="flex-1 accent-cyan-400"
                    />
                    <span className="text-xs text-cyan-300 w-10 text-right">{(animSpeed ?? 1).toFixed(2)}×</span>
                  </div>
                  <label className="flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={animLoopOnce ?? false}
                      onChange={(e) => setAnimLoopOnce(e.target.checked)}
                      className="accent-cyan-400"
                    />
                    <span className="text-xs text-gray-300">{t('lpPlayOnce')}</span>
                  </label>
                </div>
              )}

              <div className="flex flex-col gap-2">
                <p className={HEADING}>{t('lpAvatarByUrl')}</p>
                <input type="text" value={urlInput}
                  onChange={(e) => { setUrlInput(e.target.value); setAvatarUrl(e.target.value); }}
                  placeholder={t('avatarUrl')}
                  className={FIELD}
                />
                <button onClick={handleLoad} className={SECONDARY}>{t('loadAvatar')}</button>
              </div>

              <div className="flex flex-col gap-2">
                <p className={HEADING}>{t('lpOtherCreators')}</p>
                {CREATORS.map((c) => (
                  <button key={c.id} onClick={() => openCreator(c.id)} className={SECONDARY}>{c.label}</button>
                ))}
              </div>

              {/* VRM Animation (.vrma) */}
              {onLoadVrma && (
                <div className="flex flex-col gap-2">
                  <div className="flex items-center gap-1">
                    <p className={HEADING}>{t('lpVrmAnimation')}</p>
                    <TooltipIcon text={t('lpVrmaTooltip')} />
                  </div>
                  <div className="flex gap-2">
                    <button
                      onClick={() => vrmaInputRef.current?.click()}
                      className={`${SECONDARY} flex-1`}
                    >
                      <Icon name="upload" className="w-3.5 h-3.5" /> {t('lpLoadVrma')}
                    </button>
                    {vrmaUrl && (
                      <button
                        onClick={handleClearVrma}
                        className="px-3 py-2 rounded-xl bg-gray-600 hover:bg-gray-500 text-white text-xs transition-colors"
                        title={t('lpRemoveVrmAnim')}
                      >
                        <Icon name="close" className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <input
                    ref={vrmaInputRef}
                    type="file"
                    accept=".vrma"
                    onChange={handleVrmaChange}
                    className="hidden"
                  />
                  {vrmaRecents.length > 0 && (
                    <div className="flex flex-col gap-1">
                      <p className="text-xs text-gray-400">{t('lpVrmaRecent')}</p>
                      <div className="flex flex-wrap gap-1.5">
                        {vrmaRecents.map((item) => (
                          <button
                            key={item.url}
                            onClick={() => onLoadVrma?.(item.url)}
                            title={item.name}
                            className={`max-w-full truncate rounded-lg px-2.5 py-1 text-xs transition-colors ${
                              vrmaUrl === item.url
                                ? 'bg-gray-200 text-gray-900'
                                : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
                            }`}
                          >
                            {item.name}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {vrmaUrl ? (
                    <p className="text-xs text-emerald-400 flex items-center gap-1">
                      <Icon name="check" className="w-3.5 h-3.5" /> {t('lpVrmAnimApplied')}
                    </p>
                  ) : (
                    <p className="text-xs text-gray-400">
                      {t('lpDownloadVrmaAt')}{' '}
                      <a href="https://hub.vroid.com" target="_blank" rel="noreferrer" className="text-cyan-400 underline underline-offset-2">hub.vroid.com</a>
                      {' '}→ Animations
                    </p>
                  )}
                </div>
              )}

              <TransformControls transform={transform} onUpdate={setTransform} onReset={handleResetTransform} />
            </More>
          </>
        )}

        {/* ══ FALA TAB ════════════════════════════════════════ */}
        {activeTab === 'fala' && (
          <>
            {/* One narrator or two characters: the scene plays one or the
                other in a language, so the tab shows one at a time. */}
            <div className="flex flex-col gap-1.5">
              <p id="fala-mode-label" className={HEADING}>{t('falaModeLabel')}</p>
              <div role="radiogroup" aria-labelledby="fala-mode-label" className="grid grid-cols-2 gap-1 rounded-lg bg-gray-900 p-1">
                {[['narration', t('falaModeNarration')], ['dialogue', t('falaModeDialogue')]].map(([value, label]) => (
                  <button
                    key={value}
                    role="radio"
                    aria-checked={falaMode === value}
                    onClick={() => setFalaChoice({ scene: currentSceneId, mode: value })}
                    className={`min-h-10 rounded-md text-sm font-semibold transition-colors pointer-coarse:min-h-11 ${
                      falaMode === value ? 'bg-gray-200 text-gray-900' : 'text-gray-300 hover:bg-gray-700'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <p className="text-xs text-gray-400">{falaMode === 'dialogue' ? t('falaModeDialogueHint') : t('falaModeNarrationHint')}</p>
            </div>

            <div className="flex flex-col gap-3">
              {/* Which language this narration is for. One scene can carry the
                  same line in several, each with its own recording, so a QR
                  code left at a poster serves whoever scans it. The text and
                  audio controls below always act on the language picked here. */}
              <div className="flex flex-col gap-1.5">
                <p className={HEADING}>{falaMode === 'dialogue' ? t('falaLanguage') : t('lpNarrationLanguage')}</p>
                <div className="flex flex-wrap gap-1">
                  {NARRATION_LANGUAGES.map(({ code, label }) => {
                    const filled = filledLanguages.includes(code);
                    const active = editingLanguage === code;
                    return (
                      <button
                        key={code}
                        onClick={() => {
                          // Keep what is in the box before moving on — losing
                          // a typed line to a language switch is not a thing
                          // anyone would expect.
                          if (speechInput !== speechText) setSpeechText(speechInput);
                          setEditingLanguage(code);
                        }}
                        title={code === narrationLanguage ? t('lpNarrationOriginal') : undefined}
                        aria-pressed={active}
                        className={`flex items-center gap-1 ${chip(active)}`}
                      >
                        {label}
                        {code === narrationLanguage && <span aria-hidden className="opacity-70">★</span>}
                        {filled && !active && <Icon name="check" className="h-3 w-3 text-emerald-400" />}
                      </button>
                    );
                  })}
                </div>
                <p className="text-xs text-gray-400">
                  {editingLanguage === narrationLanguage
                    ? t('lpNarrationOriginalHint')
                    : t('lpNarrationTranslationHint')}
                </p>
              </div>

              {falaMode === 'narration' && (<>
              {linesHere && (
                <p role="note" className="flex flex-wrap items-center gap-x-2 rounded-lg bg-amber-900/40 px-3 py-2 text-xs text-amber-100">
                  {t('dlgReplacesNarration', { lang: editingLanguage.toUpperCase() })}
                  <button onClick={() => setFalaChoice({ scene: currentSceneId, mode: 'dialogue' })} className="font-semibold underline underline-offset-2">
                    {t('dlgSeeDialogue')}
                  </button>
                </p>
              )}
              <textarea
                rows={5}
                aria-label={t('speech')}
                value={speechInput}
                onChange={(e) => setSpeechInput(e.target.value)}
                placeholder={t('speechPlaceholder')}
                className={`${FIELD} resize-none`}
              />
              {(speechIsUnsaved || speechText) && (
                <div className="flex gap-2">
                  {speechIsUnsaved && (
                    <button onClick={handleAddSpeech} className={`${SECONDARY} flex-1`}>{t('addSpeech')}</button>
                  )}
                  {speechText && (
                    <button onClick={handleClearSpeech} className={SECONDARY}>{t('clearSpeech')}</button>
                  )}
                </div>
              )}
              </>)}
            </div>

            {falaMode === 'dialogue' && <DialoguePanel language={editingLanguage} uploading={secondUploading} onSetup={(view) => { openSecond(view); goToTab('avatar'); }} />}

            {falaMode === 'narration' && audio && (
              <AudioPanel
                lipsyncCapability={lipsyncCapability}
                narrationLanguage={editingLanguage}
                audioDuration={audio.audioDuration}
                speechText={speechInput.trim()}
                audioUrl={audio.audioUrl}
                isPlaying={audio.isPlaying}
                isRecording={audio.isRecording}
                isTTSLoading={audio.isTTSLoading}
                error={audio.error}
                audioMetrics={audio.audioMetrics}
                lipSyncConfig={audio.lipSyncConfig}
                visemeTimeline={audio.visemeTimeline}
                isSpeaking={audio.isSpeaking}
                onGenerateTTS={withSpeechSaved(audio.generateWithAzure)}
                onSpeakWebSpeech={withSpeechSaved(audio.speakWithWebSpeech)}
                onStopWebSpeech={audio.stopWebSpeech}
                onLoadFile={audio.loadFile}
                onLoadVisemeFile={audio.loadVisemeTimeline}
                onClearVisemeTimeline={audio.clearVisemeTimeline}
                onGenerateVisemeFromText={audio.generateVisemeTimelineFromText}
                onPlay={audio.play}
                onPause={audio.pause}
                onStop={audio.stop}
                onStartRec={audio.startRecording}
                onStopRec={audio.stopRecording}
                onLipSyncConfigChange={audio.updateLipSyncConfig}
              >
              {/* Lip sync intensity slider */}
              {(() => {
                const amp = audio.lipSyncConfig?.amplitudeMultiplier ?? 18;
                // Map amplitudeMultiplier [6..33] → slider [1..10]
                const sliderVal = Math.min(10, Math.max(1, Math.round((amp - 6) / 3) + 1));
                const label = sliderVal <= 3 ? t('lpIntensitySoft') : sliderVal <= 7 ? t('lpIntensityNormal') : t('lpIntensityIntense');
                return (
                  <div className="flex flex-col gap-1.5 pt-1">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1">
                        <span className="text-sm font-semibold text-gray-200 flex items-center gap-1"><Icon name="volume" className="w-3.5 h-3.5" /> {t('lpSpeechIntensity')}</span>
                        <TooltipIcon text={t('lpLipSyncIntensityTooltip')} />
                      </div>
                      <span className="text-xs font-semibold text-gray-300">{label}</span>
                    </div>
                    <input
                      type="range" min="1" max="10" step="1"
                      value={sliderVal}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        audio.updateLipSyncConfig({ amplitudeMultiplier: 6 + (v - 1) * 3 });
                      }}
                      aria-label={t('lpSpeechIntensity')}
                      className="w-full accent-cyan-400 cursor-pointer"
                    />
                  </div>
                );
              })()}
              {jawApi?.hasSyntheticJaw && (
                <div className="space-y-2">
                  <p className="text-sm font-semibold text-gray-200 flex items-center gap-1">
                    <Icon name="settings" className="w-3.5 h-3.5" />
                    {t('lpJawConfig')}
                  </p>
                  <p className="text-xs text-gray-400">{t('lpJawConfigHelp')}</p>
                  <button
                    onClick={() => jawApi.startPlacement()}
                    className={`w-full rounded-lg px-3 py-2 text-xs font-medium transition-colors ${
                      jawApi.jawPlacementMode
                        ? 'bg-cyan-500 text-white animate-pulse'
                        : 'border border-gray-600 text-gray-200 hover:bg-gray-700'
                    }`}
                  >
                    {jawApi.jawPlacementMode ? t('lpJawClickModel') : t('lpJawPlace')}
                  </button>
                  {jawApi.hasBasePos && (
                    <>
                      {['x', 'y', 'z'].map((key) => (
                        <label key={key} className="flex items-center gap-1.5 text-xs text-gray-300">
                          <span className="w-14 shrink-0 font-medium">{t('lpJawAdjust')} {key.toUpperCase()}</span>
                          <input
                            type="range" min={-0.1} max={0.1} step={0.001}
                            value={jawApi.jawOffset[key]}
                            onChange={(e) => jawApi.setOffset({ ...jawApi.jawOffset, [key]: parseFloat(e.target.value) })}
                            className="flex-1 accent-cyan-400"
                          />
                          <span className="w-12 text-right font-mono text-xs text-gray-300">{jawApi.jawOffset[key].toFixed(3)}</span>
                        </label>
                      ))}
                      <label className="flex items-center gap-1.5 text-xs text-gray-300">
                        <span className="w-14 shrink-0 font-medium">{t('lpJawRadius')}</span>
                        <input
                          type="range" min={0.01} max={0.2} step={0.005}
                          value={jawApi.jawRadius}
                          onChange={(e) => jawApi.setRadius(parseFloat(e.target.value))}
                          className="flex-1 accent-cyan-400"
                        />
                        <span className="w-12 text-right font-mono text-xs text-gray-300">{jawApi.jawRadius.toFixed(3)}</span>
                      </label>
                    </>
                  )}
                </div>
              )}
              </AudioPanel>
            )}

              {/* Text display mode toggle */}
              <div className="flex flex-col gap-1.5">
                <p className={HEADING}>{t('lpShowTextAs')}</p>
                <div className="grid grid-cols-3 gap-1">
                  {[
                    { value: 'bubble',   label: t('displayBubble') },
                    { value: 'subtitle', label: t('displaySubtitle') },
                    { value: 'none',     label: t('displayNone') },
                  ].map(({ value, label }) => (
                    <button
                      key={value}
                      onClick={() => onTextDisplayModeChange?.(value)}
                      aria-pressed={textDisplayMode === value}
                      className={chip(textDisplayMode === value)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
          </>
        )}

        {/* ══ CENA TAB ════════════════════════════════════════ */}
        {activeTab === 'cena' && (
          <div className="flex flex-col gap-3">
            <label className="flex flex-col gap-1.5">
              <span className={HEADING}>{t('lpSceneName')}</span>
              <input
                type="text"
                value={sceneTitle}
                onChange={(e) => setSceneTitle(e.target.value)}
                placeholder={t('sceneTitlePlaceholder')}
                className={FIELD}
              />
            </label>

            <button onClick={onAddCurrentSceneToStory} title={t('lpAddSceneToStoryTooltip')} className={PRIMARY}>
              {t('lpFinishAndAddScene')}
            </button>

            {currentSceneId && (
              <a href={`/scene/${encodeURIComponent(currentSceneId)}`} target="_blank" rel="noreferrer" className={SECONDARY}>
                <Icon name="eye" className="h-4 w-4" /> {t('lpPreviewScene')}
              </a>
            )}
            <button onClick={handleNewScene} title={t('lpNewSceneTooltip')} className={SECONDARY}>
              <Icon name="plus" className="h-4 w-4" /> {t('lpNewScene')}
            </button>

            {currentSceneId && (
              <More label={t('moreOptions')}>
                <p className="text-sm text-gray-300">
                  {t('lpSceneIdLabel')}
                  <span className="mt-1 block select-all break-all font-mono text-xs text-gray-400">{currentSceneId}</span>
                </p>
              </More>
            )}
          </div>
        )}

        {/* ══ HISTÓRIA TAB ════════════════════════════════════ */}
        {activeTab === 'historia' && (
          <div className="flex flex-col gap-3">
            {isStoryLinked && (
              <p className={`flex items-center gap-2 text-sm ${isStoryPublic ? 'text-emerald-400' : 'text-gray-300'}`}>
                <Icon name={isStoryPublic ? 'unlock' : 'lock'} className="h-4 w-4 shrink-0" />
                {isStoryPublic ? t('lpStoryPublicBadge') : t('lpStoryLinked')}
              </p>
            )}
            <label className="flex flex-col gap-1.5">
              <span className={HEADING}>{t('lpStoryName')}</span>
              <input type="text" value={storyTitle} onChange={(e) => setStoryTitle(e.target.value)}
                placeholder={t('storyTitlePlaceholder')} className={FIELD} />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className={HEADING}>{t('lpStoryDescription')}</span>
              <textarea rows={3} value={storyDescription} onChange={(e) => setStoryDescription(e.target.value)}
                placeholder={t('storyDescriptionPlaceholder')} className={`${FIELD} resize-none`} />
            </label>

            <MobileStoryScenes />

            {/* Publishing is the step that matters until it is done; from then
                on, what an author comes back for is updating. */}
            {!isStoryPublic && (
              <button onClick={onPublishStory} disabled={isStorySaving} title={t('lpPublishTooltip')} className={PRIMARY}>
                {t('publish')}
              </button>
            )}
            <button onClick={onSaveStory} disabled={isStorySaving} className={isStoryPublic ? PRIMARY : SECONDARY}>
              {isStorySaving ? t('savingStory') : isStoryLinked ? t('updateStory') : t('saveStory')}
            </button>

            {/* Not gated on publishing. Publishing decides who *else* can open
                the link; it has no business standing between the author and a
                look at what they just built — least of all when the only other
                way to watch a story is to point a phone camera at something. */}
            {storyShareUrl && (
              <a href={storyShareUrl} target="_blank" rel="noreferrer" className={SECONDARY}>
                <Icon name="eye" className="h-4 w-4" /> {t('lpPreviewStory')}
              </a>
            )}

            {isStoryPublic && storyShareUrl && (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <button onClick={copyStoryLink} className={SECONDARY}>
                    <Icon name={copiedStory ? 'check' : 'link'} className="h-4 w-4" />
                    {copiedStory ? t('lpCopied') : t('lpCopyLink')}
                  </button>
                  <button onClick={() => setShowStoryQr(true)} className={SECONDARY}>
                    <Icon name="qrcode" className="h-4 w-4" /> {t('qrButton')}
                  </button>
                </div>
                <button onClick={onUnpublishStory} disabled={isStorySaving} title={t('lpUnpublishTooltip')}
                  className="self-start py-1 text-sm text-gray-400 underline underline-offset-4 hover:text-gray-200 disabled:opacity-50">
                  {t('lpUnpublish')}
                </button>
              </>
            )}

            <More label={t('moreOptions')}>
              <div className="flex flex-col gap-2">
                <p className={HEADING}>{t('lpAddById')}</p>
                <div className="flex gap-2">
                  <input type="text" value={manualSceneId} onChange={(e) => setManualSceneId(e.target.value)}
                    placeholder={t('sceneId')} className={`${FIELD} min-w-0 flex-1`} />
                  <button onClick={() => { const v = manualSceneId.trim(); if (!v) return; onAddSceneIdToStory(v); setManualSceneId(''); }}
                    className={SECONDARY}>
                    {t('addSceneById')}
                  </button>
                </div>
              </div>
            </More>

            {showStoryQr && storyShareUrl && (
              <StoryQrModal
                url={storyShareUrl}
                title={storyTitle}
                onClose={() => setShowStoryQr(false)}
              />
            )}
          </div>
        )}

      </Scroller>
    </>
  );

  // On a phone, choosing or placing a character is done looking at it: the
  // stage takes the room above the drawer instead of going under it, where
  // only a head was left showing.
  const sharesStage = Boolean(mobilePanelTab) && activeTab === 'avatar';
  useEffect(() => { onStageShared?.(sharesStage); }, [sharesStage, onStageShared]);

  // ── Render: sidebar (desktop) + drawer (mobile) ──────────────
  return (
    <>
      {/* Desktop sidebar */}
      <aside data-tour="left-panel" className="hidden md:flex md:w-80 md:shrink-0 md:flex-col bg-gray-800 border-r border-gray-700 overflow-hidden">
        {tabBar}
        {innerContent}
      </aside>

      {/* Mobile drawer */}
      {mobilePanelTab && (
        <>
          {!sharesStage && <div className="fixed inset-0 z-40 bg-black/60 md:hidden" onClick={onMobilePanelClose} />}
          <div className="fixed bottom-16 left-0 right-0 z-50 md:hidden bg-gray-800 rounded-t-2xl flex flex-col overflow-hidden shadow-2xl"
            // The shared height is the room EditorPage takes from the stage.
            style={sharesStage ? { height: SHARED_DRAWER } : { maxHeight: '78dvh' }}
          >
            {/* drag handle */}
            <button onClick={onMobilePanelClose} aria-label={t('lpClosePanel')} className="flex min-h-8 shrink-0 items-center justify-center">
              <div className="w-10 h-1 bg-gray-600 rounded-full" />
            </button>
            {innerContent}
          </div>
        </>
      )}
    </>
  );
}
