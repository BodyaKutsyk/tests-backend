import { Injectable } from '@nestjs/common';
import { Repository } from 'typeorm';
import { GenerationJob } from '../entities/generation-job.js';
import { InjectRepository } from '@nestjs/typeorm';
import { Test } from '../entities/test.js';
import {
  CreateTestDto,
  SubmitTestAttemptDto,
} from './types/tests-request.dto.js';
import {
  CreateTestResponseDto,
  GetTestResponse,
} from './types/tests-response.dto.js';
import { TestsPublisher } from './tests.publisher.js';
import { BRAKE_TRANSACTION_NUM } from '../utils/demos.js';
import { RedisCacheService } from '../redis/cache/cache.service.js';
import { jitter } from '../utils/jitter.js';
import {
  getRedisUserTestsCacheKey,
  getRedisUserTestsLockKey,
} from '../contracts/generation/constants.js';
import { randomUUID } from 'crypto';
import validateAnswersDto from './utils/validate-answers-dto.js';
import {
  ForbiddenProblem,
  NotFoundProblem,
  UnprocessableProblem,
} from '../exceptions/problem-errors.js';
import { AttemptsService } from '../attempts/attempts.service.js';
import { QuestionType } from '../types/temporary.js';
import { EvaluateTestResponse } from '../attempts/types/response.js';
import { Document, DocumentStatus } from '../entities/document.js';
import { DocumentContents } from '../entities/document-contents.js';
import {
  mergeRanges,
  type MaterialIndex,
} from '../test-materials/material-index.js';
import { focusTerms, matchesFocusTerm } from '../test-materials/materials.js';
import { ConflictProblem } from '../exceptions/problem-errors.js';

@Injectable()
export class TestsService {
  constructor(
    @InjectRepository(GenerationJob)
    private readonly generationJobsRepo: Repository<GenerationJob>,
    @InjectRepository(Test)
    private readonly testsRepo: Repository<Test>,
    private readonly testsPublisher: TestsPublisher,
    private readonly redisCacheService: RedisCacheService,
    private readonly attemptService: AttemptsService,
  ) {}

  async create(
    { files, questionType, questionCount, focus, sections }: CreateTestDto,
    userId: string,
    skipPublish = false,
  ): Promise<CreateTestResponseDto> {
    const documents = [...new Set(files)].map((id) => ({ id }));

    const generationJobPayload = this.generationJobsRepo.create({
      user: { id: userId },
      questionCount,
      questionType,
      documents,
      materialOptions: { focus: focus?.trim(), sections },
    });
    const generationJob = await this.generationJobsRepo.manager.transaction(
      async (manager) => {
        const readyDocuments = await manager
          .createQueryBuilder(Document, 'document')
          .innerJoin(DocumentContents, 'content', 'content.id = document.id')
          .where('document.id IN (:...ids)', {
            ids: documents.map(({ id }) => id),
          })
          .andWhere('document.user_id = :userId', { userId })
          .andWhere('document.status = :status', {
            status: DocumentStatus.Completed,
          })
          .andWhere('document.parsing_error IS NULL')
          .andWhere('content.material_index IS NOT NULL')
          .select('document.id', 'id')
          .addSelect('content.material_index', 'materialIndex')
          .getRawMany<{ id: string; materialIndex: MaterialIndex }>();

        if (readyDocuments.length !== documents.length) {
          throw new ConflictProblem({
            detail:
              'All documents must belong to the user and be parsed before creating a test',
          });
        }

        if (
          sections &&
          (new Set(sections.map((item) => item.documentId)).size !==
            sections.length ||
            sections.some(
              (item) =>
                !documents.some((document) => document.id === item.documentId),
            ))
        ) {
          throw new UnprocessableProblem({
            detail:
              'Selected sections must refer to distinct selected documents',
          });
        }

        const resolvedDocuments = readyDocuments.map((document) => {
          const selected = sections?.find(
            (item) => item.documentId === document.id,
          );
          const index = document.materialIndex;
          const terms = focus ? focusTerms(focus) : [];
          const matchingTitles = terms.length
            ? index.sections.filter((section) =>
                terms.some((term) => matchesFocusTerm(section.title, term)),
              )
            : [];
          const chosen = selected
            ? selected.sectionIds.map((id) =>
                index.sections.find((section) => section.id === id),
              )
            : matchingTitles.length
              ? matchingTitles
              : index.sections.filter((section) => section.level === 1);

          if (chosen.some((section) => !section)) {
            throw new UnprocessableProblem({
              detail: 'Selected section is invalid or the document has changed',
            });
          }

          const ranges = mergeRanges(
            chosen
              .filter((section) => section != null)
              .map(({ start, end }) => ({ start, end })),
          );

          return {
            documentId: document.id,
            version: index.version,
            ranges: ranges.length ? ranges : [{ start: 0, end: index.length }],
          };
        });

        generationJobPayload.materialOptions = {
          focus: focus?.trim(),
          sections,
          resolvedDocuments,
        };

        const savedJob = await manager.save(
          GenerationJob,
          generationJobPayload,
        );

        if (!skipPublish) {
          await this.testsPublisher.testJobCreated(savedJob, manager);
        }

        if (questionCount === BRAKE_TRANSACTION_NUM) {
          throw new Error('second demo boom');
        }

        return savedJob;
      },
    );

    return {
      id: generationJob.id,
      status: generationJob.status,
      createdAt: generationJob.createdAt,
    };
  }

  async getByIdSerialized(
    testId: string,
    userId: string,
  ): Promise<GetTestResponse> {
    const test = await this.testsRepo.findOne({
      where: {
        id: testId,
        user: { id: userId },
      },
      relations: {
        questions: {
          answerOptions: true,
        },
      },
      select: {
        id: true,
        name: true,
        questions: {
          id: true,
          value: true,
          questionType: true,
          answerOptions: {
            id: true,
            value: true,
          },
        },
      },
    });

    if (!test) {
      throw new NotFoundProblem({ detail: 'Test not found' });
    }

    return {
      ...test,
      questions: test.questions.map((question) => {
        if (question.questionType === QuestionType.MultipleChoice) {
          return question;
        }

        const { answerOptions, ...openEndedQuestion } = question;

        return openEndedQuestion;
      }),
    };
  }

  async getAllByUserId(userId: string) {
    const cache = await this.redisCacheService.get<Test[]>(
      getRedisUserTestsCacheKey(userId),
    );

    if (cache) {
      return cache;
    }

    const uniqToken = randomUUID();
    const lockTtlMs = 5000;
    const lockKey = getRedisUserTestsLockKey(userId);

    const isLockAcquired = await this.redisCacheService.acquireLock(
      lockKey,
      uniqToken,
      lockTtlMs,
    );

    if (isLockAcquired) {
      try {
        const tests = await this.testsRepo.find({
          where: { user: { id: userId } },
        });

        await this.redisCacheService.set(
          getRedisUserTestsCacheKey(userId),
          tests,
          jitter(300, 0.4),
        );

        return tests;
      } finally {
        await this.redisCacheService.releaseLock(
          getRedisUserTestsLockKey(userId),
          uniqToken,
        );
      }
    } else {
      return (
        (await this.redisCacheService.waitAndRead<Test[]>(
          getRedisUserTestsCacheKey(userId),
          getRedisUserTestsLockKey(userId),
        )) ?? []
      );
    }
  }

  async attempt(
    testId: string,
    userId: string,
    answers: SubmitTestAttemptDto,
  ): Promise<EvaluateTestResponse> {
    if (!validateAnswersDto(answers)) {
      throw new UnprocessableProblem({
        detail: 'Attempt should have answer or its id',
      });
    }

    const test = await this.getById(testId);

    if (test.userId !== userId) {
      throw new ForbiddenProblem({
        detail: `User with ${userId} doesnt have access to test ${testId}`,
      });
    }

    return this.attemptService.evaluateTest(test, answers, userId);
  }

  async getAttemptResult(testId: string, attemptId: string, userId: string) {
    return this.attemptService.getResult(testId, attemptId, userId);
  }

  async getById(testId: string): Promise<Test> {
    const test = await this.testsRepo.findOne({
      where: { id: testId },
      relations: { questions: { answerOptions: true } },
    });

    if (!test) {
      throw new NotFoundProblem({ detail: `Test with ${testId} not found` });
    }

    return test;
  }
}
