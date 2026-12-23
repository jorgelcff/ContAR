import { useTranslation } from 'react-i18next';
import { approximateTime } from '../../utils/sessionView';
import { baseLanguage } from '../../utils/narration';

const NOTE = { changed: 'choicesNoteChanged', removed: 'choicesNoteRemoved' };

/**
 * What a child answered in stories with questions
 * (docs/historias-interativas.md, section 7): the way of the last session, and
 * how many sessions chose each option. Description only: no score, no right
 * answer, no response time, no "preference". An option is shown as it was
 * when it was chosen, with a note when the story changed it since.
 */
export default function ChoiceSummary({ choices }) {
  const { t, i18n } = useTranslation();
  if (!choices?.length) return null;
  const lang = baseLanguage(i18n.language);
  const words = (label) => label?.[lang]?.text || Object.values(label || {}).find((w) => w?.text)?.text || '';

  const option = (o) => {
    if (o.note === 'missing' || !o.label) return <span className="italic text-gray-400">{t('choicesNoteMissing')}</span>;
    return (
      <span className="inline-flex items-center gap-1.5">
        {o.pictogram && <img src={o.pictogram} alt="" className="h-7 w-7 rounded bg-white object-contain p-0.5" />}
        <span>{words(o.label)}</span>
        {NOTE[o.note] && <span className="text-xs text-gray-400">{t(NOTE[o.note])}</span>}
      </span>
    );
  };

  const answerOf = (step) => {
    if (step.answer?.tapped) return t('choicesTapped');
    if (step.answer?.auto) return t('choicesNoAnswer');
    if (step.answer) return option(step.answer);
    if (step.asked === 'tap') return t('choicesNotTapped');
    if (step.asked) return t('choicesLeftUnanswered');
    return null;
  };

  return (
    <div className="mt-4 flex flex-col gap-4">
      <h3 className="text-base font-semibold text-white">{t('choicesTitle')}</h3>
      {choices.map((story) => (
        <section key={story.storyId} className="flex flex-col gap-2 rounded-lg border border-gray-700 p-3 text-sm text-gray-200">
          <h4 className="font-semibold text-white">{story.storyTitle || t('storyUnavailable')}</h4>
          <p className="text-gray-400">{t('choicesLast', { when: approximateTime(story.last.startedAt, i18n.language) })}</p>
          <ol className="flex flex-col gap-1">
            {story.last.path.map((step, k) => {
              const answer = answerOf(step);
              return (
                // The same scene can come twice in one way: its place is the key.
                <li key={k} className="flex flex-wrap items-center gap-x-2">
                  <span className="text-gray-400">{t('choicesScene', { number: step.scene + 1 })}</span>
                  {answer && <><span aria-hidden="true">→</span><span>{answer}</span></>}
                </li>
              );
            })}
          </ol>
          {story.questions.length > 0 && (
            <div className="mt-1 flex flex-col gap-2">
              <p className="text-gray-400">{t('choicesAcross', { count: story.sessions })}</p>
              {story.questions.map((q) => (
                <div key={q.node}>
                  <p className="text-gray-400">{t('choicesScene', { number: q.scene + 1 })}</p>
                  <ul className="ml-2 flex flex-col gap-0.5">
                    {q.kind === 'tap' && <li>{t('choicesTappedIn', { count: q.tappedIn, total: q.shownIn })}</li>}
                    {q.options.map((o) => (
                      <li key={o.optionId} className="flex flex-wrap items-center gap-x-2">
                        {option(o)}
                        <span className="text-gray-400">{t('choicesChosenIn', { count: o.chosenIn, total: q.shownIn })}</span>
                      </li>
                    ))}
                    {q.noAnswerIn > 0 && <li className="text-gray-400">{t('choicesNoAnswerIn', { count: q.noAnswerIn, total: q.shownIn })}</li>}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </section>
      ))}
      <p className="max-w-2xl text-sm text-gray-400">{t('choicesHint')}</p>
    </div>
  );
}
