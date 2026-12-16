"""Rest timer flow for the gymapp PWA (real browser, real server), against a test database only.

Simulates Day 1 (Pull-ups 180 s, band work 150 s, chest 120 s, each completed while the previous countdown runs),
refreshes mid-workout, deletes the test workout, then checks Casa 1 starts with no residual countdown (120 s).
Routine values come from the server's database, so use a test one (see e2e/offline_flow.py for the setup).

  E2E_PASSWORD=<test password> E2E_BASE_URL=http://localhost:4321 python e2e/rest_timer_flow.py
"""
import os, re, sys
from urllib.parse import urlparse
from playwright.sync_api import expect, sync_playwright

BASE = os.environ['E2E_BASE_URL']
PASSWORD = os.environ.get('E2E_PASSWORD') or sys.exit('Set E2E_PASSWORD to the password of the test server.')
START = re.compile(r'Start|Inizia|Empezar')
results = []

def check(name, ok, detail=''):
    results.append((name, bool(ok)))
    print(('PASS ' if ok else 'FAIL ') + name + (f' :: {detail}' if detail else ''))

def seconds(text):
    m, s = text.strip().split(':')
    return int(m) * 60 + int(s)

def card(page, name):
    return page.get_by_role('heading', name=name, exact=True).locator('xpath=ancestor::section[1]')

def complete_next_set(page, name, band=None):
    c = card(page, name)
    row = c.locator('.set-row', has=page.locator('button.check[aria-pressed="false"]')).first
    if band is not None:
        row.locator('input').nth(2).fill(band)
        page.wait_for_timeout(200)
    row.locator('button.check').click()
    page.wait_for_timeout(350)

def rest(page):
    return seconds(page.locator('.rest-bar-time').first.inner_text())

def start_routine(page, routine):
    page.goto('/')
    expect(page.get_by_role('button', name=START).first).to_be_visible(timeout=30000)
    page.wait_for_function("document.getElementById('sync-status')?.dataset.state === 'synced'", timeout=30000)
    page.locator('.card', has=page.get_by_text(routine, exact=True)).get_by_role('button', name=START).first.click()
    page.wait_for_url(re.compile(r'/workout\?id='), timeout=20000)
    expect(page.locator('section.exercise').first).to_be_visible(timeout=20000)

with sync_playwright() as p:
    browser = p.chromium.launch()
    ctx = browser.new_context(base_url=BASE, viewport={'width': 360, 'height': 740}, service_workers='allow')
    page = ctx.new_page()
    page.goto('/login')
    page.fill('#password', PASSWORD)
    page.click('button[type=submit]')
    page.wait_for_url(lambda u: '/login' not in u, timeout=15000)

    start_routine(page, 'Day 1')
    complete_next_set(page, 'Pull-ups')
    r1 = rest(page)
    check('Pull-ups set starts 180 s', 177 <= r1 <= 180, f'{r1} s')

    complete_next_set(page, 'Band-assisted pull-ups', band='green')
    r2 = rest(page)
    check('completing band set while running restarts at 150 s', 147 <= r2 <= 150, f'{r2} s')

    complete_next_set(page, 'Decline chest press')
    r3 = rest(page)
    check('completing chest press while running restarts at 120 s', 117 <= r3 <= 120, f'{r3} s')

    page.reload()
    expect(page.locator('.rest-bar-time').first).to_be_visible(timeout=15000)
    r4 = rest(page)
    check('after refresh the rest countdown keeps its value (not reset to 180/150/120)', 115 <= r4 <= 120, f'{r4} s')
    band_after_refresh = card(page, 'Band-assisted pull-ups').locator('.set-row').nth(0).locator('input').nth(2).input_value()
    check('logged band value survives refresh', band_after_refresh == 'green', f'band={band_after_refresh!r}')

    # Delete the test workout: first tap arms, second deletes.
    page.get_by_role('button', name=re.compile(r'^(Delete workout|Elimina allenamento|Eliminar entrenamiento)$')).first.click()
    page.get_by_role('button', name=re.compile(r'(Tap again|Tocca di nuovo|Vuelve a tocar)')).first.click()
    page.wait_for_url(lambda u: '/workout' not in u, timeout=15000)
    check('test workout deleted, back home', urlparse(page.url).path == '/', page.url)

    start_routine(page, 'Casa 1')
    before = rest(page)
    check('Casa 1 shows no residual countdown before its first set (idle, full 120 s)', before == 120, f'{before} s')
    complete_next_set(page, 'Scapular pull-ups')
    r5 = rest(page)
    check('Scapular pull-ups set gives 120 s after a deleted Day 1 test', 117 <= r5 <= 120, f'{r5} s')
    page.get_by_role('button', name=re.compile(r'^(Delete workout|Elimina allenamento|Eliminar entrenamiento)$')).first.click()
    page.get_by_role('button', name=re.compile(r'(Tap again|Tocca di nuovo|Vuelve a tocar)')).first.click()
    page.wait_for_url(lambda u: '/workout' not in u, timeout=15000)
    check('Casa 1 test workout deleted, back home', urlparse(page.url).path == '/', page.url)
    browser.close()

failed = [n for n, ok in results if not ok]
print(f'\n{len(results)-len(failed)}/{len(results)} checks passed')
sys.exit(1 if failed else 0)
