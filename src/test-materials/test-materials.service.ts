import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Document, DocumentStatus } from '../entities/document.js';
import { DocumentContents } from '../entities/document-contents.js';
import {
  ConflictProblem,
  NotFoundProblem,
} from '../exceptions/problem-errors.js';
import type { MaterialIndex } from './material-index.js';
import { DocumentParserService } from '../documents/parsing/document-parser.service.js';

@Injectable()
export class TestMaterialsService {
  constructor(
    @InjectRepository(Document)
    private readonly documents: Repository<Document>,
    private readonly parser: DocumentParserService,
  ) {}

  async reindex(id: string, userId: string) {
    const current = await this.getSections(id, userId);

    if (current.status === 'processing' || current.status === 'failed') {
      throw new ConflictProblem({
        detail: 'Document parsing has not completed successfully',
      });
    }

    await this.documents.manager.transaction((manager) =>
      this.parser.indexExisting(id, userId, manager),
    );

    return this.getSections(id, userId);
  }

  async getSections(id: string, userId: string) {
    const row = await this.documents
      .createQueryBuilder('document')
      .leftJoin(DocumentContents, 'content', 'content.id = document.id')
      .select('document.status', 'status')
      .addSelect('document.parsingError', 'parsingError')
      .addSelect('content.materialIndex', 'materialIndex')
      .addSelect('content.id', 'contentId')
      .where('document.id = :id AND document.user_id = :userId', { id, userId })
      .getRawOne<{
        status: DocumentStatus;
        parsingError: string | null;
        materialIndex: MaterialIndex | null;
        contentId: string | null;
      }>();

    if (!row) {
      throw new NotFoundProblem({ detail: 'Document not found' });
    }

    if (row.parsingError || row.status === DocumentStatus.Failed) {
      return {
        documentId: id,
        status: 'failed',
        error: row.parsingError,
        sections: [],
      };
    }

    if (row.contentId && !row.materialIndex) {
      return { documentId: id, status: 'needs_index', sections: [] };
    }

    if (row.status !== DocumentStatus.Completed || !row.materialIndex) {
      return { documentId: id, status: 'processing', sections: [] };
    }

    return {
      documentId: id,
      status: 'ready',
      version: row.materialIndex.version,
      sections: row.materialIndex.sections,
    };
  }
}
