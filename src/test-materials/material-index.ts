import { createHash } from 'node:crypto';

export interface IndexedSection {
  id: string;
  title: string;
  level: number;
  kind: 'section' | 'page';
  start: number;
  end: number;
  pageStart?: number;
  pageEnd?: number;
}

export interface MaterialIndex {
  version: string;
  sections: IndexedSection[];
  length: number;
}

export interface HeadingAnchor {
  title: string;
  level: number;
  offset: number;
  page?: number;
}

/** Offsets stored in the index count Unicode code points, as PostgreSQL substring does. */
export function buildMaterialIndex(
  documentId: string,
  text: string,
  anchors: HeadingAnchor[] = [],
): MaterialIndex {
  const version = createHash('sha256')
    .update(documentId)
    .update('\0')
    .update(text)
    .digest('hex');
  const pages = [...text.matchAll(/^<!-- Page (\d+) -->\n\n/gm)].map(
    (match) => ({
      page: Number(match[1]),
      offset: match.index!,
    }),
  );
  const markdown = [
    ...text.matchAll(/^ {0,3}(#{1,6})[ \t]+(.+?)\s*#*\s*$/gm),
  ].map((match) => ({
    title: match[2].trim(),
    level: match[1].length,
    offset: match.index!,
  }));
  const all = [...anchors, ...markdown]
    .filter(
      (anchor) =>
        anchor.title && anchor.offset >= 0 && anchor.offset < text.length,
    )
    .sort((a, b) => a.offset - b.offset || a.level - b.level)
    .filter(
      (anchor, index, sorted) =>
        index === 0 || anchor.offset !== sorted[index - 1].offset,
    );
  const pageAt = (offset: number) => {
    let page: number | undefined;

    for (const item of pages) {
      if (item.offset > offset) {
        break;
      }
      page = item.page;
    }

    return page;
  };
  const source = all.length
    ? all
    : pages.map((page) => ({
        title: `Page ${page.page}`,
        level: 1,
        offset: page.offset,
        page: page.page,
      }));
  const offsets = [
    ...new Set([0, text.length, ...source.map((item) => item.offset)]),
  ].sort((a, b) => a - b);
  const codePoints = new Map<number, number>();
  let previous = 0;
  let count = 0;

  for (const offset of offsets) {
    count += Array.from(text.slice(previous, offset)).length;
    codePoints.set(offset, count);
    previous = offset;
  }

  const sections = source.map((anchor, index) => {
    const next = source
      .slice(index + 1)
      .find((item) => item.level <= anchor.level);
    const end = next?.offset ?? text.length;

    return {
      id: `${version.slice(0, 24)}:${index}`,
      title: anchor.title,
      level: anchor.level,
      kind: all.length ? ('section' as const) : ('page' as const),
      start: codePoints.get(anchor.offset)!,
      end: codePoints.get(end)!,
      pageStart: pageAt(anchor.offset),
      pageEnd: pageAt(Math.max(anchor.offset, end - 1)),
    };
  });

  return { version, sections, length: codePoints.get(text.length)! };
}

export function mergeRanges(ranges: Array<{ start: number; end: number }>) {
  const merged: Array<{ start: number; end: number }> = [];

  for (const range of [...ranges].sort((a, b) => a.start - b.start)) {
    const previous = merged.at(-1);

    if (previous && range.start <= previous.end) {
      previous.end = Math.max(previous.end, range.end);
    } else {
      merged.push({ start: range.start, end: range.end });
    }
  }

  return merged;
}
