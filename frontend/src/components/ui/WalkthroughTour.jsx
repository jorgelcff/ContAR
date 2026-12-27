/* eslint-disable react-refresh/only-export-components */
import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

const TOUR_KEY = 'contar:tour-done';

// The way a story is made, in the order it is made, and nothing else: there were
// fourteen screens before the first click, three of them in Portuguese for
// everyone, naming parts of the screen and never the questions with answers.
// `at`: where to point, the first that is on this screen.
const STEPS = [
  { key: 'tourWho', at: ['tab-avatar'] },
  { key: 'tourSay', at: ['tab-fala'] },
  { key: 'tourScenes', at: ['story-strip', 'tab-historia'] },
  { key: 'tourAsk', at: ['story-strip', 'tab-historia'] },
  { key: 'tourShare', at: ['tab-historia'] },
];

const elementOf = ({ at }) => at
  .flatMap((name) => [...document.querySelectorAll(`[data-tour="${name}"], [data-tour-phone="${name}"]`)])
  .find((el) => el.getClientRects().length);

export function shouldShowTour() {
  try { return !localStorage.getItem(TOUR_KEY); } catch { return false; }
}

function markDone() {
  try { localStorage.setItem(TOUR_KEY, '1'); } catch { /* ignore */ }
}

const PAD = 14;
const TIP_W = 370;
const TIP_H = 200;

function computeTooltipStyle(spotlight, vw, vh) {
  if (!spotlight) {
    return {
      position: 'fixed',
      top: '50%', left: '50%',
      transform: 'translate(-50%, -50%)',
      width: Math.min(TIP_W, vw - 32),
    };
  }

  const { top, left, width, height } = spotlight;
  const styles = [];

  // to the right
  if (left + width + PAD + TIP_W < vw) {
    styles.push({
      position: 'fixed',
      top: Math.max(16, Math.min(top + height / 2 - TIP_H / 2, vh - TIP_H - 16)),
      left: left + width + PAD,
      width: Math.min(TIP_W, vw - 32),
    });
  }
  // to the left
  if (!styles.length && left - PAD - TIP_W > 0) {
    styles.push({
      position: 'fixed',
      top: Math.max(16, Math.min(top + height / 2 - TIP_H / 2, vh - TIP_H - 16)),
      left: left - PAD - TIP_W,
      width: Math.min(TIP_W, vw - 32),
    });
  }
  // below
  if (!styles.length && top + height + PAD + TIP_H < vh) {
    styles.push({
      position: 'fixed',
      top: top + height + PAD,
      left: Math.max(16, Math.min(left + width / 2 - TIP_W / 2, vw - Math.min(TIP_W, vw - 32) - 16)),
      width: Math.min(TIP_W, vw - 32),
    });
  }
  // above
  if (!styles.length) {
    styles.push({
      position: 'fixed',
      bottom: vh - top + PAD,
      left: Math.max(16, Math.min(left + width / 2 - TIP_W / 2, vw - Math.min(TIP_W, vw - 32) - 16)),
      width: Math.min(TIP_W, vw - 32),
    });
  }

  return styles[0];
}

export default function WalkthroughTour({ isOpen, onClose }) {
  const { t } = useTranslation();

  const [step, setStep] = useState(0);
  const [spotlight, setSpotlight] = useState(null);
  const [dims, setDims] = useState({ vw: window.innerWidth, vh: window.innerHeight });

  const current = STEPS[step];

  const measure = useCallback(() => {
    setDims({ vw: window.innerWidth, vh: window.innerHeight });
    const el = elementOf(current);
    if (!el) { setSpotlight(null); return; }
    const r = el.getBoundingClientRect();
    setSpotlight({ top: r.top, left: r.left, width: r.width, height: r.height });
  }, [current]);

  useEffect(() => {
    if (!isOpen) return;
    // Measures the current step's target immediately on open/step-change,
    // instead of waiting for the first resize/scroll event.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    measure();
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [isOpen, measure]);

  // Scroll target into view when step changes
  useEffect(() => {
    if (!isOpen) return;
    const el = elementOf(current);
    el?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
    const t = setTimeout(measure, 300);
    return () => clearTimeout(t);
  }, [isOpen, step]); // eslint-disable-line react-hooks/exhaustive-deps

  const next = () => step < STEPS.length - 1 ? setStep((s) => s + 1) : close();
  const prev = () => step > 0 && setStep((s) => s - 1);
  const close = () => { markDone(); setStep(0); onClose?.(); };

  if (!isOpen) return null;

  const { vw, vh } = dims;
  const tipStyle = computeTooltipStyle(spotlight, vw, vh);

  return (
    <>
      {/* Dimmed overlay with spotlight hole */}
      <svg
        className="fixed inset-0 pointer-events-none"
        style={{ zIndex: 9997, width: '100vw', height: '100vh' }}
        viewBox={`0 0 ${vw} ${vh}`}
        preserveAspectRatio="none"
      >
        <defs>
          <mask id="tour-mask">
            <rect width={vw} height={vh} fill="white" />
            {spotlight && (
              <rect
                x={spotlight.left - PAD}
                y={spotlight.top - PAD}
                width={spotlight.width + PAD * 2}
                height={spotlight.height + PAD * 2}
                rx="10"
                fill="black"
              />
            )}
          </mask>
        </defs>
        <rect width={vw} height={vh} fill="rgba(0,0,0,0.72)" mask="url(#tour-mask)" />
      </svg>

      {/* Spotlight border glow */}
      {spotlight && (
        <div
          className="fixed pointer-events-none rounded-xl"
          style={{
            zIndex: 9998,
            top: spotlight.top - PAD,
            left: spotlight.left - PAD,
            width: spotlight.width + PAD * 2,
            height: spotlight.height + PAD * 2,
            boxShadow: '0 0 0 2px rgba(34,211,238,0.6), 0 0 24px 4px rgba(34,211,238,0.2)',
          }}
        />
      )}

      {/* Tooltip card */}
      <div role="dialog" aria-label={t('headerTour')} style={{ ...tipStyle, zIndex: 9999 }} className="fixed rounded-2xl bg-gray-900 border border-cyan-700/60 shadow-2xl shadow-black/70 p-5 flex flex-col gap-3">
        {/* Progress dots */}
        <div className="flex gap-1.5 items-center">
          {STEPS.map((_, i) => (
            <div
              key={i}
              className={`h-1.5 rounded-full transition-all duration-300 ${i === step ? 'w-6 bg-cyan-400' : 'w-1.5 bg-gray-600'}`}
            />
          ))}
          <span className="ml-auto text-xs text-gray-300">{t('tourProgress', { current: step + 1, total: STEPS.length })}</span>
        </div>

        <div>
          <p className="text-base font-bold text-white leading-snug">{t(`${current.key}Title`)}</p>
          <p className="mt-1 text-sm text-gray-200 leading-relaxed">{t(`${current.key}Desc`)}</p>
        </div>

        <div className="flex items-center justify-between gap-2 pt-1">
          <button onClick={close} className="min-h-11 text-sm text-gray-300 hover:text-white shrink-0">
            {t('tourSkip')}
          </button>
          <div className="flex gap-2">
            {step > 0 && (
              <button
                onClick={prev}
                className="min-h-11 whitespace-nowrap px-3 rounded-lg border border-gray-600 text-sm text-gray-200 hover:bg-gray-800 transition-colors"
              >
                {t('tourPrev')}
              </button>
            )}
            <button
              onClick={next}
              className="min-h-11 whitespace-nowrap px-4 rounded-lg bg-cyan-700 hover:bg-cyan-600 text-white text-sm font-semibold transition-colors"
            >
              {step === STEPS.length - 1 ? t('tourStart') : t('tourNext')}
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
