import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Attempt } from '../entities/attempt.js';
import { EntityManager, Repository } from 'typeorm';
import { Test } from '../entities/test.js';
import { QuestionType } from '../types/temporary.js';
import {
  AnswerValueDto,
  SubmitTestAttemptDto,
} from '../tests/types/tests-request.dto.js';
import { Question } from '../entities/question.js';
import { EvaluateTestResponse } from './types/response.js';
import { AttemptsPublisher } from './attempts.publisher.js';
import {
  NotFoundProblem,
  UnprocessableProblem,
} from '../exceptions/problem-errors.js';

export interface MultipleChoiceResponseItem {
  questionId: string;
  answerOptionId: string;
  isCorrect: boolean;
}

export interface OpenEndedResponseItem {
  questionId: string;
  value: string;
}

interface AttemptResponses {
  multipleChoice: MultipleChoiceResponseItem[];
  openEnded: OpenEndedResponseItem[];
}

interface EvaluateMultipleChoiceQuestionProps {
  answer: AnswerValueDto;
  question: Question;
  questionsCount: number;
  responses: MultipleChoiceResponseItem[];
}

interface AddOpenEndedQuestion {
  answer: AnswerValueDto;
  question: Question;
  openEnded: OpenEndedResponseItem[];
}

interface InitAttemptProps {
  manager: EntityManager;
  userId: string;
  testId: string;
  score?: number;
  responses: AttemptResponses;
}

// Responsible for user test attempts, so it should cover test attempts, evaluation?
@Injectable()
export class AttemptsService {
  constructor(
    @InjectRepository(Attempt)
    private readonly attemptRepo: Repository<Attempt>,
    private readonly attemptsPublisher: AttemptsPublisher,
  ) {}

  // need to save attempts in db for multiple choice after assessing answers
  // if open-question -> then save Attempt, Response and EvaluationJob. EvaluationJob will have queued status and worker will start processing answers.
  // So if its only multiple choice test, then user will get test results instantly.
  async evaluateTest(
    test: Test,
    { answers }: SubmitTestAttemptDto,
    userId: string,
  ): Promise<EvaluateTestResponse> {
    const { questions } = test;
    const attemptResponses: AttemptResponses = {
      openEnded: [],
      multipleChoice: [],
    };
    let score = 0;

    questions.forEach((question) => {
      const answer = answers.get(question.id);

      if (answer) {
        if (question.questionType === QuestionType.MultipleChoice) {
          score += this.evaluateMultipleChoiceQuestion({
            answer,
            question,
            questionsCount: questions.length,
            responses: attemptResponses.multipleChoice,
          });
        } else {
          this.addOpenEndedQuestion({
            openEnded: attemptResponses.openEnded,
            question,
            answer,
          });
        }
      }
    });

    const roundedScore = Math.round(score);
    const attempt = await this.attemptRepo.manager.transaction(
      async (manager) => {
        const attempt = await this.initAttempt({
          manager,
          testId: test.id,
          userId,
          score: roundedScore,
          responses: attemptResponses,
        });

        if (attemptResponses.openEnded.length > 0) {
          await this.attemptsPublisher.queue(attempt.id, manager);
        }

        return attempt;
      },
    );

    const pending = attemptResponses.openEnded.length > 0;

    return {
      attemptId: attempt.id,
      status: pending ? 'pending' : 'done',
      responses: attemptResponses.multipleChoice,
      score: pending ? null : roundedScore,
    };
  }

  async getResult(testId: string, attemptId: string, userId: string) {
    const attempt = await this.attemptRepo.findOne({
      where: { id: attemptId, test: { id: testId }, user: { id: userId } },
      relations: {
        evaluationJob: true,
        responses: { question: true, answerOption: true, evaluation: true },
      },
    });

    if (!attempt) {
      throw new NotFoundProblem({ detail: 'Attempt not found' });
    }

    const hasOpenAnswers = attempt.responses.some(
      (response) => response.question.questionType === QuestionType.OpenEnded,
    );
    const status =
      attempt.evaluationJob?.status ?? (hasOpenAnswers ? 'pending' : 'done');

    return {
      attemptId: attempt.id,
      status,
      processed: attempt.evaluationJob?.processed ?? 0,
      score: status === 'done' ? attempt.score : null,
      responses: attempt.responses.map((response) => ({
        questionId: response.question.id,
        ...(response.answerOption
          ? {
              answerOptionId: response.answerOption.id,
              isCorrect: response.answerOption.isCorrect,
            }
          : {
              value: response.value,
              evaluation: response.evaluation
                ? {
                    score: response.evaluation.score,
                    explanation: response.evaluation.explanation,
                  }
                : null,
            }),
      })),
    };
  }

  private evaluateMultipleChoiceQuestion({
    answer,
    question,
    questionsCount,
    responses,
  }: EvaluateMultipleChoiceQuestionProps): number {
    if (!('answerId' in answer)) {
      throw new UnprocessableProblem({
        detail: 'Answer should have answerId',
      });
    }

    if (!answer.answerId) {
      throw new UnprocessableProblem({
        detail: 'Answer option is required',
      });
    }

    const selectedAnswer = question.answerOptions.find(
      (option) => option.id === answer.answerId,
    );

    if (!selectedAnswer) {
      throw new UnprocessableProblem({
        detail: `Answer option ${answer.answerId} does not belong to question ${question.id}`,
      });
    }

    responses.push({
      questionId: question.id,
      answerOptionId: selectedAnswer.id,
      isCorrect: selectedAnswer.isCorrect,
    });

    return selectedAnswer.isCorrect ? 100 / questionsCount : 0;
  }

  private addOpenEndedQuestion({
    answer,
    question,
    openEnded,
  }: AddOpenEndedQuestion) {
    if (!answer.answer) {
      throw new UnprocessableProblem({
        detail: 'Open-ended question should have answer',
      });
    }

    openEnded.push({
      questionId: question.id,
      value: answer.answer,
    });
  }

  private async initAttempt({
    manager,
    userId,
    testId,
    responses,
    score = 0,
  }: InitAttemptProps): Promise<Attempt> {
    const attemptRepo = manager.getRepository(Attempt);
    const mergedResponses = [
      ...responses.multipleChoice,
      ...responses.openEnded,
    ];
    const mappedResponses = mergedResponses.map((response) => ({
      question: { id: response.questionId },
      answerOption:
        'answerOptionId' in response ? { id: response.answerOptionId } : null,
      value: 'value' in response ? response.value : null,
    }));

    return attemptRepo.save(
      attemptRepo.create({
        user: { id: userId },
        test: { id: testId },
        score,
        responses: mappedResponses,
      }),
    );
  }
}
