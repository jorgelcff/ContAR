import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Icon from './Icon';
import AvatarCreatorModal from './AvatarCreatorModal';
import FacePicker from './FacePicker';
import ReadyCharacters from './ReadyCharacters';
import { FIELD, HEADING, LINK, PRIMARY, SECONDARY } from './dialogueStyles';
import { useSceneStore } from '../../store/useSceneStore';
import { useToast } from '../../context/ToastContext';
import { useDialogueEnabled } from '../../hooks/useAppConfig';
import { keepCharacter, uploadModel } from '../../api/sceneApi';
import { useMadeCharacter } from '../../hooks/useMadeCharacter';
import { canonicalModelUrl } from '../../utils/modelUrl';
import { modelSource } from '../../utils/modelSource';
import { fileTitle, MAX_MODEL_MB, MAX_PICKED_MB, optimizeModel } from '../../utils/optimizeModel';
import { TALKING_GROUPS } from '../../utils/poseMenu';
import { placementPreset, PLACEMENTS, presetFor } from '../../utils/dialoguePlacement';

/**
 * The second character of a dialogue: who it is, its pose and where it stands.
 * Beside the first one's, in the Characters tab: it used to open from the
 * Speech tab, where nobody looked for a character. Not in a card: indented, the
 * sliders had no room and their numbers were cut off.
 *
 * @param view  'choose' (which model) or 'adjust' (pose and place)
 */
export default function SecondCharacterPanel({ view, onView, onRemoved, onWriteLines, faces, uploading, setUploading }) {
  const { t } = useTranslation();
  const { addToast } = useToast();
  const enabled = useDialogueEnabled();
  const { avatarUrl, transform, setTransform, second, setSecond, setSecondTransform } = useSceneStore();
  // What is open over the scene: { creator, start } of AvatarCreatorModal.
  const [opened, setOpened] = useState(null);
  const made = useMadeCharacter(second?.modelUrl);
  const [address, setAddress] = useState('');
  const fileRef = useRef(null);
  const blobRef = useRef('');
  const sameModel = /^https?:\/\//i.test(avatarUrl || '') ? avatarUrl : '';
  const placement = second ? presetFor(transform, second.transform) : null;

  // Chosen once, the second stands to the first one's right.
  const choose = (modelUrl) => {
    const isNew = !second;
    setSecond({ modelUrl });
    if (isNew) {
      const { first, second: place } = placementPreset('right', transform);
      Object.entries(place).forEach(([k, v]) => useSceneStore.getState().setSecondTransform(k, v));
      Object.entries(first).forEach(([k, v]) => setTransform(k, v));
    }
    onView('adjust');
  };

  const place = (name) => {
    const { first, second: at } = placementPreset(name, transform, second?.transform);
    Object.entries(at).forEach(([k, v]) => setSecondTransform(k, v));
    Object.entries(first).forEach(([k, v]) => setTransform(k, v));
  };

  const pickModel = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const tooLarge = (bytes) => addToast(t('lpModelTooLarge', { size: (bytes / 1024 / 1024).toFixed(1), max: MAX_MODEL_MB }), 'error', 8000);
    if (file.size > MAX_PICKED_MB * 1024 * 1024) { tooLarge(file.size); return; }
    if (blobRef.current) URL.revokeObjectURL(blobRef.current);
    const blobUrl = URL.createObjectURL(file);
    blobRef.current = blobUrl;
    choose(blobUrl);
    setUploading(true);
    try {
      // Compressed and kept like the first character's (LeftPanel's adoptFile).
      const smaller = await optimizeModel(file);
      if (smaller.size > MAX_MODEL_MB * 1024 * 1024) { tooLarge(smaller.size); return; }
      const url = await uploadModel(smaller);
      keepCharacter({ url, name: fileTitle(file), source: 'upload' }).catch(() => {});
      // Another character chosen meanwhile, or none: that choice stands.
      if (useSceneStore.getState().second?.modelUrl === blobUrl) setSecond({ modelUrl: url });
      URL.revokeObjectURL(blobUrl);
      if (blobRef.current === blobUrl) blobRef.current = '';
    } catch {
      addToast(t('lpModelUploadFailed'), 'warning', 6000);
    } finally {
      setUploading(false);
    }
  };

  const chooser = (
    <div className="flex flex-col gap-2" data-testid="second-chooser">
      <p className={HEADING}>{t('dlgWhoIsSecond')}</p>
      <ReadyCharacters current={second?.modelUrl} onSelect={choose} />
      <p className="pb-2 text-xs text-gray-400">
        {t('rcCredit')}{" "}
        <a href={`${import.meta.env.BASE_URL}licenses.txt`} target="_blank" rel="noreferrer" className="underline">{t('licencesLink')}</a>
      </p>
      {[
        { key: 'same', label: t('dlgSameAsFirst'), hint: t('dlgSameAsFirstHint'), icon: 'avatar', go: () => choose(sameModel), off: !sameModel },
        { key: 'mine', label: t('mcTitle'), hint: t('dlgMineHint'), icon: 'avatar', go: () => setOpened({ creator: 'mine' }) },
        { key: 'maker', label: t('mkCreate'), hint: t('mkHint'), icon: 'avatar', go: () => setOpened({ creator: 'maker' }) },
        { key: 'upload', label: t('dlgUploadModel'), hint: t('dlgUploadHint'), icon: 'upload', go: () => fileRef.current?.click() },
      ].filter((o) => !o.off).map((o) => (
        <button key={o.key} onClick={o.go} className="flex min-h-14 items-center gap-3 rounded-lg border border-gray-600 px-3 py-2 text-left hover:bg-gray-700">
          <Icon name={o.icon} className="h-5 w-5 shrink-0 text-gray-300" />
          <span className="flex flex-col">
            <span className="text-sm font-semibold text-gray-100">{o.label}</span>
            <span className="text-xs text-gray-300">{o.hint}</span>
          </span>
        </button>
      ))}
      <div className="flex flex-col gap-2 pt-2">
        <p className="text-sm font-medium text-gray-300">{t('dlgFromAddress')}</p>
        <div className="flex gap-2">
          <input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="https://…/modelo.glb" inputMode="url" aria-label={t('dlgModelUrl')} className={FIELD} />
          <button onClick={() => choose(canonicalModelUrl(address))} disabled={!/^https?:\/\/\S+$/i.test(address.trim())} className={SECONDARY}>{t('dlgUse')}</button>
        </div>
      </div>
      {second && <button onClick={() => onView('adjust')} className={`${LINK} self-start`}>{t('cancel')}</button>}
    </div>
  );

  const slider = ([key, label, min, max, step, show]) => {
    const value = Number(second.transform?.[key] ?? 0);
    return (
      <label key={key} className="flex flex-col gap-1.5 text-sm text-gray-200">
        <span className="flex items-baseline justify-between gap-2">
          {t(label)}
          <span className="whitespace-nowrap font-mono text-xs tabular-nums text-gray-300">{show(value)}</span>
        </span>
        <input type="range" min={min} max={max} step={step} value={value}
          onChange={(e) => setSecondTransform(key, Number(e.target.value))} className="w-full accent-cyan-400 pointer-coarse:min-h-8" />
      </label>
    );
  };
  // Metres and degrees rounded first: -0.00 read as a mistake.
  const metres = (v) => `${(Math.round(v * 100) / 100 || 0).toFixed(2)} m`;

  return (
    <section data-testid="second-setup" data-model-url={second?.modelUrl || ''} aria-label={t('dlgSecondShort')} className="flex flex-col gap-5">
      <input ref={fileRef} type="file" accept=".glb,.vrm,model/gltf-binary,model/vrm" onChange={pickModel} className="hidden" />
      {opened && (
        <AvatarCreatorModal
          {...opened}
          current={second?.modelUrl}
          onExport={(url) => { setOpened(null); choose(canonicalModelUrl(url)); }}
          onClose={() => setOpened(null)}
        />
      )}

      {!enabled && <p role="note" className="rounded-lg bg-amber-900/40 px-3 py-2 text-xs text-amber-100">{t('dlgOff')}</p>}
        {view === 'choose' || !second ? chooser : (
          <>
            <div className="flex items-center gap-2">
              <p className="min-w-0 flex-1 truncate text-sm text-gray-300">{uploading ? t('dlgUploading') : modelSource(second.modelUrl, avatarUrl, t)}</p>
              <button onClick={() => onView('choose')} className={SECONDARY}>{t('dlgChange')}</button>
            </div>
            {made && <button onClick={() => setOpened({ creator: 'maker', start: made })} className={SECONDARY}>{t('mkAdjust')}</button>}

            <label className="flex flex-col gap-2">
              <span className={HEADING}>{t('dlgPose')}</span>
              <select value={second.posePreset} onChange={(e) => setSecond({ posePreset: e.target.value })} className={FIELD}>
                {TALKING_GROUPS.map(({ label, poses }) => (
                  <optgroup key={label} label={t(label)}>
                    {poses.map(([id, key]) => <option key={id} value={id}>{t(key)}</option>)}
                  </optgroup>
                ))}
              </select>
            </label>

            <FacePicker value={second.face || ''} onChange={(face) => setSecond({ face })} moods={faces} />

            <div className="flex flex-col gap-2">
              <p className={HEADING}>{t('dlgWhere')}</p>
              <div className="grid grid-cols-3 gap-1">
                {PLACEMENTS.map((name) => (
                  <button
                    key={name}
                    onClick={() => place(name)}
                    aria-pressed={placement === name}
                    className={`min-h-11 rounded-lg px-2 text-xs font-medium ${placement === name ? 'bg-gray-200 text-gray-900' : 'bg-gray-700 text-gray-200 hover:bg-gray-600'}`}
                  >
                    {t({ right: 'dlgRight', left: 'dlgLeft', facing: 'dlgFacing' }[name])}
                  </button>
                ))}
              </div>
              {placement === 'facing' && <p className="text-xs text-gray-400">{t('dlgFacingHint')}</p>}
            </div>

            <div className="flex flex-col gap-4">
              <p className={HEADING}>{t('dlgFineTune')}</p>
              {[
                ['positionX', 'dlgSide', -2, 2, 0.05, metres],
                ['positionZ', 'dlgDepth', -2, 2, 0.05, metres],
                ['rotationY', 'dlgTurn', -90, 90, 5, (v) => `${Math.round(v) || 0}°`],
                ['scale', 'dlgSize', 0.5, 1.5, 0.05, (v) => `${Math.round(v * 100)}%`],
              ].map(slider)}
            </div>

            <button onClick={onWriteLines} className={PRIMARY}>{t('dlgWriteLines')}</button>
            <button
              onClick={() => { if (window.confirm(t('dlgRemoveSecondConfirm'))) { setSecond(null); onRemoved(); } }}
              className={`${LINK} self-start text-red-300`}
            >
              {t('dlgRemoveSecond')}
            </button>
          </>
        )}
    </section>
  );
}
