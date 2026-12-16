import { describe, expect, it } from 'vitest';
import { descriptionFor, findDetail, parseVideoUrl } from './exercise-details';
import { exerciseDetailSchema, type ExerciseDetailRecord } from './schemas';

const detail = (over: Partial<ExerciseDetailRecord> = {}): ExerciseDetailRecord => ({
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Pull-ups',
  aliases: [],
  descriptionEn: 'Hang, then pull.',
  descriptionIt: 'Appenditi, poi tira.',
  descriptionEs: null,
  videoUrl: null,
  gifUrl: null,
  updatedAt: 1,
  deletedAt: null,
  ...over,
});

describe('parseVideoUrl', () => {
  it.each([
    'https://www.youtube.com/watch?v=1rRmIzEsl_4',
    'https://m.youtube.com/watch?v=1rRmIzEsl_4&t=10',
    'https://youtu.be/1rRmIzEsl_4',
    'https://www.youtube.com/shorts/1rRmIzEsl_4',
    'https://www.youtube.com/embed/1rRmIzEsl_4',
  ])('embeds %s without cookies', (url) => {
    expect(parseVideoUrl(url)).toEqual({ provider: 'youtube', embedUrl: 'https://www.youtube-nocookie.com/embed/1rRmIzEsl_4' });
  });

  it.each(['https://www.instagram.com/reel/C8abc_-12/', 'https://instagram.com/reels/C8abc_-12?igsh=x', 'https://www.instagram.com/p/C8abc_-12/'])('embeds %s', (url) => {
    expect(parseVideoUrl(url)?.provider).toBe('instagram');
    expect(parseVideoUrl(url)?.embedUrl).toMatch(/^https:\/\/www\.instagram\.com\/(reel|p)\/C8abc_-12\/embed$/);
  });

  it.each(['', 'nope', 'javascript:alert(1)', 'http://youtu.be/1rRmIzEsl_4', 'https://youtube.com.evil.test/watch?v=1rRmIzEsl_4', 'https://www.youtube.com/watch?v=short', 'https://vimeo.com/1'])('refuses %s', (url) => {
    expect(parseVideoUrl(url)).toBeNull();
  });
});

describe('findDetail', () => {
  it('matches the name regardless of case and punctuation', () => {
    expect(findDetail('pull ups', [detail()])?.name).toBe('Pull-ups');
  });
  it('matches an alias', () => {
    expect(findDetail('Trazioni libere', [detail({ aliases: ['Trazioni libere'] })])?.name).toBe('Pull-ups');
  });
  it('prefers a name match over an alias, then the newest row', () => {
    const own = detail({ id: '2', name: 'Dips' });
    expect(findDetail('Dips', [detail({ aliases: ['Dips'], updatedAt: 9 }), own])?.id).toBe('2');
    expect(findDetail('Dips', [own, detail({ id: '3', name: 'Dips', updatedAt: 5 })])?.id).toBe('3');
  });
  it('ignores deleted rows and unknown names', () => {
    expect(findDetail('Pull-ups', [detail({ deletedAt: 3 })])).toBeNull();
    expect(findDetail('Squat', [detail()])).toBeNull();
  });
});

describe('descriptionFor', () => {
  it('uses the locale, then English, then any other text', () => {
    expect(descriptionFor(detail(), 'it')).toBe('Appenditi, poi tira.');
    expect(descriptionFor(detail(), 'es')).toBe('Hang, then pull.');
    expect(descriptionFor(detail({ descriptionEn: null }), 'es')).toBe('Appenditi, poi tira.');
    expect(descriptionFor(detail({ descriptionEn: null, descriptionIt: null }), 'en')).toBeNull();
  });
});

describe('exerciseDetailSchema', () => {
  it('accepts a supported video and an https gif', () => {
    expect(exerciseDetailSchema.safeParse(detail({ videoUrl: 'https://youtu.be/1rRmIzEsl_4', gifUrl: 'https://example.com/a.gif' })).success).toBe(true);
  });
  it.each([{ videoUrl: 'https://vimeo.com/1' }, { videoUrl: 'javascript:alert(1)' }, { gifUrl: 'http://example.com/a.gif' }, { gifUrl: 'javascript:alert(1)' }])('refuses %o', (over) => {
    expect(exerciseDetailSchema.safeParse(detail(over)).success).toBe(false);
  });
});
