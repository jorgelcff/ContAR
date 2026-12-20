import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../auth/AuthContext';
import { SPEECH } from '../components/landing/speech';
import { SHOTS, shotPosition } from '../utils/stageCamera';
import { isSoftwareWebGL } from '../utils/softwareWebgl';
import './landing.css';

// three.js and the avatar stay out of the first download (see App.jsx): the
// page paints with a still, and the live stage replaces it when it is ready.
const NarratorStage = lazy(() => import('../components/landing/NarratorStage'));

const asset = (path) => `${import.meta.env.BASE_URL}${path}`;

const PAPERS = [
  {
    key: 'landingPaperSvr',
    title: 'ContAR: An Integrated No-Code WebAR Ecosystem for Authoring 3D Virtual Storytellers in Anti-Racist Education',
    logo: 'landing/logo-svr-2026.webp',
    alt: 'SVR 2026',
    href: 'https://svr.sbc.org.br/2026/',
  },
  {
    key: 'landingPaperWuw',
    title: 'Evaluating ContAR: An Expert Walkthrough of a No-Code WebAR Platform for Anti-Racist Education',
    logo: 'landing/logo-sibgrapi-2026.webp',
    alt: 'SIBGRAPI 2026',
    href: 'https://sibgrapi.sbc.org.br/2026/',
  },
];

const PARTNERS = [
  { logo: 'logo-cin-ufpe.png', alt: 'Centro de Informática, UFPE', href: 'https://portal.cin.ufpe.br' },
  { logo: 'logo-voxar-labs.png', alt: 'Voxar Labs', href: 'https://www.cin.ufpe.br/~voxarlabs/' },
  { logo: 'landing/logo-upe.webp', alt: 'Universidade de Pernambuco (UPE)', href: 'https://upe.br' },
];

/** The stage is worth its download only where it can run and is wanted. */
function canRunStage() {
  if (navigator.connection?.saveData) return false;
  return !isSoftwareWebGL();
}

function useReducedMotion() {
  const query = '(prefers-reduced-motion: reduce)';
  const [reduced, setReduced] = useState(() => window.matchMedia?.(query).matches ?? false);
  useEffect(() => {
    const mq = window.matchMedia?.(query);
    if (!mq) return undefined;
    const onChange = () => setReduced(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return reduced;
}

function Stage({ primaryHref, primaryLabel }) {
  const { t, i18n } = useTranslation();
  const reducedMotion = useReducedMotion();
  const sectionRef = useRef(null);
  const audioRef = useRef(null);
  const progressRef = useRef(0);
  const [live, setLive] = useState('waiting'); // waiting | loading | ready | still
  const [speaking, setSpeaking] = useState(false);
  const [line, setLine] = useState(-1);

  const speech = SPEECH[(i18n.language || 'pt').slice(0, 2)] || SPEECH.en;

  // Start the 3D download once the page itself has finished arriving.
  useEffect(() => {
    const begin = () => setLive(canRunStage() ? 'loading' : 'still');
    if (document.readyState === 'complete') {
      const id = setTimeout(begin, 0);
      return () => clearTimeout(id);
    }
    window.addEventListener('load', begin, { once: true });
    return () => window.removeEventListener('load', begin);
  }, []);

  useEffect(() => {
    const section = sectionRef.current;
    const onScroll = () => {
      const { top, height, bottom } = section.getBoundingClientRect();
      const run = height - window.innerHeight;
      progressRef.current = run > 0 ? Math.max(0, Math.min(1, -top / run)) : 0;
      const pos = shotPosition(progressRef.current, SHOTS.length, reducedMotion);
      section.style.setProperty('--ar', String(Math.max(0, Math.min(1, (pos - 2.5) * 2))));
      // Out of sight, the narrator stops talking.
      if (bottom < 0) audioRef.current?.pause();
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, [reducedMotion]);

  const toggleSpeech = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (speaking) { audio.pause(); return; }
    audio.currentTime = 0;
    audio.play().catch(() => setSpeaking(false));
  };
  const stopped = () => { setSpeaking(false); setLine(-1); };
  const follow = () => {
    const now = audioRef.current?.currentTime ?? 0;
    setLine(speech.sentences.findLastIndex((s) => now >= s.start - 0.05));
  };
  const voiceButton = (
    <button type="button" className="botao-voz" aria-pressed={speaking} onClick={toggleSpeech}>
      <span className="onda" aria-hidden="true"><i /><i /><i /></span>
      {speaking ? t('landingStop') : t('landingListen')}
    </button>
  );
  const onReady = useCallback(() => setLive('ready'), []);
  const onError = useCallback(() => setLive('still'), []);

  return (
    <section ref={sectionRef} className="palco" data-live={live}>
      <div className="palco-fixo">
        <picture>
          <source media="(min-width: 900px)" srcSet={asset('landing/palco-largo.webp')} />
          <img className="palco-foto" src={asset('landing/palco-alto.webp')} alt={t('landingStageAlt')} fetchPriority="high" />
        </picture>
        {(live === 'loading' || live === 'ready') && (
          <Suspense fallback={null}>
            <NarratorStage
              progressRef={progressRef}
              audioRef={audioRef}
              speaking={speaking}
              sentences={speech.sentences}
              reducedMotion={reducedMotion}
              onReady={onReady}
              onError={onError}
            />
          </Suspense>
        )}
        <div className="palco-visor" aria-hidden="true"><i /><i /><i /><i /></div>
        {speaking && line >= 0 && <p className="palco-legenda">{speech.sentences[line].text}</p>}
      </div>

      <div className="palco-textos">
        <div className="palco-ato">
          <h1>{t('landingHeroTitle')}</h1>
          <p>{t('landingHeroSubtitle')}</p>
          <div className="palco-acoes">
            <Link to={primaryHref} className="botao">{primaryLabel}</Link>
            {voiceButton}
          </div>
        </div>
        {[1, 2, 3].map((n) => (
          <div key={n} className="palco-ato">
            <h2>{t(`landingShot${n}Title`)}</h2>
            <p>{t(`landingShot${n}Desc`)}</p>
            {/* The close-up is where the mouth can be seen, so offer it here too. */}
            {n === 2 && <div className="palco-acoes">{voiceButton}</div>}
          </div>
        ))}
      </div>

      <audio
        ref={audioRef}
        src={asset(speech.audio)}
        preload="none"
        onPlay={() => setSpeaking(true)}
        onPause={stopped}
        onEnded={stopped}
        onTimeUpdate={follow}
      />
    </section>
  );
}

export default function LandingPage() {
  const { isAuthenticated, isLoading } = useAuth();
  const { t } = useTranslation();

  // Visitors go straight to the editor: it works without an account.
  const primaryHref = isAuthenticated ? '/stories' : '/experimentar';
  const primaryLabel = isAuthenticated ? t('landingCtaPrimaryAuth') : t('landingTry');

  return (
    <div className="landing">
      <header className="landing-topo">
        <Link to="/" aria-label="ContAR">
          <img src={asset('logo/contar-logo-negativo.svg')} alt="ContAR" />
        </Link>
        {!isLoading && (
          <Link to={isAuthenticated ? '/stories' : '/login'}>
            {isAuthenticated ? t('landingNavMyStories') : t('landingNavEnter')}
          </Link>
        )}
      </header>

      <main>
        <Stage primaryHref={primaryHref} primaryLabel={primaryLabel} />

        <section className="caso">
          <img src={asset('landing/dandara-ar.webp')} alt={t('landingCaseAlt')} loading="lazy" width="851" height="572" />
          <div>
            <h2>{t('landingCaseTitle')}</h2>
            <p>{t('landingCaseDesc')}</p>
          </div>
        </section>

        <section className="pesquisa">
          <div className="pesquisa-intro">
            <h2>{t('landingResearchTitle')}</h2>
            <p>{t('landingResearchDesc')}</p>
          </div>
          <ul className="artigos">
            {PAPERS.map((p) => (
              <li key={p.key}>
                <a href={p.href} target="_blank" rel="noopener noreferrer">
                  <img src={asset(p.logo)} alt={p.alt} loading="lazy" />
                </a>
                <div>
                  <h3 lang="en">{p.title}</h3>
                  <p>{t(p.key)}</p>
                </div>
              </li>
            ))}
          </ul>
          <div className="parceria">
            <h2>{t('landingPartnersTitle')}</h2>
            <ul>
              {PARTNERS.map((p) => (
                <li key={p.alt}>
                  <a href={p.href} target="_blank" rel="noopener noreferrer">
                    <img src={asset(p.logo)} alt={p.alt} loading="lazy" />
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="final">
          <h2>{t('landingCtaFinalTitle')}</h2>
          <p>{t('landingCtaFinalSubtitle')}</p>
          <div className="palco-acoes">
            <Link to={primaryHref} className="botao">{primaryLabel}</Link>
            {!isLoading && !isAuthenticated && <Link to="/login" className="link-claro">{t('landingCtaPrimary')}</Link>}
          </div>
        </section>
      </main>

      <footer className="landing-rodape">
        <span>ContAR, {new Date().getFullYear()}</span>
        <nav>
          <Link to="/login">{t('landingFooterEnter')}</Link>
          <Link to="/ar">{t('landingFooterAr')}</Link>
        </nav>
      </footer>
    </div>
  );
}
