import { Injectable, Logger } from '@nestjs/common';
import {
  DoclingClient,
  type ConvertDocumentsOptions,
} from '@docling/docling-client';
import { Env } from '../config/env.schema.js';
import { ConfigService } from '@nestjs/config';
import { extname } from 'node:path';
import { readFile } from 'node:fs/promises';
import { PDFDocument } from 'pdf-lib';
import { readPlainTextMarkdown, toMarkdown } from './utils/mapper.js';

@Injectable()
export class DoclingService {
  private readonly logger = new Logger(DoclingService.name);
  private readonly client: DoclingClient;
  constructor(configService: ConfigService<Env, true>) {
    const port = configService.get('DOCLING_PORT');
    const host = configService.get('DOCLING_HOST');
    const apiKey = configService.get('DOCLING_API_KEY');

    this.client = new DoclingClient({
      baseUrl: `http://${host}:${port}`,
      apiKey,
    });
  }

  async parse(filePath: string): Promise<string> {
    const start = Date.now();
    const extension = extname(filePath).toLowerCase();

    if (extension === '.txt' || extension === '.md') {
      return readPlainTextMarkdown(filePath);
    }

    const options: ConvertDocumentsOptions = {
      to_formats: ['md'],
      image_export_mode: 'placeholder',
      do_ocr: false,
      do_table_structure: true,
      table_mode: 'accurate',
    };
    const markdown = await this.convert(filePath, options);

    if (!markdown.trim()) {
      throw new Error(`Docling did not extract text from ${filePath}`);
    }

    this.logger.log(`Parsed ${filePath} in ${Date.now() - start} ms`);

    return markdown;
  }

  async submit(filePath: string, ocr: boolean): Promise<string> {
    const extension = extname(filePath).toLowerCase();
    const pages =
      extension === '.pdf'
        ? (await PDFDocument.load(await readFile(filePath))).getPageCount()
        : 0;
    const job = await this.client.submitSource(filePath, {
      options: {
        to_formats: ['md'],
        image_export_mode: 'placeholder',
        do_ocr: ocr,
        do_table_structure: true,
        table_mode: pages > 100 ? 'fast' : 'accurate',
      },
      target: { kind: 'inbody' },
    });

    return job.taskId;
  }

  async poll(taskId: string): Promise<string | null> {
    const status = await this.client.poll(taskId);

    if (status.task_status === 'pending' || status.task_status === 'started') {
      return null;
    }

    if (
      status.task_status !== 'success' &&
      status.task_status !== 'partial_success'
    ) {
      throw new Error(
        `Docling task ${taskId} failed: ${status.error_message ?? status.task_status}`,
      );
    }

    return toMarkdown(await this.client.getResult(taskId));
  }

  private async convert(
    filePath: string,
    options: ConvertDocumentsOptions,
  ): Promise<string> {
    const job = await this.client.submitSource(filePath, {
      options,
      target: { kind: 'inbody' },
    });

    await job.wait();

    return toMarkdown(await this.client.getResult(job.taskId));
  }
}
