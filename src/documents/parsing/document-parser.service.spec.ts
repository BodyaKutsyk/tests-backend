import { jest } from '@jest/globals';
import { DoclingTaskNotFoundError } from '@docling/docling-client';
import { DocumentParserService } from './document-parser.service.js';
import { Document } from '../../entities/document.js';
import { DataSource, type FindOneOptions } from 'typeorm';
import { dataSourceOptions } from '../../data-source.js';

describe('document parsing recovery', () => {
  const document = {
    id: 'document',
    name: 'file.pdf',
    storageKey: 'file.pdf',
    user: { id: 'user' },
    parsingTaskId: 'task',
    parsingOcr: false,
  };
  const findOne =
    jest.fn<(options: FindOneOptions<Document>) => Promise<unknown>>();
  const existsBy = jest.fn<() => Promise<boolean>>();
  const insert = jest.fn<() => Promise<void>>();
  const update = jest.fn<() => Promise<void>>();
  const poll = jest.fn<() => Promise<string | null>>();
  const submit = jest.fn<() => Promise<string>>();
  const manager = {
    getRepository: (entity: unknown) =>
      entity === Document ? { findOne } : { existsBy, insert },
    update,
  };
  const service = new DocumentParserService(
    { poll, submit } as never,
    {} as never,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    findOne.mockResolvedValue({ ...document });
    existsBy.mockResolvedValue(false);
    update.mockResolvedValue();
    insert.mockResolvedValue();
  });

  it('keeps the existing task while it is running', async () => {
    poll.mockResolvedValue(null);
    expect(await service.parseAndSave('document', manager as never)).toBe(
      false,
    );
    expect(poll).toHaveBeenCalledWith('task');
    expect(submit).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  });

  it('builds a PostgreSQL lock only for the documents table', async () => {
    poll.mockResolvedValue(null);
    await service.parseAndSave('document', manager as never);

    const dataSource = new DataSource(dataSourceOptions);

    await (
      dataSource as unknown as { buildMetadatas(): Promise<void> }
    ).buildMetadatas();
    const options = findOne.mock.calls[0][0];
    const sql = dataSource
      .getRepository(Document)
      .createQueryBuilder('Document')
      .setFindOptions(options)
      .getQuery();

    expect(sql).toContain('FOR UPDATE OF "Document"');
  });

  it('saves the result of an existing task', async () => {
    poll.mockResolvedValue('content');
    expect(await service.parseAndSave('document', manager as never)).toBe(true);
    expect(insert).toHaveBeenCalledWith({
      id: 'document',
      version: 1,
      markdown: 'content',
      materialIndex: expect.objectContaining({ sections: [], length: 7 }),
    });
    expect(update).toHaveBeenCalledWith(Document, 'document', {
      parsingTaskId: null,
      parsingError: null,
    });
  });

  it('clears the task id when Docling no longer has it', async () => {
    poll.mockRejectedValue(new DoclingTaskNotFoundError('task'));
    expect(await service.parseAndSave('document', manager as never)).toBe(
      false,
    );
    expect(update).toHaveBeenCalledWith(Document, 'document', {
      parsingTaskId: null,
    });
  });
});
