// Same-origin check for browser writes. Behind a proxy the request URL seen by the app can say http while the
// browser sends https, so the expected origin is built from the Host header and the forwarded protocol.
// Pure: the caller passes the headers and the protocol the app received.

export function expectedOrigin(host: string | null, forwardedProto: string | null, requestProtocol: string): string | null {
  if (!host) return null;
  const proto = (forwardedProto?.split(',')[0].trim() || requestProtocol.replace(/:$/, '')).toLowerCase();
  return `${proto}://${host}`;
}

// True when the Origin header names the site the request was made to.
export function isSameOrigin(origin: string, host: string | null, forwardedProto: string | null, requestProtocol: string): boolean {
  const expected = expectedOrigin(host, forwardedProto, requestProtocol);
  return expected !== null && origin === expected;
}
