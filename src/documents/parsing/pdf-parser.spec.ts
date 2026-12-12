import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { parsePdf } from './pdf-parser.js';

describe('PDF parsing', () => {
  it('extracts text and skips image-only pages', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'pdf-parser-'));

    try {
      const pdf = await PDFDocument.create();
      const font = await pdf.embedFont(StandardFonts.Helvetica);

      pdf.addPage().drawText('Digital text '.repeat(15), { font, size: 8 });
      pdf.addPage();
      const image = await pdf.embedPng(
        Buffer.from(
          'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=',
          'base64',
        ),
      );

      pdf.addPage().drawImage(image, { width: 100, height: 100 });
      const path = join(directory, 'mixed.pdf');

      await writeFile(path, await pdf.save());
      const result = await parsePdf(path);

      expect(result).toContain('Digital text');
      expect(result).toContain('<!-- Page 2 -->');
      expect(result).toContain('<!-- Page 3 -->');
      expect(result).not.toContain('Scanned text');
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  it('reports when a PDF has no extractable text', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'pdf-parser-'));

    try {
      const pdf = await PDFDocument.create();

      pdf.addPage();
      const path = join(directory, 'empty.pdf');

      await writeFile(path, await pdf.save());

      await expect(parsePdf(path)).rejects.toThrow('OCR is disabled');
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
});
