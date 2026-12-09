import { MultipleChoiceResponseItem } from '../attempts.service.js';

export type EvaluateTestResponse = {
  attemptId: string;
  status: 'done' | 'pending';
  responses: MultipleChoiceResponseItem[];
  score: number | null;
};
