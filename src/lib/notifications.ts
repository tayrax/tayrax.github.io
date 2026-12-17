// Copyright (c) Jeremías Casteglione <jrmsdev@gmail.com>
// See LICENSE file.

export type NotificationPermissionState = 'default' | 'granted' | 'denied' | 'unsupported';

export const NOTIFICATION_ICON = '/tayrax-logo.svg';

export const currentPermission = (): NotificationPermissionState => {
  if (typeof Notification === 'undefined') return 'unsupported';
  return Notification.permission;
};

export const requestPermission = async (): Promise<NotificationPermissionState> => {
  if (typeof Notification === 'undefined') return 'unsupported';
  if (Notification.permission !== 'default') return Notification.permission;
  const result = await Notification.requestPermission();
  return result;
};

const getServiceWorkerRegistration = async (): Promise<ServiceWorkerRegistration | undefined> => {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return undefined;
  try {
    return await navigator.serviceWorker.getRegistration();
  } catch {
    return undefined;
  }
};

// Shows a notification if permission is granted. Never prompts.
//
// `tag` identifies what the notification is about: a new notification replaces
// an earlier one with the same tag, while different tags stack. Use one tag per
// source (e.g. per alert rule), so simultaneous alerts don't hide each other.
//
// Prefers ServiceWorkerRegistration.showNotification(): some browsers (Chrome
// on Android) reject `new Notification()` and only allow this path. Falls back
// to the constructor when no service worker is registered (e.g. dev mode).
export const notify = async (title: string, body: string, tag: string): Promise<void> => {
  if (typeof Notification === 'undefined') return;
  if (Notification.permission !== 'granted') return;
  const options: NotificationOptions = { body, icon: NOTIFICATION_ICON, tag };

  const registration = await getServiceWorkerRegistration();
  if (registration) {
    try {
      await registration.showNotification(title, options);
      return;
    } catch {
      // Fall back to the page-level constructor below.
    }
  }
  try {
    new Notification(title, options);
  } catch {
    // No way to show a notification in this browser context.
  }
};
