import { h, toast } from './dom';
import { getLocale, t } from './i18n';
import { ValidationError } from './idb';
import { artFor } from '../lib/exercise-art';
import { descriptionFor, findDetail, isHttpsUrl, parseVideoUrl, type VideoEmbed } from '../lib/exercise-details';
import { loadExerciseDetails, saveExerciseDetail, type ExerciseDetailPatch } from './store';
import type { ExerciseDetailRecord } from '../lib/schemas';
import type { SyncEngine } from './sync';

// Full-screen detail of one exercise: how it looks (video, GIF or drawing) and how to do it well.
// The content comes from the device database, so the description works offline. Used by routines and the workout.

let closeOpenSheet: (() => void) | null = null;

export async function openExerciseDetail(db: IDBDatabase, engine: SyncEngine, name: string): Promise<void> {
  let detail: ExerciseDetailRecord | null;
  try {
    detail = findDetail(name, await loadExerciseDetails(db));
  } catch {
    toast(t('error.couldNotSave'));
    return;
  }
  closeOpenSheet?.();

  const body = h('div', { class: 'sheet-body detail-body' });
  const onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') close();
  };
  const overlay = h(
    'div',
    { class: 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': name },
    h(
      'div',
      { class: 'row between sheet-head' },
      h('strong', {}, name),
      h('button', { class: 'btn secondary', type: 'button', onclick: () => close() }, t('exercise.close')),
    ),
    body,
  );

  function close(): void {
    document.removeEventListener('keydown', onKey);
    overlay.remove();
    closeOpenSheet = null;
  }

  // The player is created only on tap: nothing is requested from YouTube or Instagram before that.
  function player(video: VideoEmbed): HTMLElement {
    const frame = h('div', { class: `detail-video ${video.provider}` });
    const play = h('button', { class: 'btn detail-play', type: 'button' }, t('detail.play'));
    play.addEventListener('click', () => {
      if (!navigator.onLine) {
        toast(t('detail.offline'));
        return;
      }
      frame.replaceChildren(
        h('iframe', {
          src: video.provider === 'youtube' ? `${video.embedUrl}?autoplay=1&playsinline=1&rel=0` : video.embedUrl,
          title: name,
          allow: 'autoplay; encrypted-media; picture-in-picture; fullscreen',
          allowfullscreen: true,
          referrerpolicy: 'strict-origin-when-cross-origin',
        }),
      );
    });
    frame.append(play);
    return frame;
  }

  function art(src: string): HTMLElement {
    const img = h('img', { class: 'detail-art', src, alt: t('art.alt', { exercise: name }), referrerpolicy: 'no-referrer' });
    // A GIF that cannot load (offline, link gone) falls back to the bundled drawing.
    img.addEventListener('error', () => {
      img.setAttribute('src', artFor(name).src);
    }, { once: true });
    return img;
  }

  function view(): HTMLElement[] {
    const video = detail?.videoUrl ? parseVideoUrl(detail.videoUrl) : null;
    const text = detail ? descriptionFor(detail, getLocale()) : null;
    const search = `https://www.youtube.com/results?search_query=${encodeURIComponent(name)}`;
    return [
      ...(video ? [player(video)] : []),
      art(detail?.gifUrl ?? artFor(name).src),
      text ? h('p', { class: 'detail-text' }, text) : h('p', { class: 'muted' }, t('detail.empty')),
      ...(video ? [] : [h('a', { class: 'btn secondary block', href: search, target: '_blank', rel: 'noopener noreferrer' }, t('detail.search'))]),
      h('button', { class: 'btn secondary block', type: 'button', onclick: () => body.replaceChildren(...form()) }, t('detail.edit')),
    ];
  }

  function form(): HTMLElement[] {
    const locale = getLocale();
    const own = detail ? { en: detail.descriptionEn, it: detail.descriptionIt, es: detail.descriptionEs }[locale] : null;
    const description = h('textarea', { rows: 10, maxlength: 4000, placeholder: (detail && descriptionFor(detail, locale)) ?? '' }) as HTMLTextAreaElement;
    description.value = own ?? '';
    const videoInput = h('input', { type: 'url', maxlength: 500, value: detail?.videoUrl ?? '', placeholder: t('detail.videoUrlPlaceholder') }) as HTMLInputElement;
    const gifInput = h('input', { type: 'url', maxlength: 500, value: detail?.gifUrl ?? '', placeholder: t('detail.gifUrlPlaceholder') }) as HTMLInputElement;

    async function save(): Promise<void> {
      const videoUrl = videoInput.value.trim() || null;
      const gifUrl = gifInput.value.trim() || null;
      if (videoUrl !== null && parseVideoUrl(videoUrl) === null) {
        toast(t('detail.invalidVideo'));
        return;
      }
      if (gifUrl !== null && !isHttpsUrl(gifUrl)) {
        toast(t('detail.invalidGif'));
        return;
      }
      const patch: ExerciseDetailPatch = { videoUrl, gifUrl };
      const text = description.value.trim() || null;
      if (text !== (own ?? null)) patch.description = [locale, text];
      try {
        await saveExerciseDetail(db, name, patch);
        detail = findDetail(name, await loadExerciseDetails(db));
      } catch (err) {
        toast(t(err instanceof ValidationError ? 'error.invalidValue' : 'error.couldNotSave'));
        return;
      }
      void engine.sync();
      body.replaceChildren(...view());
    }

    return [
      h('label', { class: 'field' }, t('detail.description'), description),
      h('label', { class: 'field' }, t('detail.videoUrl'), videoInput),
      h('label', { class: 'field' }, t('detail.gifUrl'), gifInput),
      h('button', { class: 'btn block', type: 'button', onclick: () => void save() }, t('detail.save')),
      h('button', { class: 'btn secondary block', type: 'button', onclick: () => body.replaceChildren(...view()) }, t('detail.cancel')),
    ];
  }

  closeOpenSheet = close;
  document.addEventListener('keydown', onKey);
  body.replaceChildren(...view());
  document.body.append(overlay);
}
