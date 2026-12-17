// Copyright (c) Jeremías Casteglione <jrmsdev@gmail.com>
// See LICENSE file.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { currentPermission, requestPermission, notify } from './notifications';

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
describe('notify', () => {
  it('shows a notification with the title, body and app icon when permission is granted', () => {
    FakeNotification.permission = 'granted';
    notify('BTC above 100k', 'bitcoin is now 100,250');
    expect(FakeNotification.instances).toHaveLength(1);
    const [n] = FakeNotification.instances;
    expect(n.title).toBe('BTC above 100k');
    expect(n.options).toMatchObject({ body: 'bitcoin is now 100,250', icon: '/tayrax-logo.svg' });
  });

  // Current behaviour: every notification shares one tag, so the browser
  // replaces the previous one. Two alerts firing together leave only the last
  // one visible.
  it('uses the same tag for every notification (later ones replace earlier ones)', () => {
    FakeNotification.permission = 'granted';
    notify('a', '1');
    notify('b', '2');
    expect(FakeNotification.instances.map((n) => n.options.tag)).toEqual(['tayrax', 'tayrax']);
  });

  it.each(['default', 'denied'] as const)('does nothing when permission is %s', (p) => {
    FakeNotification.permission = p;
    notify('t', 'b');
    expect(FakeNotification.instances).toHaveLength(0);
  });

  it('never prompts for permission by itself', () => {
    notify('t', 'b');
    expect(FakeNotification.requestPermission).not.toHaveBeenCalled();
  });

  it('does nothing when the browser has no Notification API', () => {
    unsupported();
    expect(() => notify('t', 'b')).not.toThrow();
  });

  // Current behaviour: Chrome on Android throws "Illegal constructor" and only
  // supports ServiceWorkerRegistration.showNotification(). The error is
  // swallowed, so no notification is shown there and nothing is reported.
  it('swallows the constructor error browsers throw when only service-worker notifications are allowed', () => {
    FakeNotification.permission = 'granted';
    FakeNotification.throwOnConstruct = new TypeError(
      "Failed to construct 'Notification': Illegal constructor. Use ServiceWorkerRegistration.showNotification() instead.",
    );
    expect(() => notify('t', 'b')).not.toThrow();
    expect(FakeNotification.instances).toHaveLength(0);
  });
});
