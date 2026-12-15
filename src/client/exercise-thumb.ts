import { h } from './dom';
import { t } from './i18n';
import { artFor } from '../lib/exercise-art';

// Small bundled illustration for an exercise. Unknown names get their muscle-group drawing (see artFor).
export function exerciseThumb(name: string, size: number): HTMLElement {
  return h('img', {
    class: 'exercise-thumb',
    src: artFor(name).src,
    alt: t('art.alt', { exercise: name }),
    width: size,
    height: size,
    loading: 'lazy',
    decoding: 'async',
  });
}
