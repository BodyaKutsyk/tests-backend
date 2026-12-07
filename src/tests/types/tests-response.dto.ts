import { GenerationJobStatus } from '../../entities/generation-job.js';
import { Question } from '../../entities/question.js';

export class CreateTestResponseDto {
  id: string;
  status: GenerationJobStatus;
  createdAt: Date;
}

export interface GetTestResponse {
  id: string;
  name: string;
  createdAt: Date;
  questions: Question[];
}
