import { readFile } from 'node:fs/promises';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import type { HeadingAnchor } from '../../test-materials/material-index.js';

type OutlineItem = {
  title: string;
  dest: string | unknown[] | null;
  items: OutlineItem[];
};
type Bookmark = { title: string; level: number; page: number; y?: number };

export async function parsePdfWithAnchors(
  path: string,
): Promise<{ markdown: string; anchors: HeadingAnchor[] }> {
  const bytes = await readFile(path);
  const task = getDocument({
    data: new Uint8Array(bytes),
    useSystemFonts: true,
    verbosity: 0,
  });
  const pages: string[] = [];
  const anchors: HeadingAnchor[] = [];
  let offset = 0;

  try {
    const pdf = await task.promise;
    const bookmarks = new Map<number, Bookmark[]>();
    const visit = async (
      items: OutlineItem[],
      level: number,
    ): Promise<void> => {
      for (const item of items) {
        const dest =
          typeof item.dest === 'string'
            ? await pdf.getDestination(item.dest)
            : item.dest;

        if (Array.isArray(dest) && dest[0] != null) {
          try {
            const page =
              typeof dest[0] === 'number'
                ? dest[0] + 1
                : (await pdf.getPageIndex(dest[0])) + 1;
            const bookmark = {
              title: item.title,
              level,
              page,
              y: typeof dest[3] === 'number' ? dest[3] : undefined,
            };

            bookmarks.set(page, [...(bookmarks.get(page) ?? []), bookmark]);
          } catch {
            // Invalid destinations are not reliable section boundaries.
          }
        }

        await visit(item.items ?? [], level + 1);
      }
    };

    await visit(((await pdf.getOutline()) ?? []) as OutlineItem[], 1);

    for (let number = 1; number <= pdf.numPages; number++) {
      const page = await pdf.getPage(number);
      const content = await page.getTextContent();
      const raw = content.items
        .map((item) =>
          'str' in item ? item.str + (item.hasEOL ? '\n' : ' ') : '',
        )
        .join('');
      const text = raw.trim();
      const prefix = `<!-- Page ${number} -->\n\n`;
      const pageStart = offset + prefix.length;
      const trimStart = raw.length - raw.trimStart().length;
      const lines: Array<{
        text: string;
        offset: number;
        x: number;
        y: number;
      }> = [];
      let cursor = 0;
      let lineStart = 0;
      let lineX = 0;
      let lineY = 0;
      let hasText = false;

      for (const item of content.items) {
        if (!('str' in item)) {
          continue;
        }

        if (!hasText && item.str.trim()) {
          lineX = item.transform[4];
          lineY = item.transform[5];
          hasText = true;
        }

        cursor += item.str.length + 1;

        if (item.hasEOL) {
          const line = raw.slice(lineStart, cursor).trim();

          if (line) {
            lines.push({
              text: line,
              offset: Math.max(0, lineStart - trimStart),
              x: lineX,
              y: lineY,
            });
          }

          lineStart = cursor;
          hasText = false;
        }
      }

      if (hasText) {
        lines.push({
          text: raw.slice(lineStart).trim(),
          offset: Math.max(0, lineStart - trimStart),
          x: lineX,
          y: lineY,
        });
      }

      const normal = (value: string) =>
        value.toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

      for (const bookmark of bookmarks.get(number) ?? []) {
        if (
          bookmark.title.length < 4 ||
          bookmark.title.length > 150 ||
          number === 1
        ) {
          continue;
        }

        const title = normal(bookmark.title);
        const matches = lines.filter((line, index) =>
          [1, 2, 3].some(
            (count) =>
              normal(
                lines
                  .slice(index, index + count)
                  .map((part) => part.text)
                  .join(' '),
              ) === title,
          ),
        );

        if (!matches.length) {
          continue;
        }
        const ranked = matches.sort(
          (a, b) =>
            Math.abs(a.y - (bookmark.y ?? a.y)) -
            Math.abs(b.y - (bookmark.y ?? b.y)),
        );

        if (matches.length > 1 && bookmark.y == null) {
          continue;
        }

        if (
          matches.length > 1 &&
          bookmark.y != null &&
          Math.abs(ranked[0].y - bookmark.y) ===
            Math.abs(ranked[1].y - bookmark.y)
        ) {
          continue;
        }

        anchors.push({
          title: bookmark.title,
          level: bookmark.level,
          offset: pageStart + ranked[0].offset,
          page: number,
        });
      }

      // Centered numbered subsection headings are distinct from left-aligned chapter contents.
      for (const line of lines) {
        const chapter = line.text.match(
          /^Розділ\s+(\d+)\s*[.:]\s*(.{5,120})$/iu,
        );

        if (chapter) {
          anchors.push({
            title: `Розділ ${chapter[1]}. ${chapter[2]}`,
            level: 1,
            offset: pageStart + line.offset,
            page: number,
          });
        }

        const match = line.text.match(
          /^(\d{1,2})\s*\.\s*(\d{1,2})\s*\.?\s+(.{5,100}?)\s*$/u,
        );

        if (match && line.x >= 140 && !/[.!?]$/.test(match[3])) {
          anchors.push({
            title: `${match[1]}.${match[2]}. ${match[3]}`,
            level: 2,
            offset: pageStart + line.offset,
            page: number,
          });
        }
      }

      pages.push(prefix + text);
      offset += prefix.length + text.length + 2;
      page.cleanup();
    }
  } finally {
    await task.destroy();
  }

  if (!pages.some((page) => page.replace(/^<!-- Page \d+ -->\s*/, '').trim())) {
    throw new Error('PDF contains no extractable text; OCR is disabled');
  }

  return { markdown: pages.join('\n\n'), anchors };
}

export async function parsePdf(path: string): Promise<string> {
  return (await parsePdfWithAnchors(path)).markdown;
}
