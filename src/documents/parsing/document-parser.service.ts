import { Injectable, Logger } from '@nestjs/common';
import {
  DoclingResultExpiredError,
  DoclingTaskNotFoundError,
} from '@docling/docling-client';
import { EntityManager } from 'typeorm';
import { DoclingService } from '../../docling/docling.service.js';
import { readPlainTextMarkdown } from '../../docling/utils/mapper.js';
import { DocumentContents } from '../../entities/document-contents.js';
import { Document } from '../../entities/document.js';
import { StorageService } from '../../storage/storage.service.js';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, extname, join } from 'node:path';
import { parsePdfWithAnchors } from './pdf-parser.js';
import {
  buildMaterialIndex,
  type HeadingAnchor,
} from '../../test-materials/material-index.js';

const PARSER_VERSION = 1;

@Injectable()
export class DocumentParserService {
  private readonly logger = new Logger(this.constructor.name);

  constructor(
    private readonly doclingService: DoclingService,
    private readonly storageService: StorageService,
  ) {}

  async indexExisting(
    id: string,
    userId: string,
    manager: EntityManager,
  ): Promise<void> {
    const document = await manager.getRepository(Document).findOne({
      where: { id, user: { id: userId } },
      relations: { user: true },
      lock: { mode: 'pessimistic_write', tables: ['documents'] },
    });

    if (!document) {
      throw new Error('Document not found');
    }
    const contents = await manager
      .getRepository(DocumentContents)
      .findOneBy({ id });

    if (!contents) {
      throw new Error('Document has not been parsed');
    }

    if (contents.materialIndex) {
      return;
    }
    let anchors: HeadingAnchor[] = [];

    if (
      extname(document.name).toLowerCase() === '.pdf' &&
      !document.parsingOcr
    ) {
      const parsed = await this.withFile(document, parsePdfWithAnchors);

      if (parsed.markdown !== contents.markdown) {
        throw new Error(
          'Stored PDF text differs from the current parser output; automatic indexing is unsafe',
        );
      }

      anchors = parsed.anchors;
    }

    await manager.getRepository(DocumentContents).update(id, {
      materialIndex: buildMaterialIndex(id, contents.markdown, anchors),
    });
  }

  async parseAndSave(id: string, manager: EntityManager): Promise<boolean> {
    const document = await manager.getRepository(Document).findOne({
      where: { id },
      relations: { user: true },
      lock: { mode: 'pessimistic_write', tables: ['documents'] },
    });

    if (!document) {
      throw new Error(`Document ${id} does not exist`);
    }

    if (await manager.getRepository(DocumentContents).existsBy({ id })) {
      return true;
    }

    const extension = extname(document.name).toLowerCase();

    if (extension === '.txt' || extension === '.md') {
      const markdown = await this.withFile(document, readPlainTextMarkdown);

      await this.saveContent(id, markdown, manager);

      return true;
    }

    if (
      extension === '.pdf' &&
      !document.parsingTaskId &&
      !document.parsingOcr
    ) {
      const parsed = await this.withFile(document, parsePdfWithAnchors);

      await this.saveContent(id, parsed.markdown, manager, parsed.anchors);
      await manager.update(Document, id, { parsingError: null });

      return true;
    }

    if (!document.parsingTaskId) {
      const taskId = await this.withFile(document, (path) =>
        this.doclingService.submit(path, document.parsingOcr),
      );

      await manager.update(Document, id, {
        parsingTaskId: taskId,
        parsingError: null,
      });
      this.logger.log(`Started Docling task ${taskId} for document ${id}`);

      return false;
    }

    let markdown: string | null;

    try {
      markdown = await this.doclingService.poll(document.parsingTaskId);
    } catch (error) {
      if (
        error instanceof DoclingTaskNotFoundError ||
        error instanceof DoclingResultExpiredError
      ) {
        await manager.update(Document, id, { parsingTaskId: null });
        this.logger.warn(
          `Docling task ${document.parsingTaskId} disappeared; scheduling a new task`,
        );

        return false;
      }

      throw error;
    }

    if (markdown === null) {
      return false;
    }

    if (!markdown.trim()) {
      throw new Error(`Docling did not extract text from document ${id}`);
    }

    await this.saveContent(id, markdown, manager);
    await manager.update(Document, id, {
      parsingTaskId: null,
      parsingError: null,
    });
    this.logger.log(`Successfully parsed document ${id}`);

    return true;
  }

  private async saveContent(
    id: string,
    markdown: string,
    manager: EntityManager,
    anchors: HeadingAnchor[] = [],
  ): Promise<void> {
    await manager.getRepository(DocumentContents).insert({
      id,
      version: PARSER_VERSION,
      markdown,
      materialIndex: buildMaterialIndex(id, markdown, anchors),
    });
  }

  private async withFile<T>(
    document: Document,
    process: (path: string) => Promise<T>,
  ): Promise<T> {
    if (!document.storageKey.startsWith(`uploads/${document.user.id}/`)) {
      return process(join('uploads', document.user.id, document.storageKey));
    }

    const directory = await mkdtemp(join(tmpdir(), 'document-parser-'));

    try {
      const path = join(directory, basename(document.storageKey));

      await writeFile(
        path,
        await this.storageService.getObject(document.storageKey),
      );

      return await process(path);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  }
}
