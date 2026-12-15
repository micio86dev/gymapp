// Shared bootstrap for every page: opens IndexedDB, starts the sync engine and renders the
// sync indicator. Each page document runs this once.

import { openAppDb, getMeta } from './idb';
import { SyncEngine, startAutoSync, type SyncStatus } from './sync';
import { t, translateDom } from './i18n';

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
      return { db, engine };
    })();
  }
  return context;
}

function renderStatus(el: HTMLElement, s: SyncStatus): void {
  const label = (() => {
    switch (s.state) {
      case 'idle':
        return t('sync.ready');
      case 'offline':
        return t('sync.offline');
      case 'pending':
        return t('sync.pending', { count: s.pending });
      case 'syncing':
        return t('sync.syncing');
      case 'synced':
        return t('sync.synced');
      case 'error':
        return t('sync.error');
      case 'signed-out':
        return t('sync.signedOut');
    }
  })();
  el.dataset.state = s.state;
  const rejected = s.rejected > 0 ? `${t('common.separator')}${t('sync.rejected', { count: s.rejected })}` : '';
  el.textContent = label + rejected;
}

// Boots the shell: sync indicator, automatic sync, service worker. Safe to call on every page.
export interface BootOptions {
  sync?: boolean;
}

export async function bootShell(options: BootOptions = {}): Promise<AppContext> {
  const app = await getApp();
  translateDom();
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
