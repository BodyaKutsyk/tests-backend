import { createHash } from 'node:crypto';
import { splitContent } from '../generation-jobs/workers/generation-utils/content.js';

export interface MaterialSection {
  id: string;
  title: string;
  level: number;
}

export interface SectionSelection {
  documentId: string;
  sectionIds: string[];
}

export interface MaterialOptions {
  focus?: string;
  sections?: SectionSelection[];
  resolvedDocuments?: Array<{
    documentId: string;
    version: string;
    ranges: Array<{ start: number; end: number }>;
  }>;
}

type Section = MaterialSection & { start: number; end: number };

function sectionsOf(markdown: string): Section[] {
  const matches = [...markdown.matchAll(/^ {0,3}(#{1,6})\s+(.+?)\s*#*\s*$/gm)];
  const version = createHash('sha256')
    .update(markdown)
    .digest('hex')
    .slice(0, 12);

  return matches.map((match, index) => {
    const level = match[1].length;
    const next = matches
      .slice(index + 1)
      .find((item) => item[1].length <= level);

    return {
      id: `${version}:${index}`,
      title: match[2].trim(),
      level,
      start: match.index!,
      end: next?.index ?? markdown.length,
    };
  });
}

export function listSections(markdown: string): MaterialSection[] {
  return sectionsOf(markdown).map(({ id, title, level }) => ({
    id,
    title,
    level,
  }));
}

export function selectSections(markdown: string, ids: string[]): string {
  const sections = sectionsOf(markdown);
  const selected = ids.map((id) =>
    sections.find((section) => section.id === id),
  );

  if (selected.some((section) => !section)) {
    throw new Error('Selected section is invalid or the document has changed');
  }

  const ranges = selected
    .map((section) => section!)
    .sort((a, b) => a.start - b.start);
  const result: string[] = [];
  let end = 0;

  for (const range of ranges) {
    if (range.end <= end) {
      continue;
    }
    result.push(markdown.slice(Math.max(end, range.start), range.end));
    end = range.end;
  }

  return result.join('\n\n');
}

export function selectFocusedContent(
  content: string,
  focus: string,
  options: { allowUnmatched?: boolean } = {},
): string {
  return selectFocusedChunks(content, focus, options).join('\n\n');
}

export function selectFocusedChunks(
  content: string,
  focus: string,
  options: { allowUnmatched?: boolean } = {},
): string[] {
  const terms = focusTerms(focus);

  if (!terms.length && options.allowUnmatched) {
    return splitContent(content);
  }

  if (!terms.length) {
    throw new Error(
      'Focus must contain a searchable term of at least 2 characters',
    );
  }

  const chunks = splitContent(content);
  const ranked = chunks
    .map((chunk, index) => {
      const score = terms.filter((term) =>
        matchesFocusTerm(chunk, term),
      ).length;

      return { chunk, index, score };
    })
    .filter((item) => item.score > 0);

  if (!ranked.length && options.allowUnmatched) {
    return chunks;
  }

  if (!ranked.length) {
    throw new Error('No document excerpts match the requested focus');
  }

  return ranked
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, 30)
    .sort((a, b) => a.index - b.index)
    .map((item) => item.chunk);
}

export function focusTerms(focus: string): string[] {
  return [
    ...new Set(
      (focus.toLocaleLowerCase().match(/[\p{L}\p{N}]{2,}/gu) ?? []).filter(
        (term) =>
          !/^(складн\p{L}*|прост\p{L}*|важк\p{L}*|легк\p{L}*|питан\p{L}*|запитан\p{L}*|questions?|difficult|easy|hard)$/u.test(
            term,
          ),
      ),
    ),
  ];
}

export function matchesFocusTerm(text: string, term: string): boolean {
  const words = text.toLocaleLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

  return words.some((word) =>
    term.length === 2 ? word === term : word.includes(term),
  );
}
