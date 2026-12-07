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

export interface ResponseItemPayload {
  questionId: string;
  answerOptionId?: string;
  value?: string;
  isCorrect?: boolean;
}

interface ResponsePayload {
  responses: ResponseItemPayload[];
  attemptId: string;
}

interface EvaluateMultipleChoiceQuestionProps {
  answer: AnswerValueDto;
  question: Question;
  questionsCount: number;
  responses: ResponseItemPayload[];
}

interface InitAttemptProps {
  manager: EntityManager;
  userId: string;
  testId: string;
  score?: number;
  responses: ResponseItemPayload[];
}

// Responsible for user test attempt, so it should cover test attempt, evaluation?
@Injectable()
export class AttemptService {
  constructor(
    @InjectRepository(Attempt)
    private readonly attemptRepo: Repository<Attempt>,
  ) {}

  // need to save attempt in db for multiple choice after assessing answers
  // if open-question -> then save Attempt, Response and EvaluationJob. EvaluationJob will have queued status and worker will start processing answers.
  // So if its only multiple choice test, then user will get test results instantly.
  async evaluateTest(
    test: Test,
    { answers }: SubmitTestAttemptDto,
    userId: string,
  ) {
    const { questions } = test;
    const responsePayload: ResponsePayload = { responses: [], attemptId: '' };
    let score = 0;

    questions.forEach((question) => {
      const answer = answers.get(question.id);

      if (answer) {
        if (question.questionType === QuestionType.MultipleChoice) {
          score += this.evaluateMultipleChoiceQuestion({
            answer,
            question,
            questionsCount: questions.length,
            responses: responsePayload.responses,
          });
        }
      }
    });

    const roundedScore = Math.round(score);
    await this.attemptRepo.manager.transaction(async (manager) => {
      const attempt = await this.initAttempt({
        manager,
        testId: test.id,
        userId,
        score: roundedScore,
        responses: responsePayload.responses,
      });
    });

    return {
      responses: responsePayload.responses,
      score: roundedScore,
    };
  }

  private async hasOpenQuestions(test: Test): Promise<boolean> {
    let isOpenQuestion = false;

    test.questions.forEach(({ questionType }) => {
      if (questionType === QuestionType.OpenEnded) {
        isOpenQuestion = true;
      }
    });

    return isOpenQuestion;
  }

  private evaluateMultipleChoiceQuestion({
    answer,
    question,
    questionsCount,
    responses,
  }: EvaluateMultipleChoiceQuestionProps): number {
    if (!('answerId' in answer)) {
      throw new Error('Answer should have answerId');
    }

    const scorePerRight = 100 / questionsCount;

    // db sends only correct answer option
    const correctAnswer = question.answerOptions[0];

    if (!correctAnswer) {
      throw new Error(
        `Question marked as ${QuestionType.MultipleChoice} but doesnt have correct answer`,
      );
    }

    if (correctAnswer.id === answer.answerId) {
      responses.push({
        questionId: question.id,
        answerOptionId: answer.answerId,
        isCorrect: true,
      });

      return scorePerRight;
    }

    responses.push({
      questionId: question.id,
      answerOptionId: answer.answerId,
      isCorrect: false,
    });

    return 0;
  }

  private async initAttempt({
    manager,
    userId,
    testId,
    responses,
    score = 0,
  }: InitAttemptProps): Promise<Attempt> {
    const attemptRepo = manager.getRepository(Attempt);
    const mappedResponses = responses.map((response) => ({
      question: { id: response.questionId },
      answerOption: response.answerOptionId
        ? { id: response.answerOptionId }
        : null,
      value: response.value ?? null,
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
