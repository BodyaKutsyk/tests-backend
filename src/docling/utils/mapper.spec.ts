import type { InBodyConversionResponse } from '@docling/docling-client';
import { toMarkdown } from './mapper.js';

describe('toMarkdown', () => {
  it('returns content from a successful conversion', () => {
    const result = {
      status: 'success',
      document: { md_content: 'content' },
      errors: [],
    } as unknown as InBodyConversionResponse;

    expect(toMarkdown(result)).toBe('content');
  });

  it('rejects partial results instead of silently losing pages', () => {
    const result = {
      status: 'partial_success',
      document: { md_content: 'incomplete' },
      errors: [{ error_message: 'page failed' }],
    } as unknown as InBodyConversionResponse;

    expect(() => toMarkdown(result)).toThrow('page failed');
  });
});
