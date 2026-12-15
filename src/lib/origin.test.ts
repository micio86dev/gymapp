import { describe, expect, it } from 'vitest';
import { expectedOrigin, isSameOrigin } from './origin';

const SITE = 'gymapp-production-a06a9ae0.up.railway.app';

describe('isSameOrigin behind a TLS-terminating proxy', () => {
  it('accepts the browser origin when the forwarded protocol is https, although the app saw http', () => {
    expect(isSameOrigin(`https://${SITE}`, SITE, 'https', 'http:')).toBe(true);
  });
  it('refuses a different site', () => {
    expect(isSameOrigin('https://evil.example', SITE, 'https', 'http:')).toBe(false);
  });
  it('refuses a scheme mismatch', () => {
    expect(isSameOrigin(`http://${SITE}`, SITE, 'https', 'http:')).toBe(false);
  });
  it('refuses the opaque origin "null"', () => {
    expect(isSameOrigin('null', SITE, 'https', 'http:')).toBe(false);
  });
  it('without a proxy, the request protocol decides', () => {
    expect(isSameOrigin('http://localhost:4321', 'localhost:4321', null, 'http:')).toBe(true);
  });
  it('the forwarded protocol may be a list; the first value is used', () => {
    expect(expectedOrigin(SITE, 'https, http', 'http:')).toBe(`https://${SITE}`);
  });
  it('without a Host header there is no expected origin', () => {
    expect(expectedOrigin(null, 'https', 'https:')).toBeNull();
  });
});
