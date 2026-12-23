import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import ChoiceSummary from './ChoiceSummary';

const option = (optionId, text, note = null) => ({ optionId, label: text ? { pt: { text } } : null, pictogram: '', note });

describe('what a mediator reads about the answers', () => {
  const choices = [{
    storyId: 'st', storyTitle: 'Passeio', sessions: 3,
    last: { sessionId: 's', startedAt: '2026-12-20T14:00:00Z', path: [
      { scene: 0, node: 'a', asked: 'choice', answer: { ...option('p1', 'Praia', 'changed'), auto: false } },
      { scene: 1, node: 'b', asked: 'tap', answer: null },
      { scene: 2, node: 'c', asked: 'choice', answer: { ...option('p2', 'Parque'), auto: true } },
    ] },
    questions: [{ node: 'a', kind: 'choice', scene: 0, shownIn: 3, noAnswerIn: 1, tappedIn: 0, options: [
      { ...option('p1', 'Praia', 'changed'), chosenIn: 1 }, { ...option('gone', '', 'missing'), chosenIn: 1 },
    ] }],
  }];

  it('tells each answer as it was, a default as no answer, and a missing option without inventing words', () => {
    render(<ChoiceSummary choices={choices} />);
    expect(screen.getAllByText('choicesNoteChanged')).toHaveLength(2);
    expect(screen.getByText('choicesNotTapped')).toBeInTheDocument();
    // The default option is not shown as "Parque": nobody chose it.
    expect(screen.queryByText('Parque')).toBeNull();
    expect(screen.getByText('choicesNoAnswer')).toBeInTheDocument();
    expect(screen.getByText('choicesNoteMissing')).toBeInTheDocument();
    expect(screen.getByText('choicesNoAnswerIn')).toBeInTheDocument();
  });

  it('shows nothing for a child with no story with questions', () => {
    const { container } = render(<ChoiceSummary choices={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
