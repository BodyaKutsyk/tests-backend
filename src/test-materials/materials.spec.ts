import {
  listSections,
  selectFocusedContent,
  selectSections,
} from './materials.js';

describe('test materials', () => {
  const markdown =
    '# Networks\nRouting basics.\n## OSPF\nOSPF uses areas.\n# Security\nAccess control.';

  it('lists headings and includes subsections when selecting a parent', () => {
    const sections = listSections(markdown);

    expect(sections.map(({ title, level }) => ({ title, level }))).toEqual([
      { title: 'Networks', level: 1 },
      { title: 'OSPF', level: 2 },
      { title: 'Security', level: 1 },
    ]);
    expect(selectSections(markdown, [sections[0].id, sections[1].id])).toBe(
      '# Networks\nRouting basics.\n## OSPF\nOSPF uses areas.\n',
    );
  });

  it('rejects sections from a different version', () => {
    const section = listSections(markdown)[0];

    expect(() => selectSections(`${markdown} Changed`, [section.id])).toThrow(
      'document has changed',
    );
  });

  it('selects matching content and reports a missing topic', () => {
    expect(selectFocusedContent('OSPF uses areas.', 'OSPF')).toContain('OSPF');
    expect(() => selectFocusedContent('OSPF uses areas.', 'VLAN')).toThrow(
      'No document excerpts match',
    );
  });

  it('accepts short technical terms and question instructions for selected material', () => {
    expect(selectFocusedContent('IP provides addressing.', 'IP')).toContain(
      'IP',
    );
    expect(
      selectFocusedContent('Модель OSI має сім рівнів.', 'складні питання', {
        allowUnmatched: true,
      }),
    ).toContain('сім рівнів');
  });
});
