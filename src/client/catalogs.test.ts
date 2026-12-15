import { describe, expect, it } from 'vitest';
import { catalogs, LOCALES } from './i18n';

const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');

describe('locale catalogs', () => {
  it('every locale has exactly the keys of English', () => {
    const english = Object.keys(catalogs.en).sort();
    for (const locale of LOCALES) expect(Object.keys(catalogs[locale]).sort()).toEqual(english);
  });

  it('every translation keeps the same {placeholders} as English', () => {
    for (const key of Object.keys(catalogs.en) as Array<keyof typeof catalogs.en>) {
      const expected = placeholders(catalogs.en[key]);
      for (const locale of LOCALES) {
        expect(placeholders(catalogs[locale][key]), `${locale}:${key}`).toBe(expected);
      }
    }
  });

  it('no translation is empty', () => {
    for (const locale of LOCALES) {
      for (const [key, value] of Object.entries(catalogs[locale])) expect(value.trim(), `${locale}:${key}`).not.toBe('');
    }
  });

  it('Spanish is one of the shipped locales', () => {
    expect(LOCALES).toContain('es');
  });
});
