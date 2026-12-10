import { jest } from '@jest/globals';
import { AiService } from '@nestjs/ai';
import { Repository } from 'typeorm';
import { Attempt } from '../entities/attempt.js';
import { DocumentContents } from '../entities/document-contents.js';
import { Evaluation } from '../entities/evaluation.js';
import { Question } from '../entities/question.js';
import {
  EvaluationJob,
  EvaluationJobStatus,
} from '../entities/evaluation-job.js';
import { QuestionType } from '../types/temporary.js';
import { EvaluationWorkerService } from './evaluation-worker.service.js';
import { LlmService } from '../llm/llm.service.js';

describe('EvaluationWorkerService', () => {
  it.each([
    [true, [1, 1, 1, 1], false],
    [false, [4], false],
    [false, [4, 1], true],
  ])(
    'evaluates with isLocal=%s and combines partial scores',
    async (isLocal, batchSizes, retryUncertain) => {
      const responses = Array.from({ length: 4 }, (_, index) => ({
        id: `response-${index}`,
        value: 'A partial answer',
        question: {
          value: 'What is a network?',
          questionType: QuestionType.OpenEnded,
        },
        evaluation: null,
      }));
      const attempt = {
        id: 'attempt',
        test: { id: 'test', questions: Array(5).fill({}) },
        responses: [
          ...responses,
          {
            question: { questionType: QuestionType.MultipleChoice },
            answerOption: { isCorrect: true },
          },
        ],
      };
      const saved: Array<{
        score: number;
        explanation: string | null;
        response: { id: string };
      }> = [];
      const updates: unknown[] = [];
      const documentQuery = {
        innerJoin() {
          return this;
        },
        select() {
          return this;
        },
        async getRawMany() {
          return [{ markdown: 'A network connects computers.' }];
        },
      };
      const manager = {
        getRepository(entity: unknown) {
          if (entity === Attempt) {
            return { findOneOrFail: async () => attempt };
          }

          if (entity === DocumentContents) {
            return { createQueryBuilder: () => documentQuery };
          }

          if (entity === Question) {
            return { find: async () => [] };
          }

          if (entity === Evaluation) {
            return { find: async () => saved };
          }

          return { update: async () => ({ affected: 1 }) };
        },
        create(_entity: unknown, value: unknown) {
          return value;
        },
        async save(
          _entity: unknown,
          values: Array<{
            score: number;
            explanation: string | null;
            response: { id: string };
          }>,
        ) {
          saved.push(...values);
        },
        async increment() {},
        async update(entity: unknown, criteria: unknown, value: unknown) {
          updates.push({ entity, criteria, value });

          return { affected: 1 };
        },
        async transaction(callback: (manager: unknown) => Promise<void>) {
          await callback(manager);
        },
      };
      let resultIndex = 0;
      let calls = 0;
      const ai = {
        generateObject: jest.fn(async (request: { prompt: string }) => {
          const isRetry = calls++ > 0;

          return {
            object: {
              results: (
                JSON.parse(request.prompt) as {
                  answers: Array<{ responseId: string }>;
                }
              ).answers.map(({ responseId }) => ({
                responseId,
                score: resultIndex++ === 0 ? 100 : 50,
                explanation: 'Partially correct.',
                needsReview: Boolean(
                  retryUncertain && !isRetry && responseId === '2',
                ),
              })),
            },
          };
        }),
      };
      const worker = new EvaluationWorkerService(
        { manager } as unknown as Repository<EvaluationJob>,
        ai as unknown as AiService,
        { isLocal: () => isLocal } as LlmService,
      );

      await worker['evaluate'](
        { id: 'job', attempt: { id: 'attempt' } } as EvaluationJob,
        'token',
      );

      expect(ai.generateObject).toHaveBeenCalledTimes(batchSizes.length);
      expect(
        ai.generateObject.mock.calls.map(
          ([request]) => JSON.parse(request.prompt).answers.length,
        ),
      ).toEqual(batchSizes);
      expect(saved).toHaveLength(4);
      expect(saved[0].explanation).toBeNull();
      expect(saved[1].explanation).toBe('Partially correct.');
      expect(saved.map((evaluation) => evaluation.response.id)).toEqual(
        responses.map((response) => response.id),
      );
      expect(updates).toContainEqual({
        entity: Attempt,
        criteria: 'attempt',
        value: { score: 70 },
      });
      expect(updates).toContainEqual(
        expect.objectContaining({
          entity: EvaluationJob,
          value: expect.objectContaining({ status: EvaluationJobStatus.Done }),
        }),
      );
    },
  );

  it.each(['unavailable', 'needs review', 'missing review flag'])(
    'uses a zero fallback when AI is %s',
    async (reason) => {
      const response = {
        id: 'response',
        value: 'answer',
        question: {
          value: 'Що таке мережа?',
          questionType: QuestionType.OpenEnded,
        },
        evaluation: null,
      };
      const saved: Array<{ score: number; explanation: string }> = [];
      const update = jest.fn(async () => ({ affected: 1 }));
      const query = {
        innerJoin() {
          return this;
        },
        select() {
          return this;
        },
        async getRawMany() {
          return [{ markdown: 'Мережа з’єднує пристрої.' }];
        },
      };
      const manager = {
        getRepository(entity: unknown) {
          if (entity === Attempt) {
            return {
              findOneOrFail: async () => ({
                id: 'attempt',
                test: { id: 'test', questions: [{}] },
                responses: [response],
              }),
            };
          }

          if (entity === DocumentContents) {
            return { createQueryBuilder: () => query };
          }

          if (entity === Question) {
            return { find: async () => [] };
          }

          if (entity === Evaluation) {
            return { find: async () => saved };
          }

          return { update };
        },
        create(_entity: unknown, value: unknown) {
          return value;
        },
        async save(
          _entity: unknown,
          values: Array<{ score: number; explanation: string }>,
        ) {
          saved.push(...values);
        },
        async increment() {},
        update,
        async transaction(callback: (manager: unknown) => Promise<void>) {
          await callback(manager);
        },
      };
      const ai = {
        generateObject: async () => {
          if (reason === 'unavailable') {
            throw new Error('AI unavailable');
          }

          return {
            object: {
              results: [
                {
                  responseId: '1',
                  score: 50,
                  explanation: 'Недостатньо даних.',
                  ...(reason === 'needs review' ? { needsReview: true } : {}),
                },
              ],
            },
          };
        },
      };
      const worker = new EvaluationWorkerService(
        { manager } as unknown as Repository<EvaluationJob>,
        ai as unknown as AiService,
        { isLocal: () => true } as LlmService,
      );

      await worker['evaluate'](
        {
          id: 'job',
          retryCount: 3,
          attempt: { id: 'attempt' },
        } as EvaluationJob,
        'token',
      );

      expect(saved).toEqual([
        expect.objectContaining({
          score: 0,
          explanation:
            'Не вдалося виконати автоматичне оцінювання. Потрібна перевірка.',
        }),
      ]);
      expect(update).toHaveBeenCalledWith(Attempt, 'attempt', { score: 0 });
    },
  );

  it.each([
    [0, EvaluationJobStatus.Queued],
    [3, EvaluationJobStatus.Failed],
  ])('retries a failed job with retry count %i', async (retryCount, status) => {
    const query = {
      update() {
        return this;
      },
      set() {
        return this;
      },
      where() {
        return this;
      },
      returning() {
        return this;
      },
      async execute() {
        return { affected: 1 };
      },
    };
    const update = jest.fn(async () => ({ affected: 1 }));
    const jobs = {
      createQueryBuilder: () => query,
      findOneOrFail: async () => ({ id: 'job', retryCount }),
      update,
    };
    const worker = new EvaluationWorkerService(
      jobs as unknown as Repository<EvaluationJob>,
      {} as AiService,
      { isLocal: () => true } as LlmService,
    );

    jest
      .spyOn(worker as never, 'evaluate')
      .mockRejectedValue(new Error('AI unavailable') as never);

    await worker['process']('job');

    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'job' }),
      expect.objectContaining({
        status,
        retryCount: retryCount + 1,
        leaseToken: null,
      }),
    );
  });
});
