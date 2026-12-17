// Copyright (c) Jeremías Casteglione <jrmsdev@gmail.com>
// See LICENSE file.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { currentPermission, requestPermission, notify, NOTIFICATION_ICON } from './notifications';

// jsdom has no Notification API. This fake records every constructed
// notification and lets each test set the permission and the prompt result.
class FakeNotification {
  static permission: NotificationPermission = 'default';
  static promptResult: NotificationPermission = 'granted';
  static requestPermission = vi.fn(async (): Promise<NotificationPermission> => {
    FakeNotification.permission = FakeNotification.promptResult;
    return FakeNotification.promptResult;
  });
  static instances: FakeNotification[] = [];
  static throwOnConstruct: Error | null = null;

  constructor(public title: string, public options: NotificationOptions = {}) {
    if (FakeNotification.throwOnConstruct) throw FakeNotification.throwOnConstruct;
    FakeNotification.instances.push(this);
  }
}

beforeEach(() => {
  FakeNotification.permission = 'default';
  FakeNotification.promptResult = 'granted';
  FakeNotification.requestPermission.mockClear();
  FakeNotification.instances = [];
  FakeNotification.throwOnConstruct = null;
  vi.stubGlobal('Notification', FakeNotification);
});
afterEach(() => vi.unstubAllGlobals());

const unsupported = (): void => {
  vi.stubGlobal('Notification', undefined);
};

// ---------------------------------------------------------------------------
// currentPermission
// ---------------------------------------------------------------------------
describe('currentPermission', () => {
  it.each(['default', 'granted', 'denied'] as const)('reports %s', (p) => {
    FakeNotification.permission = p;
    expect(currentPermission()).toBe(p);
  });

  it('reports unsupported when the browser has no Notification API', () => {
    unsupported();
    expect(currentPermission()).toBe('unsupported');
  });
});

// ---------------------------------------------------------------------------
// requestPermission
// ---------------------------------------------------------------------------
describe('requestPermission', () => {
  it('prompts when permission has not been decided and returns the answer', async () => {
    FakeNotification.promptResult = 'granted';
    expect(await requestPermission()).toBe('granted');
    expect(FakeNotification.requestPermission).toHaveBeenCalledOnce();
  });

  it('returns denied when the user refuses the prompt', async () => {
    FakeNotification.promptResult = 'denied';
    expect(await requestPermission()).toBe('denied');
  });

  it.each(['granted', 'denied'] as const)('does not prompt again when permission is already %s', async (p) => {
    FakeNotification.permission = p;
    expect(await requestPermission()).toBe(p);
    expect(FakeNotification.requestPermission).not.toHaveBeenCalled();
  });

  it('returns unsupported without prompting when the browser has no Notification API', async () => {
    unsupported();
    expect(await requestPermission()).toBe('unsupported');
    expect(FakeNotification.requestPermission).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// notify
// ---------------------------------------------------------------------------

// Installs a navigator whose service worker registration (if any) records
// showNotification calls.
type ShowCall = { title: string; options: NotificationOptions };
const withServiceWorker = (opts: { registered?: boolean; showFails?: boolean; lookupFails?: boolean } = {}) => {
  const shown: ShowCall[] = [];
  const registration = {
    showNotification: vi.fn(async (title: string, options: NotificationOptions = {}) => {
      if (opts.showFails) throw new TypeError('showNotification failed');
      shown.push({ title, options });
    }),
  };
  const getRegistration = vi.fn(async () => {
    if (opts.lookupFails) throw new DOMException('insecure', 'SecurityError');
    return opts.registered === false ? undefined : registration;
  });
  vi.stubGlobal('navigator', { serviceWorker: { getRegistration } });
  return { shown, registration, getRegistration };
};
const withoutServiceWorkerApi = (): void => {
  vi.stubGlobal('navigator', {});
};

const ANDROID_ERROR = new TypeError(
  "Failed to construct 'Notification': Illegal constructor. Use ServiceWorkerRegistration.showNotification() instead.",
);

describe('notify — via the service worker', () => {
  beforeEach(() => {
    FakeNotification.permission = 'granted';
  });

  it('shows the notification through the service worker registration when there is one', async () => {
    const sw = withServiceWorker();
    await notify('BTC above 100k', 'bitcoin is now 100,250', 'alert:a1');
    expect(sw.shown).toEqual([
      { title: 'BTC above 100k', options: { body: 'bitcoin is now 100,250', icon: NOTIFICATION_ICON, tag: 'alert:a1' } },
    ]);
    expect(FakeNotification.instances).toHaveLength(0);
  });

  it('works where the Notification constructor is rejected (Chrome on Android)', async () => {
    FakeNotification.throwOnConstruct = ANDROID_ERROR;
    const sw = withServiceWorker();
    await notify('t', 'b', 'alert:a1');
    expect(sw.shown).toHaveLength(1);
  });

  it('falls back to the constructor when showNotification fails', async () => {
    withServiceWorker({ showFails: true });
    await notify('t', 'b', 'alert:a1');
    expect(FakeNotification.instances).toHaveLength(1);
  });
});

describe('notify — without a service worker', () => {
  beforeEach(() => {
    FakeNotification.permission = 'granted';
  });

  it.each([
    ['no service worker is registered (dev mode)', () => void withServiceWorker({ registered: false })],
    ['the browser has no service worker API', withoutServiceWorkerApi],
    ['looking up the registration throws', () => void withServiceWorker({ lookupFails: true })],
  ])('uses the Notification constructor when %s', async (_label, install) => {
    install();
    await notify('BTC above 100k', 'bitcoin is now 100,250', 'alert:a1');
    expect(FakeNotification.instances).toHaveLength(1);
    const [n] = FakeNotification.instances;
    expect(n.title).toBe('BTC above 100k');
    expect(n.options).toEqual({ body: 'bitcoin is now 100,250', icon: NOTIFICATION_ICON, tag: 'alert:a1' });
  });

  it('does not throw when the constructor is rejected and there is no service worker', async () => {
    withServiceWorker({ registered: false });
    FakeNotification.throwOnConstruct = ANDROID_ERROR;
    await expect(notify('t', 'b', 'alert:a1')).resolves.toBeUndefined();
    expect(FakeNotification.instances).toHaveLength(0);
  });
});

describe('notify — tags', () => {
  beforeEach(() => {
    FakeNotification.permission = 'granted';
  });

  it('passes the caller\'s tag through, so different alerts get different tags', async () => {
    const sw = withServiceWorker();
    await notify('a', '1', 'alert:a1');
    await notify('b', '2', 'alert:a2');
    await notify('c', '3', 'alert:a1');
    expect(sw.shown.map((c) => c.options.tag)).toEqual(['alert:a1', 'alert:a2', 'alert:a1']);
  });
});

describe('notify — permission', () => {
  it.each(['default', 'denied'] as const)('does nothing when permission is %s', async (p) => {
    FakeNotification.permission = p;
    const sw = withServiceWorker();
    await notify('t', 'b', 'x');
    expect(sw.getRegistration).not.toHaveBeenCalled();
    expect(sw.shown).toHaveLength(0);
    expect(FakeNotification.instances).toHaveLength(0);
  });

  it('never prompts for permission by itself', async () => {
    withServiceWorker();
    await notify('t', 'b', 'x');
    expect(FakeNotification.requestPermission).not.toHaveBeenCalled();
  });

  it('does nothing when the browser has no Notification API', async () => {
    unsupported();
    const sw = withServiceWorker();
    await expect(notify('t', 'b', 'x')).resolves.toBeUndefined();
    expect(sw.getRegistration).not.toHaveBeenCalled();
  });
});
