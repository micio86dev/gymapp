import { getApp } from '../app';
import { h, byId, formatKg, svgEl } from '../dom';
import { t, formatDate } from '../i18n';
import { deleteAllFinishedWorkouts, loadWorkouts, type WorkoutRow } from '../store';
import {
  historySetsFromWorkouts,
  metricBest,
  metricPoints,
  metricTrend,
  type HistorySet,
  type MetricPoint,
  PROGRESSION_METRICS,
  parseMetric,
  type ProgressionMetric,
} from '../../lib/progression';
import { chartAxisLabels, chartGeometry, chartPlotHeight, roundOne, type ChartLayout, type ChartPoint } from '../../lib/chart';
import { formatDuration } from '../../lib/timers';
import { exerciseGroups } from '../../lib/exercise-names';

// Metrics offered on the screen. Each one is defined in lib/progression and labelled with its unit and date range.
const METRICS = PROGRESSION_METRICS;

// Turns a select value back into a metric. An unknown value falls back to the first metric, never to a cast.
const metricFrom = (value: string): ProgressionMetric => parseMetric(value) ?? METRICS[0];

// Chart box in SVG units. Label positions and the plot box are computed in lib/chart, so they stay unit-tested.
const CHART_LAYOUT: ChartLayout = { width: 320, height: 150, pad: 12, gutter: 30, dateRow: 18 };
const AXIS_FONT_SIZE = 10; // SVG units: the chart is capped in width (app.css), so labels stay small and readable.

// Simple line chart as inline SVG: one point per session.
function chart(points: ChartPoint[]): SVGElement {
  const { width, height, pad, gutter } = CHART_LAYOUT;
  const geometry = chartGeometry(points, width - gutter, chartPlotHeight(CHART_LAYOUT), pad);
  const svg = svgEl('svg', { viewBox: `0 0 ${width} ${height}`, role: 'img', 'aria-label': t('history.chartLabel'), class: 'chart' });
  if (geometry.points.length === 0) return svg;
  const plot = svgEl('g', { transform: `translate(${gutter} 0)` });
  plot.append(svgEl('polyline', { points: geometry.polyline, fill: 'none', stroke: 'var(--accent)', 'stroke-width': 2.5 }));
  for (const p of geometry.points) plot.append(svgEl('circle', { cx: p.cx, cy: p.cy, r: 3.5, fill: 'var(--accent)' }));
  svg.append(plot);
  for (const label of chartAxisLabels(points, CHART_LAYOUT, formatDate)) {
    const attrs: Record<string, string | number> = { class: 'axis-label', 'font-size': AXIS_FONT_SIZE, x: label.x, y: label.y };
    if (label.anchor) attrs['text-anchor'] = label.anchor;
    const el = svgEl('text', attrs);
    el.textContent = label.text;
    svg.append(el);
  }
  return svg;
}

const unitOf = (metric: ProgressionMetric): string => (metric === 'maxReps' ? t('history.reps') : metric === 'maxDuration' ? t('unit.seconds') : t('unit.kg'));
const valueText = (metric: ProgressionMetric, p: MetricPoint): string => `${roundOne(p.value)} ${unitOf(metric)}`;

// One set as the user logged it: "175 kg × 8 reps".
function setText(set: HistorySet): string {
  const amount = set.durationSec != null ? `${set.durationSec} ${t('unit.seconds')}` : `${set.reps} ${t('history.reps')}`;
  return `${set.weightKg !== null ? formatKg(set.weightKg) + t('common.times') : ''}${amount}`;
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
  // One entry per exercise: near-duplicate names (case, spacing, plural, aliases) are the same exercise here.
  const groups = exerciseGroups(sets.map((s) => s.exerciseName));

  const select = h(
    'select',
    { 'aria-label': t('history.exercise') },
    groups.map((g) => h('option', { value: g.label }, g.label)),
  ) as HTMLSelectElement;
  const metricSelect = h(
    'select',
    { 'aria-label': t('history.metric') },
    METRICS.map((m) => h('option', { value: m }, t(`history.metric.${m}`))),
  ) as HTMLSelectElement;
  const detail = h('div', { class: 'stack' });

  function defaultMetric(name: string): ProgressionMetric {
    if (metricPoints(sets, name, 'maxDuration').length > 0) return 'maxDuration';
    return metricPoints(sets, name, 'estimated1RM').length > 0 ? 'estimated1RM' : 'maxReps';
  }

  function paint(name: string, metric: ProgressionMetric): void {
    const points = metricPoints(sets, name, metric);
    const best = metricBest(points);
    const trend = metricTrend(points);
    const first = points[0];
    const last = points[points.length - 1];
    const sign = (n: number) => (n > 0 ? '+' : '');

    detail.replaceChildren(
      h(
        'section',
        { class: 'card' },
        h('span', { class: 'label' }, t(`history.metric.${metric}`)),
        h('strong', { class: 'big' }, best ? t('history.bestValue', { value: valueText(metric, best) }) : t('history.noData')),
        best ? h('span', { class: 'muted' }, `${formatDate(best.date)}${t('common.separator')}${best.basis.map(setText).join(t('common.separator'))}`) : null,
        h('span', { class: 'muted' }, t(`history.def.${metric}`)),
        first && last
          ? h('span', { class: 'muted' }, t('history.range', { from: formatDate(first.date), to: formatDate(last.date), count: points.length }))
          : null,
        trend
          ? h(
              'span',
              { class: 'muted' },
              t('history.trend', {
                from: valueText(metric, trend.previous),
                to: valueText(metric, trend.last),
                delta: `${sign(trend.delta)}${trend.delta} ${unitOf(metric)}`,
                pct: trend.deltaPct === null ? t('workout.noValue') : `${sign(trend.deltaPct)}${trend.deltaPct}%`,
              }),
            )
          : h('span', { class: 'muted' }, t('history.trendNone')),
        h('span', { class: 'muted' }, t('history.assistedNote')),
      ),
      h('section', { class: 'card' }, chart(points.map((p) => ({ x: p.date, y: p.value })))),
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
            h('tr', {}, h('th', {}, t('history.date')), h('th', {}, t(`history.metric.${metric}`)), h('th', {}, t('history.basis'))),
          ),
          h(
            'tbody',
            {},
            [...points].reverse().map((p) =>
              h('tr', {}, h('td', {}, formatDate(p.date)), h('td', {}, valueText(metric, p)), h('td', {}, p.basis.map(setText).join(t('common.separator')))),
            ),
          ),
        ),
      ),
    );
  }

  select.addEventListener('change', () => {
    metricSelect.value = defaultMetric(select.value);
    paint(select.value, metricFrom(metricSelect.value));
  });
  metricSelect.addEventListener('change', () => paint(select.value, metricFrom(metricSelect.value)));
  root.replaceChildren(
    h(
      'section',
      { class: 'card' },
      h('label', {}, t('history.exercise'), select),
      h('label', {}, t('history.metric'), metricSelect),
    ),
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
  if (groups.length > 0) {
    metricSelect.value = defaultMetric(groups[0].label);
    paint(groups[0].label, metricFrom(metricSelect.value));
  }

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
