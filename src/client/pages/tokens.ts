import { h, toast } from '../dom';
import { t, formatDate } from '../i18n';
import { apiTokenCreatedSchema, apiTokenListSchema, tokenNameSchema } from '../../lib/schemas';

// Muse API token management for the Data page. Browser session only; the server refuses tokens for tokens.
// A new token is shown once: the server keeps only its hash.
export function apiTokensSection(): HTMLElement {
  const list = h('div', { class: 'stack' });
  const created = h('div', { class: 'stack' });
  const nameInput = h('input', {
    type: 'text',
    maxlength: 60,
    placeholder: t('tokens.namePlaceholder'),
    'aria-label': t('tokens.name'),
  }) as HTMLInputElement;

  async function load(): Promise<void> {
    const res = await fetch('/api/tokens', { credentials: 'same-origin' });
    const parsed = res.ok ? apiTokenListSchema.safeParse(await res.json()) : null;
    if (!parsed || !parsed.success) {
      list.replaceChildren(h('p', { class: 'muted' }, t('tokens.unavailable')));
      return;
    }
    list.replaceChildren(
      ...parsed.data.tokens.map((tok) =>
        h(
          'div',
          { class: 'card token-row' },
          h('strong', {}, tok.name),
          h(
            'span',
            { class: 'muted' },
            `${formatDate(tok.createdAt)}${t('common.separator')}${tok.revokedAt === null ? t('tokens.active') : t('tokens.revoked')}`,
          ),
          tok.revokedAt === null
            ? h(
                'button',
                {
                  class: 'btn danger',
                  type: 'button',
                  onclick: async () => {
                    const del = await fetch(`/api/tokens/${encodeURIComponent(tok.id)}`, { method: 'DELETE', credentials: 'same-origin' });
                    if (!del.ok) toast(t('error.couldNotSave'));
                    await load();
                  },
                },
                t('tokens.revoke'),
              )
            : null,
        ),
      ),
    );
    if (parsed.data.tokens.length === 0) list.append(h('p', { class: 'muted' }, t('tokens.none')));
  }

  async function create(): Promise<void> {
    const body = tokenNameSchema.safeParse({ name: nameInput.value });
    if (!body.success) {
      toast(t('routines.nameRequired'));
      return;
    }
    const res = await fetch('/api/tokens', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify(body.data),
    });
    const parsed = res.ok ? apiTokenCreatedSchema.safeParse(await res.json()) : null;
    if (!parsed || !parsed.success) {
      toast(t('error.couldNotSave'));
      return;
    }
    const shown = h('input', { type: 'text', readonly: true, value: parsed.data.token, 'aria-label': t('tokens.created') }) as HTMLInputElement;
    created.replaceChildren(
      h('p', { class: 'muted' }, t('tokens.shownOnce')),
      shown,
      h(
        'button',
        {
          class: 'btn secondary block',
          type: 'button',
          onclick: async () => {
            await navigator.clipboard?.writeText(shown.value).catch(() => undefined);
            toast(t('tokens.copied'));
          },
        },
        t('tokens.copy'),
      ),
    );
    nameInput.value = '';
    await load();
  }

  void load();
  return h(
    'section',
    { class: 'card' },
    h('h3', {}, t('tokens.title')),
    h('p', { class: 'muted' }, t('tokens.hint')),
    h('div', { class: 'row wrap' }, nameInput, h('button', { class: 'btn', type: 'button', onclick: create }, t('tokens.create'))),
    created,
    list,
  );
}
