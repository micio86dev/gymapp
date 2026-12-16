// Shared bootstrap for every page: opens IndexedDB, starts the sync engine and renders the
// sync indicator. Each page document runs this once.

import { openAppDb, getMeta } from './idb';
import { SyncEngine, startAutoSync, type SyncStatus } from './sync';
import { t, translateDom } from './i18n';
import { syncDisplayFor, type SyncPrimaryLabel } from '../lib/sync-state';
import { mountRestBar } from './rest-bar';
import { getActiveWorkoutId } from './timers-store';

export interface AppContext {
  db: IDBDatabase;
  engine: SyncEngine;
}

let context: Promise<AppContext> | null = null;

export function getApp(): Promise<AppContext> {
  if (!context) {
    context = (async () => {
      const db = await openAppDb();
      const engine = new SyncEngine(db);
      await engine.prime();
      return { db, engine };
    })();
  }
  return context;
}

const PRIMARY_KEYS = {
  synced: 'sync.synced',
  syncing: 'sync.syncing',
  offline: 'sync.offline',
  error: 'sync.error',
  signedOut: 'sync.signedOut',
} as const satisfies Record<Exclude<SyncPrimaryLabel, 'pending'>, string>;

// One label per state (lib/sync-state decides which): Synced, Syncing, Pending changes (n), Offline, Sync error, or Sign-in needed.
// The queue count is appended when it is not already the main label, so Offline with 3 queued reads "Offline · Pending changes (3)".
function renderStatus(el: HTMLElement, s: SyncStatus): void {
  const d = syncDisplayFor(s);
  const primary = d.primary === 'pending' ? t('sync.pending', { count: d.primaryCount ?? 0 }) : t(PRIMARY_KEYS[d.primary]);
  const queued = d.queuedCount !== null ? t('sync.pending', { count: d.queuedCount }) : '';
  const rejected = d.rejected > 0 ? t('sync.rejected', { count: d.rejected }) : '';
  el.dataset.state = s.state;
  el.dataset.label = d.primary;
  el.textContent = [primary, queued, rejected].filter((part) => part !== '').join(t('common.separator'));
}

// Boots the shell: sync indicator, automatic sync, service worker. Safe to call on every page.
export interface BootOptions {
  sync?: boolean;
}

export async function bootShell(options: BootOptions = {}): Promise<AppContext> {
  const app = await getApp();
  translateDom();
  // The rest timer is shown only while a workout is active, and only on signed-in pages (the login page has no sync).
  const restBar = document.getElementById('rest-bar');
  if (restBar && options.sync !== false && (await getActiveWorkoutId(app.db))) {
    restBar.hidden = false;
    void mountRestBar(app.db, restBar);
  }
  const indicator = document.getElementById('sync-status');
  if (indicator) {
    indicator.addEventListener('click', () => {
      if (app.engine.getStatus().state === 'signed-out') {
        window.location.href = `/login?next=${encodeURIComponent(location.pathname + location.search)}`;
      } else {
        void app.engine.sync();
      }
    });
    app.engine.subscribe((s) => renderStatus(indicator, s));
  }

  if (options.sync !== false) startAutoSync(app.engine);

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker
      .register('/sw.js')
      .then(() => navigator.serviceWorker.ready)
      .then((reg) => {
        // Signed-in pages ask the worker to cache the app pages now, while the session is valid.
        if (options.sync !== false) reg.active?.postMessage({ type: 'warm' });
      })
      .catch(() => {
        // Without a service worker the app still works online; offline shell caching is disabled.
      });
  }
  return app;
}

export { getMeta };
