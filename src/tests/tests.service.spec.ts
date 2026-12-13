import { jest } from '@jest/globals';
import { TestsService } from './tests.service.js';
import { QuestionType } from '../types/temporary.js';
import {
  ConflictProblem,
  UnprocessableProblem,
} from '../exceptions/problem-errors.js';
import { buildMaterialIndex } from '../test-materials/material-index.js';

describe('test creation', () => {
  const file = '00000000-0000-4000-8000-000000000001';
  const dto = {
    files: [file],
    questionCount: 3,
    questionType: QuestionType.OpenEnded,
  };
  const markdown = '# Networking\nOSPF uses areas.';

  function setup(
    rows: {
      id: string;
      materialIndex: ReturnType<typeof buildMaterialIndex>;
    }[],
  ) {
    const query: any = {};

    for (const method of [
      'innerJoin',
      'where',
      'andWhere',
      'select',
      'addSelect',
    ]) {
      query[method] = jest.fn().mockReturnValue(query);
    }

    query.getRawMany = jest
      .fn<() => Promise<typeof rows>>()
      .mockResolvedValue(rows);
    const save = jest
      .fn<() => Promise<any>>()
      .mockResolvedValue({ id: 'job', status: 'queued' });
    const manager = {
      createQueryBuilder: () => query,
      save,
      transaction: async (fn: (manager: any) => Promise<any>) => fn(manager),
    };
    const repository = { manager, create: (value: unknown) => value };
    const publisher = {
      testJobCreated: jest
        .fn<() => Promise<void>>()
        .mockResolvedValue(undefined),
    };

    return {
      service: new TestsService(
        repository as any,
        {} as any,
        publisher as any,
        {} as any,
        {} as any,
      ),
      save,
      publisher,
    };
  }

  it('rejects documents without completed parsed content before publishing a job', async () => {
    const { service, save, publisher } = setup([]);

    await expect(service.create(dto, 'user')).rejects.toBeInstanceOf(
      ConflictProblem,
    );
    expect(save).not.toHaveBeenCalled();
    expect(publisher.testJobCreated).not.toHaveBeenCalled();
  });

  it('saves validated section and focus options', async () => {
    const { service, save } = setup([
      { id: file, materialIndex: buildMaterialIndex(file, markdown) },
    ]);
    const sections = [
      {
        documentId: file,
        sectionIds: [buildMaterialIndex(file, markdown).sections[0].id],
      },
    ];

    await service.create({ ...dto, sections, focus: 'OSPF' }, 'user');
    expect(save).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        materialOptions: expect.objectContaining({
          sections,
          focus: 'OSPF',
          resolvedDocuments: expect.any(Array),
        }),
      }),
    );
  });

  it('rejects a section from another document', async () => {
    const { service, save } = setup([
      { id: file, materialIndex: buildMaterialIndex(file, markdown) },
    ]);
    const sections = [
      {
        documentId: file,
        sectionIds: [buildMaterialIndex('other', markdown).sections[0].id],
      },
    ];

    await expect(
      service.create({ ...dto, sections }, 'user'),
    ).rejects.toBeInstanceOf(UnprocessableProblem);
    expect(save).not.toHaveBeenCalled();
  });
});
