import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PDFDocument } from 'pdf-lib';
import { jest } from '@jest/globals';
import type { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.schema.js';
import { DoclingService } from './docling.service.js';

describe('Docling asynchronous conversion', () => {
  it.each([
    [100, 'accurate'],
    [101, 'fast'],
  ])('uses the correct table mode for %i pages', async (pageCount, mode) => {
    const directory = await mkdtemp(join(tmpdir(), 'docling-pages-'));

    try {
      const pdf = await PDFDocument.create();

      for (let i = 0; i < pageCount; i++) {
        pdf.addPage();
      }

      const path = join(directory, 'file.pdf');

      await writeFile(path, await pdf.save());
      const config = {
        get: (key: string) => (key === 'DOCLING_PORT' ? 5001 : 'localhost'),
      } as unknown as ConfigService<Env, true>;
      const service = new DoclingService(config);
      const client = (
        service as unknown as {
          client: {
            submitSource: (
              path: string,
              options: unknown,
            ) => Promise<{ taskId: string }>;
          };
        }
      ).client;
      const submit = jest
        .spyOn(client, 'submitSource')
        .mockResolvedValue({ taskId: 'task' });

      expect(await service.submit(path, false)).toBe('task');
      expect(submit).toHaveBeenCalledWith(
        path,
        expect.objectContaining({
          options: expect.objectContaining({ table_mode: mode, do_ocr: false }),
        }),
      );
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
});
