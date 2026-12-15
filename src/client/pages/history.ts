import { getApp } from '../app';
import { h, byId, formatKg, svgEl } from '../dom';
import { t, formatDate } from '../i18n';
import { deleteAllFinishedWorkouts, loadWorkouts, type WorkoutRow } from '../store';
import { exerciseProgression, historySetsFromWorkouts } from '../../lib/progression';
import { chartExtent, chartSeries, type ChartPoint, chartGeometry, roundOne } from '../../lib/chart';
import { formatDuration } from '../../lib/timers';

// Simple line chart as inline SVG: one point per session. The geometry comes from lib/chart.
function chart(points: ChartPoint[]): SVGElement {
  const width = 320;
  const height = 140;
  const pad = 12;
  const geometry = chartGeometry(points, width, height, pad);
  const svg = svgEl('svg', { viewBox: `0 0 ${width} ${height}`, role: 'img', 'aria-label': t('history.chartLabel'), class: 'chart' });
  if (geometry.points.length === 0) return svg;
  svg.append(svgEl('polyline', { points: geometry.polyline, fill: 'none', stroke: 'var(--accent)', 'stroke-width': 2.5 }));
  for (const p of geometry.points) svg.append(svgEl('circle', { cx: p.cx, cy: p.cy, r: 3.5, fill: 'var(--accent)' }));
  // Axis labels: the value range on the left and the first and last session dates along the bottom.
  const extent = chartExtent(points);
  if (extent) {
    const label = (attrs: Record<string, string | number>, text: string): void => {
      const el = svgEl('text', { class: 'axis-label', 'font-size': 10, ...attrs });
      el.textContent = text;
      svg.append(el);
    };
    label({ x: 2, y: pad + 4 }, String(roundOne(extent.maxY)));
    label({ x: 2, y: height - pad }, String(roundOne(extent.minY)));
    label({ x: pad, y: height - 1, 'text-anchor': 'start' }, formatDate(extent.minX));
    label({ x: width - pad, y: height - 1, 'text-anchor': 'end' }, formatDate(extent.maxX));
  }
  return svg;
}


export async function mountHistory(): Promise<void> {
  const { db, engine } = await getApp();
  const root = byId('history');
  const workouts = await loadWorkouts(db);
  if (workouts.length === 0) {
    // New device: history arrives with the first sync. Reload once it has landed.
    // subscribe() calls the listener at once, so the handle is read only after it returns.
    let reloading = false;
    let unsubscribe: (() => void) | undefined;
    unsubscribe = engine.subscribe((s) => {
      if (s.state === 'synced' && !reloading) {
        reloading = true;
        unsubscribe?.();
        location.reload();
      }
    });
  }
  const finished = workouts.filter((w) => w.status === 'finished');
  const sets = historySetsFromWorkouts(workouts);
  const names = [...new Set(sets.map((s) => s.exerciseName))].sort((a, b) => a.localeCompare(b));

  const select = h(
    'select',
    { 'aria-label': t('history.exercise') },
    names.map((n) => h('option', { value: n }, n)),
  ) as HTMLSelectElement;
  const detail = h('div', { class: 'stack' });

  function paint(name: string): void {
    const p = exerciseProgression(sets, name, 50);
    const points = chartSeries(p.sessions);
    const change = p.changeInEstimated1RMKg;

    detail.replaceChildren(
      h(
        'section',
        { class: 'card' },
        h('span', { class: 'label' }, t('history.bestSet')),
        h(
          'strong',
          { class: 'big' },
          p.bestSet
            ? `${p.bestSet.weightKg !== null ? formatKg(p.bestSet.weightKg) + t('common.times') : ''}${p.bestSet.reps} ${t('history.reps')}${p.bestSet.assistance ? t('common.separator') + p.bestSet.assistance : ''}`
            : t('history.noData'),
        ),
        h(
          'span',
          { class: 'muted' },
          change === null
            ? t('history.noChange')
            : `${t('history.change')}: ${change > 0 ? '+' : ''}${change} ${t('unit.kg')}`,
        ),
      ),
      h('section', { class: 'card' }, chart(points)),
      h(
        'section',
        { class: 'card' },
        h('h3', {}, t('history.sessions')),
        h(
          'table',
          { class: 'table' },
          h(
            'thead',
            {},
            h('tr', {}, h('th', {}, t('history.date')), h('th', {}, t('history.top')), h('th', {}, t('history.band')), h('th', {}, t('history.sets'))),
          ),
          h(
            'tbody',
            {},
            [...p.sessions].reverse().map((s) =>
              h(
                'tr',
                {},
                h('td', {}, formatDate(s.date)),
                h('td', {}, s.topWeightKg !== null ? `${formatKg(s.topWeightKg)}${t('common.times')}${s.topSetReps ?? t('workout.noValue')}` : `${s.topSetReps ?? t('workout.noValue')} ${t('history.reps')}`),
                h('td', {}, s.topSetAssistance ?? t('workout.noValue')),
                h('td', {}, s.setCount),
              ),
            ),
          ),
        ),
      ),
    );
  }

  select.addEventListener('change', () => paint(select.value));
  root.replaceChildren(
    h('section', { class: 'card' }, h('label', {}, t('history.exercise'), select)),
    detail,
    h('h2', { class: 'section' }, t('history.workouts')),
    ...(finished.length === 0
      ? [h('p', { class: 'muted' }, t('history.empty'))]
      : finished.slice(0, 100).map((w) =>
          h(
            'section',
            { class: 'card' },
            h('strong', {}, w.name),
            h(
              'span',
              { class: 'muted' },
              `${formatDate(w.startedAt)}${t('common.separator')}${formatDuration(w.elapsedMs)}${w.bodyweightKg !== null ? `${t('common.separator')}${formatKg(w.bodyweightKg)}` : ''}`,
            ),
          ),
        )),
  );

  root.append(deleteAllControl(finished.length));
  if (names.length > 0) paint(names[0]);

  // Destructive: the red button only opens a confirmation; nothing is deleted until the user confirms.
  function deleteAllControl(count: number): HTMLElement {
    const box = h('div', { class: 'stack' });
    const showButton = (): void => {
      box.replaceChildren(
        h(
          'button',
          {
            class: 'btn danger block',
            type: 'button',
            disabled: count === 0,
            onclick: showConfirm,
          },
          t('history.deleteAll'),
        ),
      );
    };
    const showConfirm = (): void => {
      box.replaceChildren(
        h(
          'section',
          { class: 'card', role: 'alertdialog', 'aria-labelledby': 'delete-all-msg' },
          h('p', { id: 'delete-all-msg' }, t('history.deleteAllConfirm', { count })),
          h(
            'div',
            { class: 'row wrap' },
            h(
              'button',
              {
                class: 'btn danger',
                type: 'button',
                onclick: async () => {
                  await deleteAllFinishedWorkouts(db);
                  void engine.sync({ force: true });
                  location.reload();
                },
              },
              t('history.deleteAllConfirmButton'),
            ),
            h('button', { class: 'btn secondary', type: 'button', onclick: showButton }, t('history.cancel')),
          ),
        ),
      );
    };
    showButton();
    return box;
  }
}
