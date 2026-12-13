import { jest } from '@jest/globals';
import { TestsGeneratorWorkerService } from './tests-generator-worker.service.js';
import { QuestionType } from '../../types/temporary.js';
import { DocumentNotReadyError } from '../document-not-ready.error.js';
import { createGeneratedTestSchema } from '../types/schemas.js';

describe('TestsGeneratorWorkerService', () => {
  const question = (text: string) => ({
    text,
    explanation: 'A short answer',
    options: [],
  });

  function setup(responses: Array<unknown | Error>, isLocal = true) {
    const query: any = {};

    for (const method of [
      'innerJoin',
      'leftJoin',
      'select',
      'addSelect',
      'where',
      'orderBy',
    ]) {
      query[method] = jest.fn().mockReturnValue(query);
    }

    query.getRawMany = jest
      .fn()
      .mockResolvedValue([
        { markdown: 'A document with enough text.' },
      ] as never);
    const generateObject = jest.fn<() => Promise<any>>();

    for (const response of responses) {
      if (response instanceof Error) {
        generateObject.mockRejectedValueOnce(response);
      } else {
        generateObject.mockResolvedValueOnce({
          object: { questions: response },
        });
      }
    }

    const service = new TestsGeneratorWorkerService(
      { createQueryBuilder: () => query } as any,
      { generateObject } as any,
      { isLocal: () => isLocal } as any,
    );

    return { service, generateObject, query };
  }

  it.each([
    [
      QuestionType.OpenEnded,
      { text: 'What?', explanation: 'Answer.', options: [] },
    ],
    [
      QuestionType.MultipleChoice,
      {
        text: 'What?',
        explanation: 'Answer.',
        options: ['One', 'Two', 'Three', 'Four'],
        correctOptionIndex: 0,
      },
    ],
  ])('accepts AI questions without type for %s', async (type, item) => {
    const parsed = createGeneratedTestSchema(type, 1).parse({
      questions: [item],
    });
    const { service } = setup([parsed.questions]);
    const result = await service.generate(
      { jobId: 'job', questionCount: 1, questionType: type },
      { questions: [], attempts: 0, emptyBatches: 0 },
      async () => {},
    );

    expect(result[0].type).toBe(type);
    expect(result[0].sourceExcerpt).toBe('A document with enough text.');

    if (type === QuestionType.MultipleChoice) {
      expect(result[0].options.find((option) => option.isCorrect)?.text).toBe(
        'One',
      );
    }
  });

  it('uses larger batches for remote models', async () => {
    const questions = Array.from({ length: 6 }, (_, index) =>
      question(`Question ${index}?`),
    );
    const { service, generateObject } = setup([questions], false);
    const result = await service.generate(
      { jobId: 'job', questionCount: 6, questionType: QuestionType.OpenEnded },
      { questions: [], attempts: 0, emptyBatches: 0 },
      async () => {},
    );

    expect(result).toHaveLength(6);
    expect(generateObject).toHaveBeenCalledTimes(1);
  });

  it('loads the snapshotted section range and sends its excerpt to the model', async () => {
    const dbQuery = jest
      .fn<() => Promise<unknown>>()
      .mockResolvedValue([
        { excerpt: 'Мережева модель OSI складається із семи рівнів.' },
      ]);
    const generateObject = jest.fn<() => Promise<any>>().mockResolvedValue({
      object: {
        questions: [
          { text: 'Скільки рівнів має OSI?', explanation: 'Сім.', options: [] },
        ],
      },
    });
    const service = new TestsGeneratorWorkerService(
      { manager: { query: dbQuery } } as any,
      { generateObject } as any,
      { isLocal: () => true } as any,
    );
    const result = await service.generate(
      {
        jobId: 'job',
        questionCount: 1,
        questionType: QuestionType.OpenEnded,
        materialOptions: {
          focus: 'складні питання',
          sections: [{ documentId: 'doc', sectionIds: ['section'] }],
          resolvedDocuments: [
            {
              documentId: 'doc',
              version: 'version',
              ranges: [{ start: 8, end: 55 }],
            },
          ],
        },
      },
      { questions: [], attempts: 0, emptyBatches: 0 },
      async () => {},
    );

    expect(dbQuery).toHaveBeenCalledWith(
      expect.stringContaining('substring(markdown'),
      ['doc', 9, 47, 'version'],
    );
    expect(generateObject).toHaveBeenCalledWith(
      expect.objectContaining({
        prompt: expect.stringContaining('Мережева модель OSI'),
      }),
    );
    expect(result[0].sourceExcerpt).toContain('семи рівнів');
  });

  it('skips questions about document metadata and keeps subject questions', async () => {
    const { service, query } = setup(
      [
        [
          question('Хто є рецензентом навчального посібника?'),
          question('Скільки сторінок має навчальний посібник?'),
          question('Який закон розглядається на сторінці 30 посібника?'),
          question('Хто є автором навчального посібника?'),
          {
            ...question('Яка мета управління ризиками?'),
            explanation: 'Зменшення ризиків.',
          },
        ],
      ],
      false,
    );

    query.getRawMany.mockResolvedValue([
      { markdown: 'Текст про управління ризиками інформаційної безпеки.' },
    ] as never);

    const result = await service.generate(
      { jobId: 'job', questionCount: 1, questionType: QuestionType.OpenEnded },
      { questions: [], attempts: 0, emptyBatches: 0 },
      async () => {},
    );

    expect(result.map((item) => item.text)).toEqual([
      'Яка мета управління ризиками?',
    ]);
  });

  it('generates multiple questions per request and returns partial results on a later failure', async () => {
    const { service, generateObject } = setup([
      [question('First?'), question('Second?'), question('Third?')],
      new Error('timeout'),
    ]);
    const result = await service.generate(
      { jobId: 'job', questionCount: 5, questionType: QuestionType.OpenEnded },
      { questions: [], attempts: 0, emptyBatches: 0 },
      async () => {},
    );

    expect(result).toHaveLength(3);
    expect(generateObject).toHaveBeenCalledTimes(2);
  });

  it('stops after repeated empty batches', async () => {
    const { service, generateObject } = setup([[], [], []]);

    expect(
      await service.generate(
        {
          jobId: 'job',
          questionCount: 10,
          questionType: QuestionType.OpenEnded,
        },
        { questions: [], attempts: 0, emptyBatches: 0 },
        async () => {},
      ),
    ).toEqual([]);
    expect(generateObject).toHaveBeenCalledTimes(3);
  });

  it('propagates failures when no question has been generated', async () => {
    const { service } = setup([new Error('timeout')]);

    await expect(
      service.generate(
        {
          jobId: 'job',
          questionCount: 3,
          questionType: QuestionType.OpenEnded,
        },
        { questions: [], attempts: 0, emptyBatches: 0 },
        async () => {},
      ),
    ).rejects.toThrow('timeout');
  });
  it('resumes from a saved batch and persists new progress', async () => {
    const { service, generateObject } = setup([[question('Second?')]]);
    const save = jest.fn<() => Promise<void>>().mockResolvedValue();
    const saved = { ...question('First?'), type: QuestionType.OpenEnded };
    const result = await service.generate(
      { jobId: 'job', questionCount: 2, questionType: QuestionType.OpenEnded },
      { questions: [saved], attempts: 1, emptyBatches: 0 },
      save,
    );

    expect(result.map((item) => item.text)).toEqual(['First?', 'Second?']);
    expect(save).toHaveBeenCalledWith(
      expect.objectContaining({ questions: result, attempts: 2 }),
    );
    expect(generateObject).toHaveBeenCalledTimes(1);
  });
  it('waits when any document has not been parsed', async () => {
    const { service, generateObject, query } = setup([]);

    query.getRawMany.mockResolvedValue([
      { markdown: 'Ready' },
      { markdown: null },
    ] as never);
    await expect(
      service.generate(
        {
          jobId: 'job',
          questionCount: 1,
          questionType: QuestionType.OpenEnded,
        },
        { questions: [], attempts: 0, emptyBatches: 0 },
        async () => {},
      ),
    ).rejects.toBeInstanceOf(DocumentNotReadyError);
    expect(generateObject).not.toHaveBeenCalled();
  });
});
