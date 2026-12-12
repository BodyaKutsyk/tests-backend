import { GenerationJobStatus } from '../../entities/generation-job.js';
import { QuestionType } from '../../types/temporary.js';

export class CreateTestResponseDto {
  id: string;
  status: GenerationJobStatus;
  createdAt: Date;
}

interface TestQuestionResponse {
  id: string;
  value: string;
  questionType: QuestionType;
  answerOptions?: {
    id: string;
    value: string;
  }[];
}

export interface GetTestResponse {
  id: string;
  name: string;
  questions: TestQuestionResponse[];
}
