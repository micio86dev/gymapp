import { describe, expect, it } from 'vitest';
import { t } from './i18n';

describe('t() placeholder substitution', () => {
  it('fills the placeholder', () => {
    expect(t('sync.pending', { count: 3 })).toContain('(3)');
  });

  it('keeps special replacement sequences in values literal', () => {
    expect(t('sync.pending', { count: '$&$1' })).toContain('($&$1)');
  });
});
