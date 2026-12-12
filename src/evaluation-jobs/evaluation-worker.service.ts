import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { AiService } from '@nestjs/ai';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, LessThan, Repository } from 'typeorm';
import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { Attempt } from '../entities/attempt.js';
import { DocumentContents } from '../entities/document-contents.js';
import { Evaluation } from '../entities/evaluation.js';
import { Question } from '../entities/question.js';
import {
  EvaluationJob,
  EvaluationJobStatus,
} from '../entities/evaluation-job.js';
import { QuestionType } from '../types/temporary.js';
import { evaluationPrompt, EvaluationInput } from './evaluation-prompt.js';
import { LlmService } from '../llm/llm.service.js';
import {
  dominantScript,
  hasWrongScript,
} from '../generation-jobs/workers/generation-utils/content.js';

const LOCAL_BATCH_SIZE = 1;
const REMOTE_BATCH_SIZE = 10;
const TOKENS_PER_RESPONSE = 300;
const POLL_INTERVAL_MS = 10_000;
const LEASE_MS = 5 * 60_000;
const MAX_RETRIES = 3;
const RETRY_DELAY_MS = 30_000;
const evaluationSchema = z.object({
  results: z.array(
    z.object({
      responseId: z.string(),
      score: z.number().int().min(0).max(100),
      explanation: z.string().nullable().optional(),
      needsReview: z.boolean().optional(),
    }),
  ),
});

type EvaluationResult = z.infer<typeof evaluationSchema>['results'][number];

function fallback(input: EvaluationInput): EvaluationResult {
  const text = input.question;
  const explanation =
    dominantScript(text) === 'cyrillic'
      ? /[ыэъё]/i.test(text) && !/[іїєґ]/i.test(text)
        ? 'Не удалось выполнить автоматическое оценивание. Требуется проверка.'
        : 'Не вдалося виконати автоматичне оцінювання. Потрібна перевірка.'
      : 'Automatic assessment was unsuccessful. Review is needed.';

  return {
    responseId: input.responseId,
    score: 0,
    explanation,
    needsReview: true,
  };
}

@Injectable()
export class EvaluationWorkerService
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(EvaluationWorkerService.name);
  private timer?: ReturnType<typeof setTimeout>;
  private current?: Promise<void>;
  private stopping = false;

  constructor(
    @InjectRepository(EvaluationJob)
    private readonly jobs: Repository<EvaluationJob>,
    private readonly ai: AiService,
    private readonly llm: LlmService,
  ) {}

  onApplicationBootstrap(): void {
    this.schedule(0);
  }

  async onModuleDestroy(): Promise<void> {
    this.stopping = true;

    if (this.timer) {
      clearTimeout(this.timer);
    }

    await this.current;
  }

  private schedule(delay: number): void {
    if (this.stopping) {
      return;
    }

    this.timer = setTimeout(() => {
      this.current = this.run()
        .catch((error: unknown) => {
          this.logger.error('Evaluation worker failed', error);
        })
        .finally(() => this.schedule(POLL_INTERVAL_MS));
    }, delay);
  }

  private async run(): Promise<void> {
    const statuses = In([
      EvaluationJobStatus.Queued,
      EvaluationJobStatus.Evaluating,
    ]);
    const jobs = await this.jobs.find({
      where: [
        { status: statuses, leaseUntil: IsNull() },
        { status: statuses, leaseUntil: LessThan(new Date()) },
      ],
      order: { createdAt: 'ASC' },
      take: 20,
    });

    for (const job of jobs) {
      if (this.stopping) {
        return;
      }
      await this.process(job.id);
    }
  }

  private async process(jobId: string): Promise<void> {
    const token = randomUUID();
    const claimed = await this.jobs
      .createQueryBuilder()
      .update()
      .set({
        status: EvaluationJobStatus.Evaluating,
        leaseToken: token,
        leaseUntil: new Date(Date.now() + LEASE_MS),
      })
      .where(
        'id = :id AND status IN (:...statuses) AND (lease_until IS NULL OR lease_until < CURRENT_TIMESTAMP)',
        {
          id: jobId,
          statuses: [
            EvaluationJobStatus.Queued,
            EvaluationJobStatus.Evaluating,
          ],
        },
      )
      .returning('id')
      .execute();

    if (!claimed.affected) {
      return;
    }

    let job: EvaluationJob | undefined;

    try {
      job = await this.jobs.findOneOrFail({
        where: { id: jobId },
        relations: { attempt: true },
      });

      await this.evaluate(job, token);
    } catch (error) {
      const retries = (job?.retryCount ?? 0) + 1;
      const retry = retries <= MAX_RETRIES;

      await this.jobs.update(
        { id: jobId, leaseToken: token },
        {
          status: retry
            ? EvaluationJobStatus.Queued
            : EvaluationJobStatus.Failed,
          retryCount: retries,
          leaseToken: null,
          leaseUntil: retry
            ? new Date(Date.now() + RETRY_DELAY_MS * retries)
            : null,
        },
      );
      this.logger.error(`Evaluation job ${jobId} failed`, error);

      if (retry) {
        this.logger.warn(
          `Retrying evaluation job ${jobId} (${retries}/${MAX_RETRIES})`,
        );
      }
    }
  }

  private async evaluate(job: EvaluationJob, token: string): Promise<void> {
    this.logger.debug(
      `Loading attempt and document content for evaluation job ${job.id}`,
    );
    const attempt = await this.jobs.manager
      .getRepository(Attempt)
      .findOneOrFail({
        where: { id: job.attempt.id },
        relations: {
          test: { questions: true },
          responses: { question: true, answerOption: true, evaluation: true },
        },
      });

    const contents = await this.jobs.manager
      .getRepository(DocumentContents)
      .createQueryBuilder('content')
      .innerJoin('content.document', 'document')
      .innerJoin('document.tests', 'test', 'test.id = :testId', {
        testId: attempt.test.id,
      })
      .select('content.markdown', 'markdown')
      .getRawMany<{ markdown: string }>();
    const content = contents.map((item) => item.markdown).join('\n\n');

    if (!content.trim()) {
      throw new Error('Document content is not available');
    }

    const pending = attempt.responses.filter(
      (response) =>
        response.question.questionType === QuestionType.OpenEnded &&
        !response.evaluation,
    );

    const evidence = pending.length
      ? await this.jobs.manager.getRepository(Question).find({
          where: { id: In(pending.map((response) => response.question.id)) },
          select: { id: true, expectedAnswer: true, sourceExcerpt: true },
        })
      : [];
    const evidenceByQuestion = new Map(
      evidence.map((question) => [question.id, question]),
    );

    this.logger.debug(
      `Evaluating ${pending.length} open-ended responses for job ${job.id}`,
    );

    const batchSize = this.llm.isLocal() ? LOCAL_BATCH_SIZE : REMOTE_BATCH_SIZE;

    for (let offset = 0; offset < pending.length; offset += batchSize) {
      if (this.stopping) {
        await this.jobs.update(
          { id: job.id, leaseToken: token },
          { leaseToken: null, leaseUntil: null },
        );

        return;
      }

      const batch = pending.slice(offset, offset + batchSize);
      const inputs: EvaluationInput[] = batch.map((response, index) => {
        const question = evidenceByQuestion.get(response.question.id);

        return {
          responseId: String(index + 1),
          question: response.question.value,
          answer: response.value ?? '',
          expectedAnswer: question?.expectedAnswer,
          sourceExcerpt: question?.sourceExcerpt,
        };
      });

      this.logger.debug(
        `Requesting evaluation of responses ${offset + 1}-${offset + batch.length}/${pending.length} for job ${job.id}`,
      );
      let results: EvaluationResult[];

      try {
        const { object, usage } = await this.ai.generateObject({
          model: 'default',
          label: 'test-evaluation',
          schema: evaluationSchema,
          maxOutputTokens: TOKENS_PER_RESPONSE * batch.length,
          temperature: 0.2,
          ...evaluationPrompt(content, inputs),
        });

        this.logger.debug(
          `AI response received for evaluation job ${job.id} (output tokens: ${usage?.outputTokens ?? 'unknown'})`,
        );
        const ids = new Set(object.results.map((result) => result.responseId));

        if (
          ids.size !== batch.length ||
          object.results.length !== batch.length ||
          inputs.some((input) => !ids.has(input.responseId))
        ) {
          throw new Error(
            `AI returned an incomplete or invalid evaluation batch: expected ${inputs.map((input) => input.responseId).join(',')}, received ${object.results.map((result) => result.responseId).join(',')}`,
          );
        }

        const uncertain = object.results.filter(
          (result) => result.needsReview !== false,
        );

        if (uncertain.length) {
          const uncertainIds = new Set(
            uncertain.map((result) => result.responseId),
          );
          const retryInputs = inputs.filter((input) =>
            uncertainIds.has(input.responseId),
          );

          try {
            const retry = await this.ai.generateObject({
              model: 'default',
              label: 'test-evaluation-context',
              schema: evaluationSchema,
              maxOutputTokens: TOKENS_PER_RESPONSE * retryInputs.length,
              temperature: 0.2,
              ...evaluationPrompt(content, retryInputs, true),
            });
            const retryIds = retry.object.results.map(
              (result) => result.responseId,
            );

            if (
              retryIds.length !== retryInputs.length ||
              new Set(retryIds).size !== retryInputs.length ||
              retryIds.some((id) => !uncertainIds.has(id))
            ) {
              throw new Error(
                'AI returned an incomplete or invalid additional context batch',
              );
            }

            const replacements = new Map(
              retry.object.results.map((result) => [result.responseId, result]),
            );

            object.results = object.results.map(
              (result) => replacements.get(result.responseId) ?? result,
            );
          } catch (error) {
            this.logger.warn(
              `Additional context evaluation failed for job ${job.id}`,
              error,
            );
          }
        }

        results = object.results.map((result) => {
          const input = inputs[Number(result.responseId) - 1];

          if (result.needsReview !== false) {
            return fallback(input);
          }

          if (result.score === 100) {
            return { ...result, explanation: null };
          }
          const text = result.explanation?.trim();

          if (!text || hasWrongScript(text, dominantScript(input.question))) {
            return fallback(input);
          }

          const explanation =
            text.length > 240 ? `${text.slice(0, 239).trimEnd()}…` : text;

          return { ...result, explanation };
        });
      } catch (error) {
        if (job.retryCount < MAX_RETRIES) {
          throw error;
        }
        this.logger.warn(
          `AI evaluation failed after retries for job ${job.id}; using a fallback score`,
        );
        results = inputs.map(fallback);
      }

      await this.jobs.manager.transaction(async (manager) => {
        const lease = await manager
          .getRepository(EvaluationJob)
          .update(
            { id: job.id, leaseToken: token },
            { leaseUntil: new Date(Date.now() + LEASE_MS), retryCount: 0 },
          );

        if (!lease.affected) {
          throw new Error('Evaluation job lease expired');
        }
        await manager.save(
          Evaluation,
          results.map((result) =>
            manager.create(Evaluation, {
              evaluationJob: { id: job.id },
              response: { id: batch[Number(result.responseId) - 1].id },
              score: result.score,
              isCorrect: result.score === 100,
              explanation: result.explanation,
            }),
          ),
        );
        await manager.increment(
          EvaluationJob,
          { id: job.id },
          'processed',
          batch.length,
        );
      });
      job.retryCount = 0;
      this.logger.debug(
        `Evaluated ${offset + batch.length}/${pending.length} responses for job ${job.id}`,
      );
    }

    const evaluations = await this.jobs.manager
      .getRepository(Evaluation)
      .find({ where: { evaluationJob: { id: job.id } } });
    const multipleChoice = attempt.responses.filter(
      (response) =>
        response.question.questionType === QuestionType.MultipleChoice &&
        response.answerOption?.isCorrect,
    ).length;
    const total =
      multipleChoice * 100 +
      evaluations.reduce((sum, evaluation) => sum + evaluation.score, 0);
    const score = Math.round(total / attempt.test.questions.length);

    await this.jobs.manager.transaction(async (manager) => {
      const completed = await manager.update(
        EvaluationJob,
        { id: job.id, leaseToken: token },
        {
          status: EvaluationJobStatus.Done,
          leaseToken: null,
          leaseUntil: null,
        },
      );

      if (!completed.affected) {
        throw new Error('Evaluation job lease expired');
      }
      await manager.update(Attempt, attempt.id, { score });
    });
    this.logger.debug(`Evaluation job ${job.id} completed with score ${score}`);
  }
}
