import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { alertRestFinished } from './alerts';

// Stubs the browser globals the alert touches, and restores them after each test.
const originals: Record<string, PropertyDescriptor | undefined> = {};
function stub(name: string, value: unknown): void {
  originals[name] ??= Object.getOwnPropertyDescriptor(globalThis, name);
  Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
}

let vibrate: ReturnType<typeof vi.fn>;
let showNotification: ReturnType<typeof vi.fn>;

function setup(permission: 'granted' | 'denied', opts: { notificationFails?: boolean; noWorker?: boolean } = {}): void {
  vibrate = vi.fn(() => true);
  showNotification = vi.fn(async () => {
    if (opts.notificationFails) throw new Error('boom');
  });
  stub('navigator', {
    vibrate,
    serviceWorker: opts.noWorker ? undefined : { ready: Promise.resolve({ showNotification }) },
  });
  stub('Notification', class {
    static permission = permission;
  });
}

beforeEach(() => {
  vi.useRealTimers();
});

afterEach(() => {
  for (const [name, descriptor] of Object.entries(originals)) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else delete (globalThis as Record<string, unknown>)[name];
    delete originals[name];
  }
});

const ON = { sound: false, vibrate: true };
const OFF = { sound: false, vibrate: false };

describe('alertRestFinished', () => {
  it('with permission, the notification carries the vibration and the device does not vibrate', async () => {
    setup('granted');
    await alertRestFinished(ON);
    expect(showNotification).toHaveBeenCalledTimes(1);
    expect(showNotification.mock.calls[0][1].vibrate).toEqual([400, 200, 400, 200, 400]);
    expect(vibrate).not.toHaveBeenCalled();
  });

  it.each([false, true])('with the page on screen, the device vibrates once (notification fails: %s)', async (notificationFails) => {
    setup('granted', { notificationFails });
    stub('document', { visibilityState: 'visible' });
    await alertRestFinished(ON);
    expect(showNotification).toHaveBeenCalledTimes(1);
    expect(showNotification.mock.calls[0][1].vibrate).toEqual([]);
    expect(vibrate).toHaveBeenCalledTimes(1);
  });

  it('without permission, the device vibrates and no notification is shown', async () => {
    setup('denied');
    await alertRestFinished(ON);
    expect(showNotification).not.toHaveBeenCalled();
    expect(vibrate).toHaveBeenCalledTimes(1);
  });

  it('when the notification fails, the device vibrates instead', async () => {
    setup('granted', { notificationFails: true });
    await alertRestFinished(ON);
    expect(vibrate).toHaveBeenCalledTimes(1);
  });

  it('when there is no service worker, the device vibrates instead', async () => {
    setup('granted', { noWorker: true });
    await alertRestFinished(ON);
    expect(vibrate).toHaveBeenCalledTimes(1);
  });

  it('with vibration turned off, nothing vibrates, in either path', async () => {
    setup('granted');
    await alertRestFinished(OFF);
    expect(vibrate).not.toHaveBeenCalled();
    expect(showNotification.mock.calls[0][1].vibrate).toEqual([]);

    setup('denied');
    await alertRestFinished(OFF);
    expect(vibrate).not.toHaveBeenCalled();
  });
});
