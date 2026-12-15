import { describe, expect, it } from 'vitest';
import { resolveLocale } from './locale';

const SUPPORTED = ['en', 'it', 'es'] as const;

describe('resolveLocale', () => {
  it('a stored supported choice wins over the browser language', () => {
    expect(resolveLocale('es', 'it-IT', SUPPORTED, 'en')).toBe('es');
  });
  it('a stored value that is not supported is ignored', () => {
    expect(resolveLocale('fr', 'es-MX', SUPPORTED, 'en')).toBe('es');
  });
  it('the browser primary subtag picks the locale, whatever its region', () => {
    expect(resolveLocale(null, 'es-MX', SUPPORTED, 'en')).toBe('es');
    expect(resolveLocale(null, 'it-IT', SUPPORTED, 'en')).toBe('it');
    expect(resolveLocale(null, 'ES', SUPPORTED, 'en')).toBe('es');
  });
  it('an unsupported browser language falls back to the default', () => {
    expect(resolveLocale(null, 'fr-FR', SUPPORTED, 'en')).toBe('en');
    expect(resolveLocale(null, '', SUPPORTED, 'en')).toBe('en');
  });
  it('a stored value is matched exactly, not by prefix', () => {
    expect(resolveLocale('es-MX', 'en-US', SUPPORTED, 'en')).toBe('en');
  });
});
