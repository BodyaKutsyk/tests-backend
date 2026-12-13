import { buildMaterialIndex, mergeRanges } from './material-index.js';

describe('material index', () => {
  it('keeps nested sections and PostgreSQL-compatible Unicode offsets', () => {
    const text =
      '😀 intro\n# Parent\nalpha\n## Child\nchild text\n## Next\nnext text';
    const index = buildMaterialIndex('document', text);
    const [parent, child, next] = index.sections;

    expect(Array.from(text).slice(child.start, child.end).join('')).toBe(
      '## Child\nchild text\n',
    );
    expect(parent.end).toBe(index.length);
    expect(child.end).toBe(next.start);
    expect(mergeRanges([child, parent])).toEqual([
      { start: parent.start, end: parent.end },
    ]);
    expect(buildMaterialIndex('document', text)).toEqual(index);
    expect(buildMaterialIndex('other', text).version).not.toBe(index.version);
  });

  it('uses page ranges when no headings are available', () => {
    const index = buildMaterialIndex(
      'document',
      '<!-- Page 1 -->\n\nFirst\n\n<!-- Page 2 -->\n\nSecond',
    );

    expect(
      index.sections.map(({ kind, pageStart }) => [kind, pageStart]),
    ).toEqual([
      ['page', 1],
      ['page', 2],
    ]);
  });

  it('stops a subsection at the next heading on the same page', () => {
    const text =
      '<!-- Page 1 -->\n\nHeading A\nFirst content\nHeading B\nSecond content';
    const index = buildMaterialIndex('document', text, [
      {
        title: 'Heading A',
        level: 1,
        offset: text.indexOf('Heading A'),
        page: 1,
      },
      {
        title: 'Heading B',
        level: 1,
        offset: text.indexOf('Heading B'),
        page: 1,
      },
    ]);
    const first = index.sections[0];
    const excerpt = Array.from(text).slice(first.start, first.end).join('');

    expect(excerpt).toContain('First content');
    expect(excerpt).not.toContain('Second content');
  });
});
