import { evaluationPrompt } from './evaluation-prompt.js';

it('shares document excerpts between answers without repeating their text', () => {
  const content = 'A network connects devices.';
  const inputs = [
    { responseId: '1', question: 'What is a network?', answer: 'Devices.' },
    {
      responseId: '2',
      question: 'What does a network connect?',
      answer: 'Devices.',
    },
  ];
  const { prompt } = evaluationPrompt(content, inputs);
  const result = JSON.parse(prompt) as {
    excerpts: string[];
    answers: Array<{ excerptIds: number[] }>;
  };

  expect(result.excerpts).toEqual([content]);
  expect(result.answers.map((answer) => answer.excerptIds)).toEqual([[0], [0]]);
});

it('uses the saved excerpt and expected answer for generated questions', () => {
  const saved = 'A saved passage about networks.';
  const { prompt } = evaluationPrompt(
    'Other document content about networks.',
    [
      {
        responseId: '1',
        question: 'What is a network?',
        answer: 'Devices.',
        expectedAnswer: 'Connected devices.',
        sourceExcerpt: saved,
      },
      {
        responseId: '2',
        question: 'What connects devices?',
        answer: 'A network.',
        expectedAnswer: 'A network.',
        sourceExcerpt: saved,
      },
    ],
  );
  const result = JSON.parse(prompt) as {
    excerpts: string[];
    answers: Array<{
      excerptIds: number[];
      expectedAnswer: string;
      sourceExcerpt?: string;
    }>;
  };

  expect(result.excerpts).toEqual([saved]);
  expect(result.answers.map((answer) => answer.excerptIds)).toEqual([[0], [0]]);
  expect(result.answers[0].expectedAnswer).toBe('Connected devices.');
  expect(result.answers[0].sourceExcerpt).toBeUndefined();
});
