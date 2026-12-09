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
