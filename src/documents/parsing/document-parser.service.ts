import { Injectable, Logger } from '@nestjs/common';
import { EntityManager, Repository } from 'typeorm';
import { DoclingService } from '../../docling/docling.service.js';
import { DocumentContents } from '../../entities/document-contents.js';
import { Document } from '../../entities/document.js';
import { StorageService } from '../../storage/storage.service.js';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';

const PARSER_VERSION = 1;

@Injectable()
export class DocumentParserService {
  private logger = new Logger(this.constructor.name);
  constructor(
    private readonly doclingService: DoclingService,
    private readonly storageService: StorageService,
  ) {}

  async parseAndSave(id: string, manager: EntityManager): Promise<void> {
    const document = await manager
      .createQueryBuilder(Document, 'document')
      .setOnLocked('skip_locked')
      .where({ id })
      .leftJoin('document.user', 'user')
      .addSelect('user.id')
      .getOne();

    if (!document) {
      throw new Error('Document doesnt exist');
    }

    const userId = document.user.id;

    const markdown = document.storageKey.startsWith(`uploads/${userId}/`)
      ? await this.parseStoredDocument(document.storageKey)
      : await this.doclingService.parse(
          join('uploads', userId, document.storageKey),
        );

    await manager
      .createQueryBuilder(DocumentContents, 'document_contents')
      .insert()
      .into('document_contents')
      .values({ id: document.id, version: PARSER_VERSION, markdown })
      .execute();
    this.logger.log('Successfully parsed and saved results');
  }

  private async parseStoredDocument(key: string): Promise<string> {
    const directory = await mkdtemp(join(tmpdir(), 'document-parser-'));

    try {
      const filePath = join(directory, basename(key));

      await writeFile(filePath, await this.storageService.getObject(key));

      return await this.doclingService.parse(filePath);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  }
}
