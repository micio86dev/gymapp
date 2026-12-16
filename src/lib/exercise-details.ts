// How an exercise is shown: its video, GIF and description. Pure: no DOM, database or network.
import { exerciseKey } from './exercise-names';
import type { ExerciseDetailRecord } from './schemas';

export interface VideoEmbed {
  provider: 'youtube' | 'instagram';
  embedUrl: string;
}

const YOUTUBE_HOSTS = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com']);
const INSTAGRAM_HOSTS = new Set(['instagram.com', 'www.instagram.com']);

// Accepts YouTube (watch, youtu.be, Shorts, embed) and Instagram (reel, reels, post) links over https.
// The embed URL is rebuilt from the video id, so nothing else from the pasted link reaches the iframe.
export function parseVideoUrl(input: string): VideoEmbed | null {
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:') return null;
  const host = url.hostname;
  let youtubeId: string | undefined;
  if (host === 'youtu.be') youtubeId = url.pathname.split('/')[1];
  else if (YOUTUBE_HOSTS.has(host)) {
    youtubeId = url.pathname === '/watch' ? (url.searchParams.get('v') ?? undefined) : /^\/(?:shorts|embed)\/([^/]+)/.exec(url.pathname)?.[1];
  } else if (INSTAGRAM_HOSTS.has(host)) {
    const match = /^\/(reel|reels|p)\/([A-Za-z0-9_-]+)/.exec(url.pathname);
    if (!match) return null;
    return { provider: 'instagram', embedUrl: `https://www.instagram.com/${match[1] === 'p' ? 'p' : 'reel'}/${match[2]}/embed` };
  }
  if (!youtubeId || !/^[A-Za-z0-9_-]{11}$/.test(youtubeId)) return null;
  return { provider: 'youtube', embedUrl: `https://www.youtube-nocookie.com/embed/${youtubeId}` };
}

export function isHttpsUrl(input: string): boolean {
  try {
    return new URL(input).protocol === 'https:';
  } catch {
    return false;
  }
}

// The live detail for an exercise name. A row with that name wins over a row that only lists it as an alias;
// between equals the most recently edited row wins.
export function findDetail(name: string, details: readonly ExerciseDetailRecord[]): ExerciseDetailRecord | null {
  const key = exerciseKey(name);
  const live = details.filter((d) => d.deletedAt === null).sort((a, b) => b.updatedAt - a.updatedAt);
  return (
    live.find((d) => exerciseKey(d.name) === key) ??
    live.find((d) => d.aliases.some((alias) => exerciseKey(alias) === key)) ??
    null
  );
}

export function descriptionFor(detail: ExerciseDetailRecord, locale: 'en' | 'it' | 'es'): string | null {
  const byLocale = { en: detail.descriptionEn, it: detail.descriptionIt, es: detail.descriptionEs };
  return byLocale[locale] || detail.descriptionEn || detail.descriptionIt || detail.descriptionEs || null;
}
