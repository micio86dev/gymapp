"""End-to-end offline flow for the gymapp PWA (real browser, real server).

Install the PWA, open it offline, start a routine, log a set, refresh mid-set,
reconnect, and check the server received the set exactly once.

Setup (not part of the app's dependencies):
  pip install playwright
  npx playwright install chromium   # or point E2E_CHROME at an installed Chromium

Run against a server you started with a test database and a test password hash:
  E2E_PASSWORD=<test password> E2E_BASE_URL=http://localhost:4321 python e2e/offline_flow.py

Writes screenshots to E2E_OUT (default ./e2e-out, which is git-ignored).
"""
import os
import re
import sys
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

BASE = os.environ.get('E2E_BASE_URL', 'http://localhost:4321')
PASSWORD = os.environ.get('E2E_PASSWORD')
CHROME = os.environ.get('E2E_CHROME') or None
OUT = Path(os.environ.get('E2E_OUT', 'e2e-out'))
START = re.compile(r'Start|Inizia|Empezar')

if not PASSWORD:
    sys.exit('Set E2E_PASSWORD to the password of the test server.')

OUT.mkdir(parents=True, exist_ok=True)
results = []


def check(name, ok, detail=''):
    results.append((name, bool(ok)))
    print(('PASS ' if ok else 'FAIL ') + name + (f' :: {detail}' if detail else ''))


def synced(page):
    page.wait_for_function("document.getElementById('sync-status')?.dataset.state === 'synced'", timeout=30000)


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=CHROME) if CHROME else p.chromium.launch()
    ctx = browser.new_context(base_url=BASE, viewport={'width': 360, 'height': 740}, service_workers='allow')
    page = ctx.new_page()

    page.goto('/login')
    page.fill('#password', PASSWORD)
    page.click('button[type=submit]')
    page.wait_for_url(lambda u: '/login' not in u, timeout=15000)
    check('sign in', True)

    page.goto('/')
    # The seed creates five routines: Day 1, Day 2, Day 3, Casa 1 and Casa 2.
    expect(page.get_by_role('button', name=START)).to_have_count(5, timeout=30000)
    synced(page)
    check('home lists the routines after the first sync', True)
    page.screenshot(path=str(OUT / 'routines-home-360.png'), full_page=True)
    overflow = page.evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth')
    check('no horizontal overflow at 360 px (home)', overflow <= 0, f'{overflow}px')

    # The worker takes control and caches the illustrations, the pages and their bundles.
    page.reload()
    page.wait_for_function('navigator.serviceWorker.controller !== null', timeout=20000)
    page.wait_for_timeout(3000)
    check('illustrations cached', page.evaluate("caches.match('/exercises/pull-ups.svg').then(r => !!r)"))
    check('history cached as a page, not a sign-in redirect',
          page.evaluate("caches.match('/history', {ignoreSearch: true}).then(r => !!r && !r.redirected)"))

    ctx.set_offline(True)
    page.reload()
    expect(page.get_by_role('button', name=START).first).to_be_visible(timeout=15000)
    check('home opens offline', True)

    page.get_by_role('button', name=START).first.click()
    page.wait_for_url(re.compile(r'/workout\?id='), timeout=15000)
    workout_id = re.search(r'id=([0-9a-f-]+)', page.url).group(1)
    expect(page.locator('.exercise').first).to_be_visible(timeout=15000)
    check('routine starts offline and shows its exercises', True)
    page.screenshot(path=str(OUT / 'workout-screen-360.png'), full_page=True)

    first_row = page.locator('.set-row').first
    first_row.locator('input').nth(1).fill('7')
    first_row.locator('button.check').click()
    page.wait_for_timeout(400)
    page.reload()
    expect(page.locator('.set-row').first.locator('input').nth(1)).to_have_value('7', timeout=15000)
    check('reps survive a refresh while offline', True)
    check('ticked set survives a refresh while offline',
          page.locator('.set-row').first.locator('button.check').get_attribute('aria-pressed') == 'true')

    ctx.set_offline(False)
    synced(page)
    api = ctx.request.get(f'{BASE}/api/workouts/{workout_id}')
    check('server has the workout after reconnect', api.ok, f'status={api.status}')
    body = (api.json() or {}).get('workout', {}) if api.ok else {}
    sets = [s for ex in body.get('exercises', []) for s in ex.get('sets', [])]
    check('server has the logged set exactly once', sum(1 for s in sets if s.get('reps') == 7) == 1,
          f'{len(sets)} sets on the workout')

    overflow = page.evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth')
    check('no horizontal overflow at 360 px (workout)', overflow <= 0, f'{overflow}px')
    browser.close()

failed = [name for name, ok in results if not ok]
print(f'\n{len(results) - len(failed)}/{len(results)} checks passed')
sys.exit(1 if failed else 0)
