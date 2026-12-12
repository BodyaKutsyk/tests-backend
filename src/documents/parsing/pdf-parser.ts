import { readFile } from 'node:fs/promises';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

export async function parsePdf(path: string): Promise<string> {
  const bytes = await readFile(path);
  const task = getDocument({
    data: new Uint8Array(bytes),
    useSystemFonts: true,
    verbosity: 0,
  });
  const pages: string[] = [];

  try {
    const pdf = await task.promise;

    for (let number = 1; number <= pdf.numPages; number++) {
      const page = await pdf.getPage(number);
      const content = await page.getTextContent();
      const text = content.items
        .map((item) =>
          'str' in item ? item.str + (item.hasEOL ? '\n' : ' ') : '',
        )
        .join('')
        .trim();

      pages.push(text);
      page.cleanup();
    }
  } finally {
    await task.destroy();
  }

  if (!pages.some((page) => page.trim())) {
    throw new Error('PDF contains no extractable text; OCR is disabled');
  }

  return pages
    .map((page, index) => `<!-- Page ${index + 1} -->\n\n${page}`)
    .join('\n\n');
}
