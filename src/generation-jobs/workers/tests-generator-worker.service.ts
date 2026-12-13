import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { GenerationJob } from '../../entities/generation-job.js';
import { Repository } from 'typeorm';
import { AiService } from '@nestjs/ai';
import { z } from 'zod';
import { createGeneratedTestSchema } from '../types/schemas.js';
import { DocumentContents } from '../../entities/document-contents.js';
import { QuestionType } from '../../types/temporary.js';
import { generatePrompt } from './generate-prompt.js';
import {
  selectSections,
  selectFocusedChunks,
  type MaterialOptions,
} from '../../test-materials/materials.js';
import { DocumentNotReadyError } from '../document-not-ready.error.js';
import { GENERATION_CONFIG as config } from './generation-utils/config.js';
import { LlmService } from '../../llm/llm.service.js';
import {
  splitContent,
  normalizeText,
  dominantScript,
  hasWrongScript,
  selectChunkIndex,
  isDocumentMetadataQuestion,
} from './generation-utils/content.js';

export type GeneratedQuestion = {
  text: string;
  type: QuestionType;
  explanation: string;
  sourceExcerpt?: string;
  options: Array<{ text: string; isCorrect: boolean }>;
};

interface GenerateProps {
  jobId: string;
  questionCount: number;
  questionType: QuestionType;
  materialOptions?: MaterialOptions | null;
}

@Injectable()
export class TestsGeneratorWorkerService {
  private readonly logger = new Logger(this.constructor.name);
  constructor(
    @InjectRepository(GenerationJob)
    private readonly generationJobRepo: Repository<GenerationJob>,
    private readonly ai: AiService,
    private readonly llm: LlmService,
  ) {}

  async generate(
    { jobId, questionCount, questionType, materialOptions }: GenerateProps,
    checkpoint: {
      questions: GeneratedQuestion[];
      attempts: number;
      emptyBatches: number;
    },
    saveProgress: (checkpoint: {
      questions: GeneratedQuestion[];
      attempts: number;
      emptyBatches: number;
    }) => Promise<void>,
  ): Promise<GeneratedQuestion[]> {
    try {
      const content = await this.getDocumentContent(jobId, materialOptions);

      if (!content.length) {
        throw new Error(`No document content for generation job ${jobId}`);
      }

      this.logger.debug(`Sending prompt for generation job ${jobId}`);

      const questions = await this.sendGenerateReq(
        content,
        materialOptions?.focus
          ? selectFocusedChunks(content, materialOptions.focus, {
              allowUnmatched: Boolean(materialOptions.sections?.length),
            })
          : splitContent(content),
        questionCount,
        questionType,
        checkpoint,
        saveProgress,
        materialOptions?.focus,
      );

      this.logger.debug(`AI response received for job ${jobId}`);

      return questions;
    } catch (e) {
      if (!(e instanceof DocumentNotReadyError)) {
        this.logger.error(`AI generation failed for job ${jobId}`, e);
      }

      throw e;
    }
  }

  private async sendGenerateReq(
    content: string,
    chunks: string[],
    questionCount: number,
    questionType: QuestionType,
    checkpoint: {
      questions: GeneratedQuestion[];
      attempts: number;
      emptyBatches: number;
    },
    saveProgress: (checkpoint: {
      questions: GeneratedQuestion[];
      attempts: number;
      emptyBatches: number;
    }) => Promise<void>,
    focus?: string,
  ) {
    if (!chunks.length) {
      throw new Error('Document content is empty');
    }

    let batchIndex = checkpoint.attempts;
    const questions = [...checkpoint.questions];
    const seenQuestions = new Set(
      questions.map((question) => normalizeText(question.text)),
    );
    const seenOptionSets = new Set(
      questions
        .filter((question) => question.options.length)
        .map((question) =>
          JSON.stringify(
            question.options.map((option) => normalizeText(option.text)).sort(),
          ),
        ),
    );
    const script = dominantScript(content);
    let duplicateOnlyBatches = checkpoint.emptyBatches;
    const batchSize = this.llm.isLocal()
      ? config.localBatchSize
      : config.remoteBatchSize;
    const plannedBatches = Math.ceil(questionCount / batchSize);
    const maxAttempts =
      Math.max(
        plannedBatches,
        checkpoint.attempts +
          Math.ceil((questionCount - questions.length) / batchSize),
      ) +
      Math.min(
        config.maxExtraAttempts,
        Math.max(config.minExtraAttempts, chunks.length),
      );

    while (questions.length < questionCount && batchIndex < maxAttempts) {
      if (duplicateOnlyBatches >= config.maxEmptyBatches) {
        this.logger.warn(
          `Stopping after ${duplicateOnlyBatches} attempts without progress: generated ${questions.length}/${questionCount} questions`,
        );
        break;
      }

      const count = Math.min(batchSize, questionCount - questions.length);
      const attempt = batchIndex++;
      const chunkIndex = selectChunkIndex(
        attempt,
        chunks.length,
        plannedBatches,
      );
      const prompt = generatePrompt(
        questionType,
        count,
        chunks[chunkIndex],
        questions
          .slice(-config.recentQuestions)
          .map((question) =>
            question.text.slice(0, config.recentQuestionLength),
          ),
        focus,
      );

      this.logger.debug(
        `Requesting question ${questions.length + 1}/${questionCount} from excerpt ${chunkIndex + 1}/${chunks.length} (attempt ${attempt + 1})`,
      );
      let result;

      try {
        result = await this.ai.generateObject({
          model: config.model,
          label: config.label,
          schema: createGeneratedTestSchema(questionType, count),
          maxOutputTokens:
            count *
            (questionType === QuestionType.MultipleChoice
              ? config.multipleChoiceTokens
              : config.openEndedTokens),
          temperature: config.temperature,
          ...prompt,
        });
      } catch (error) {
        if (!questions.length) {
          throw error;
        }

        this.logger.warn(
          `Generation failed after ${questions.length} questions; returning partial result`,
          error,
        );
        break;
      }

      const { object, usage } = result;

      const previousCount = questions.length;

      this.collectQuestions(
        object.questions,
        questionType,
        chunks[chunkIndex],
        questions,
        seenQuestions,
        seenOptionSets,
        script,
      );

      duplicateOnlyBatches =
        questions.length === previousCount ? duplicateOnlyBatches + 1 : 0;

      await saveProgress({
        questions,
        attempts: batchIndex,
        emptyBatches: duplicateOnlyBatches,
      });

      this.logger.debug(
        `Generated ${questions.length}/${questionCount} questions from excerpt ${chunkIndex + 1}/${chunks.length} (output tokens: ${usage?.outputTokens ?? 'unknown'})`,
      );
    }

    if (questions.length < questionCount) {
      this.logger.warn(
        `Generated ${questions.length}/${questionCount} questions after ${batchIndex} attempts`,
      );
    }

    return questions;
  }

  private collectQuestions(
    batch: z.infer<ReturnType<typeof createGeneratedTestSchema>>['questions'],
    questionType: QuestionType,
    sourceExcerpt: string,
    questions: GeneratedQuestion[],
    seenQuestions: Set<string>,
    seenOptionSets: Set<string>,
    script: ReturnType<typeof dominantScript>,
  ): void {
    for (const question of batch) {
      if (isDocumentMetadataQuestion(question.text)) {
        this.logger.warn('Skipping question about document metadata');
        continue;
      }

      const texts = [question.text, question.explanation, ...question.options];
      const exceedsLimit =
        question.text.trim().length > config.questionLength ||
        question.explanation.trim().length > config.explanationLength ||
        question.options.some(
          (option) => option.trim().length > config.optionLength,
        );
      const wrongScript = texts.some((text) => hasWrongScript(text, script));

      if (exceedsLimit || wrongScript) {
        this.logger.warn(
          `Skipping question: ${exceedsLimit ? 'length limit exceeded' : 'language script differs from document'}`,
        );
        continue;
      }

      const normalizedText = normalizeText(question.text);

      if (seenQuestions.has(normalizedText)) {
        this.logger.warn(
          `Skipping duplicate generated question: ${question.text}`,
        );
        continue;
      }

      if ('correctOptionIndex' in question) {
        const { correctOptionIndex, options, ...data } = question;
        const normalizedOptions = options.map(normalizeText);
        const optionSet = JSON.stringify([...normalizedOptions].sort());

        if (
          normalizedOptions.some((option) => !option) ||
          new Set(normalizedOptions).size !== options.length ||
          seenOptionSets.has(optionSet)
        ) {
          this.logger.warn(
            `Skipping question with repeated answer options: ${question.text}`,
          );
          continue;
        }

        seenOptionSets.add(optionSet);
        seenQuestions.add(normalizedText);
        const shuffledOptions = options.map((text, index) => ({
          text,
          isCorrect: index === correctOptionIndex,
        }));

        for (let index = shuffledOptions.length - 1; index > 0; index--) {
          const swapIndex = Math.floor(Math.random() * (index + 1));

          [shuffledOptions[index], shuffledOptions[swapIndex]] = [
            shuffledOptions[swapIndex],
            shuffledOptions[index],
          ];
        }

        questions.push({
          ...data,
          type: questionType,
          sourceExcerpt,
          options: shuffledOptions,
        });
      } else {
        seenQuestions.add(normalizedText);
        questions.push({
          ...question,
          type: questionType,
          sourceExcerpt,
          options: [],
        });
      }
    }
  }

  private async getDocumentContent(
    jobId: string,
    options?: MaterialOptions | null,
  ) {
    if (options?.resolvedDocuments) {
      const fragments: string[] = [];

      for (const document of options.resolvedDocuments) {
        for (const range of document.ranges) {
          const rows: Array<{ excerpt: string }> =
            await this.generationJobRepo.manager.query(
              `SELECT substring(markdown from $2 for $3) AS excerpt
             FROM document_contents WHERE id = $1 AND material_index->>'version' = $4`,
              [
                document.documentId,
                range.start + 1,
                range.end - range.start,
                document.version,
              ],
            );

          if (!rows.length) {
            throw new Error('Document material version has changed');
          }

          fragments.push(rows[0].excerpt);
        }
      }

      return fragments.join('\n\n');
    }

    this.logger.debug(`Loading document content for job ${jobId}`);
    const rows = await this.generationJobRepo
      .createQueryBuilder('job')
      .innerJoin('job.documents', 'document')
      .leftJoin(DocumentContents, 'content', 'content.id = document.id')
      .select('content.markdown', 'markdown')
      .addSelect('document.id', 'id')
      .addSelect('document.parsingError', 'parsingError')
      .where('job.id = :jobId', { jobId })
      .orderBy('document.createdAt', 'ASC')
      .getRawMany<{
        id: string;
        markdown: string | null;
        parsingError: string | null;
      }>();

    if (!rows.length) {
      throw new Error(`No documents found for generation job ${jobId}`);
    }

    const failed = rows.find((row) => row.parsingError);

    if (failed) {
      throw new Error(`Document parsing failed: ${failed.parsingError}`);
    }

    if (rows.some((row) => row.markdown === null)) {
      throw new DocumentNotReadyError(jobId);
    }

    const content = rows
      .map((row) => {
        const selected = options?.sections?.find(
          (section) => section.documentId === row.id,
        );

        return selected
          ? selectSections(row.markdown!, selected.sectionIds)
          : row.markdown;
      })
      .join('\n\n');

    return content;
  }
}
