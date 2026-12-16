import { getApp } from '../app';
import { groupThumb } from '../exercise-thumb';
import { h, byId, formatKg, svgEl } from '../dom';
import { t, formatDate } from '../i18n';
import { deleteAllFinishedWorkouts, deleteWorkout, loadRoutines, loadWorkouts, type ExerciseRow, type RoutineExerciseRow, type WorkoutRow } from '../store';
import {
  compareToRoutine,
  completionPct,
  overviewSeries,
  progressSeries,
  type GroupProgress,
  OVERVIEW_METRICS,
  OVERVIEW_PERIODS,
  type OverviewMetric,
  type OverviewPeriod,
} from '../../lib/history-overview';
import { resolveKind, setSeconds } from '../../lib/exercise-kind';
import { exerciseKey } from '../../lib/exercise-names';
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

// Bar chart as inline SVG, scaled to `max`.
function bars(values: number[], max: number, onPick?: (index: number) => void): SVGElement {
  const slot = 10;
  const height = 100;
  const svg = svgEl('svg', {
    viewBox: `0 0 ${values.length * slot} ${height}`,
    preserveAspectRatio: 'none',
    role: 'img',
    'aria-label': t('history.chartLabel'),
    class: 'bars',
  });
  const rects = values.map((value) => {
    const size = value > 0 ? Math.max(2, (value / max) * height) : 0;
    return svgEl('rect', { x: 0, y: height - size, width: slot - 2, height: size });
  });
  rects.forEach((rect, i) => rect.setAttribute('x', String(i * slot + 1)));
  svg.append(svgEl('line', { x1: 0, x2: values.length * slot, y1: height, y2: height, 'vector-effect': 'non-scaling-stroke' }), ...rects);
  if (onPick) {
    const pick = (index: number): void => {
      rects.forEach((rect, i) => rect.classList.toggle('on', i === index));
      onPick(index);
    };
    const fromPointer = (event: Event): void => {
      if (!(event instanceof MouseEvent)) return;
      const box = svg.getBoundingClientRect();
      pick(Math.min(values.length - 1, Math.max(0, Math.floor(((event.clientX - box.left) / box.width) * values.length))));
    };
    svg.addEventListener('pointerdown', fromPointer);
    svg.addEventListener('pointermove', fromPointer);
    pick(values.length - 1);
  }
  return svg;
}

// Improvement per muscle group: one line per group, with the latest change against the starting point.
function progressCards(finished: WorkoutRow[], period: OverviewPeriod): HTMLElement[] {
  const groups = progressSeries(finished, period, Date.now());
  if (groups.length === 0) return [h('p', { class: 'muted' }, t('history.progress.empty'))];
  const card = (g: GroupProgress): HTMLElement => {
    const latest = g.points[g.points.length - 1].pct;
    return h(
      'section',
      { class: 'card group-chart' },
      h('div', { class: 'group-head' }, groupThumb(g.group, 44), h('span', {}, t(`group.${g.group}`)), h('div', {}, deltaBadge(latest, signed(latest)))),
      chart(g.points.map((p) => ({ x: p.start, y: p.pct }))),
    );
  };
  return [h('p', { class: 'muted' }, t('history.progress.hint')), h('h2', { class: 'section' }, t('history.byGroup')), ...groups.map(card)];
}

// Training trend: the total as one chart, then one full chart per muscle group, each on its own scale so the trend
// of a lightly trained group is as readable as the others.
function overviewSection(finished: WorkoutRow[]): HTMLElement {
  const metricSelect = h(
    'select',
    { 'aria-label': t('history.metric') },
    (['progress', ...OVERVIEW_METRICS] as const).map((m) => h('option', { value: m }, t(`history.overview.metric.${m}`))),
  );
  const periodSelect = h(
    'select',
    { 'aria-label': t('history.overview.period') },
    OVERVIEW_PERIODS.map((p) => h('option', { value: p }, t(`history.overview.period.${p}`))),
  );
  periodSelect.value = 'months';
  const body = h('div', { class: 'stack' });

  const paint = (): void => {
    const metric: OverviewMetric = OVERVIEW_METRICS.find((m) => m === metricSelect.value) ?? 'sets';
    const period: OverviewPeriod = OVERVIEW_PERIODS.find((p) => p === periodSelect.value) ?? 'months';
    if (metricSelect.value === 'progress') {
      body.replaceChildren(...progressCards(finished, period));
      return;
    }
    const series = overviewSeries(finished, period, metric, Date.now());
    if (series.groups.length === 0) {
      body.replaceChildren(h('p', { class: 'muted' }, t('history.overview.empty')));
      return;
    }
    const amount = (value: number): string => (metric === 'volume' ? formatKg(Math.round(value)) : String(value));
    const bucketLabel = (start: number): string =>
      period === 'weeks'
        ? t('history.overview.week', { date: formatDate(start) })
        : new Intl.DateTimeFormat(t('date.locale'), { month: 'long', year: 'numeric' }).format(start);
    const when = h('span', {});
    const value = h('strong', {});
    const total = bars(series.total, Math.max(...series.total), (i) => {
      when.textContent = bucketLabel(series.starts[i]);
      value.textContent = amount(series.total[i]);
    });
    const axisLabel = (start: number): string =>
      new Intl.DateTimeFormat(t('date.locale'), period === 'weeks' ? { day: 'numeric', month: 'short' } : { month: 'short', year: '2-digit' }).format(start);
    const groupCard = (g: (typeof series.groups)[number]): HTMLElement => {
      const groupWhen = h('span', {});
      const groupValue = h('strong', {});
      const groupBars = bars(g.values, Math.max(...g.values), (i) => {
        groupWhen.textContent = bucketLabel(series.starts[i]);
        groupValue.textContent = amount(g.values[i]);
      });
      return h(
        'section',
        { class: 'card group-chart' },
        h('div', { class: 'group-head' }, groupThumb(g.group, 44), h('span', {}, t(`group.${g.group}`)), h('strong', {}, amount(g.values.reduce((a, b) => a + b, 0)))),
        h('div', { class: 'readout' }, groupWhen, groupValue),
        groupBars,
        h('div', { class: 'readout bars-axis' }, h('span', {}, axisLabel(series.starts[0])), h('span', {}, axisLabel(series.starts[series.starts.length - 1]))),
      );
    };
    body.replaceChildren(
      h('section', { class: 'card' }, h('div', { class: 'readout' }, when, value), total),
      h('h2', { class: 'section' }, t('history.byGroup')),
      h('div', { class: 'stack' }, series.groups.map(groupCard)),
    );
  };

  metricSelect.addEventListener('change', paint);
  periodSelect.addEventListener('change', paint);
  paint();
  return h('div', { class: 'stack' }, h('h2', { class: 'section' }, t('history.trend.title')), h('div', { class: 'row' }, metricSelect, periodSelect), body);
}

const signed = (pct: number): string => `${pct > 0 ? '+' : ''}${pct}%`;
const deltaBadge = (pct: number, text: string): HTMLElement => h('span', { class: `badge${pct > 0 ? ' up' : pct < 0 ? ' down' : ''}` }, text);

function workoutBadges(workout: WorkoutRow, routine: RoutineExerciseRow[] | null): HTMLElement {
  const completion = completionPct(workout.exercises);
  const { overallPct } = compareToRoutine(workout.exercises, routine);
  return h(
    'div',
    { class: 'row wrap' },
    completion !== null ? h('span', { class: 'badge' }, t('history.completion', { pct: completion })) : null,
    overallPct !== null ? deltaBadge(overallPct, t('history.vsRoutine', { pct: signed(overallPct) })) : null,
  );
}

function workoutMeta(w: WorkoutRow): string {
  return `${formatDate(w.startedAt)}${t('common.separator')}${formatDuration(w.elapsedMs)}${w.bodyweightKg !== null ? `${t('common.separator')}${formatKg(w.bodyweightKg)}` : ''}`;
}

function workoutList(finished: WorkoutRow[], routineOf: (w: WorkoutRow) => RoutineExerciseRow[] | null): HTMLElement {
  if (finished.length === 0) return h('p', { class: 'muted' }, t('history.empty'));
  const newestFirst = [...finished].sort((a, b) => b.startedAt - a.startedAt);
  const list = h('div', { class: 'stack' });
  const more = h('button', { class: 'btn secondary block', type: 'button' }, t('history.more'));
  let shown = 0;
  const showPage = (): void => {
    const page = newestFirst.slice(shown, shown + 20);
    shown += page.length;
    list.append(
      ...page.map((w) =>
        h(
          'a',
          { class: 'card workout-link', href: `#w=${encodeURIComponent(w.id)}` },
          h('strong', {}, w.name),
          h('span', { class: 'muted' }, workoutMeta(w)),
          workoutBadges(w, routineOf(w)),
        ),
      ),
    );
    more.hidden = shown >= newestFirst.length;
  };
  more.addEventListener('click', showPage);
  showPage();
  return h('div', { class: 'stack' }, list, more);
}

function loggedSetText(exercise: ExerciseRow, set: ExerciseRow['sets'][number]): string {
  const timed = resolveKind(exercise.kind, exercise.name) === 'time';
  const amount = timed ? setSeconds(set) : set.reps;
  const parts = [
    set.weightKg !== null ? formatKg(set.weightKg) : null,
    amount !== null ? `${amount} ${t(timed ? 'unit.seconds' : 'history.reps')}` : null,
  ].filter((part) => part !== null);
  const text = parts.length > 0 ? parts.join(t('common.times')) : t('workout.noValue');
  return set.assistance ? `${text}${t('common.separator')}${set.assistance}` : text;
}

function workoutDetail(workout: WorkoutRow | undefined, routine: RoutineExerciseRow[] | null, onDelete: (w: WorkoutRow) => Promise<void>): HTMLElement[] {
  const back = h('a', { class: 'btn secondary block', href: '#' }, t('history.back'));
  if (!workout) return [back, h('p', { class: 'muted' }, t('history.notFound'))];
  const comparison = compareToRoutine(workout.exercises, routine);

  const box = h('div', { class: 'stack' });
  const showButton = (): void => {
    box.replaceChildren(h('button', { class: 'btn danger block', type: 'button', onclick: showConfirm }, t('history.deleteOne')));
  };
  // Destructive: the red button only opens the confirmation; nothing is deleted until the user confirms.
  const showConfirm = (): void => {
    const confirmButton = h('button', { class: 'btn danger', type: 'button' }, t('history.deleteOneConfirmButton'));
    confirmButton.addEventListener('click', () => {
      confirmButton.disabled = true;
      void onDelete(workout);
    });
    box.replaceChildren(
      h(
        'section',
        { class: 'card', role: 'alertdialog', 'aria-labelledby': 'delete-one-msg' },
        h('p', { id: 'delete-one-msg' }, t('history.deleteOneConfirm', { name: workout.name, date: formatDate(workout.startedAt) })),
        h('div', { class: 'row wrap' }, confirmButton, h('button', { class: 'btn secondary', type: 'button', onclick: showButton }, t('history.cancel'))),
      ),
    );
    box.scrollIntoView({ block: 'center' });
  };
  showButton();

  return [
    back,
    h(
      'section',
      { class: 'card' },
      h('strong', { class: 'big' }, workout.name),
      h('span', { class: 'muted' }, workoutMeta(workout)),
      workoutBadges(workout, routine),
      h('span', { class: 'muted' }, t(comparison.overallPct === null ? 'history.vsRoutine.none' : 'history.vsRoutine.hint')),
      workout.notes ? h('p', {}, workout.notes) : null,
    ),
    ...workout.exercises.map((e) => {
      const pct = comparison.byKey.get(exerciseKey(e.name));
      return h(
        'section',
        { class: 'card' },
        h('div', { class: 'row between' }, h('strong', {}, e.name), pct !== undefined ? deltaBadge(pct, signed(pct)) : null),
        h(
          'ul',
          { class: 'set-list' },
          e.sets.map((s) => h('li', { class: s.completed ? '' : 'skipped' }, h('span', {}, loggedSetText(e, s)), h('span', {}, t(s.completed ? 'history.set.done' : 'history.set.skipped')))),
        ),
        e.notes ? h('span', { class: 'muted' }, e.notes) : null,
      );
    }),
    box,
  ];
}

export async function mountHistory(): Promise<void> {
  const { db, engine } = await getApp();
  const root = byId('history');
  const [workouts, routines] = await Promise.all([loadWorkouts(db), loadRoutines(db)]);
  if (workouts.length === 0) {
    // New device: history arrives with the first sync. Reload once it has landed.
    // subscribe() calls the listener at once, so the handle is read only after it returns.
    let reloading = false;
    let unsubscribe: (() => void) | undefined;
    unsubscribe = engine.subscribe((s) => {
      if (s.state !== 'synced' || reloading) return;
      // Only reload when the sync brought workouts: an empty history (all deleted) would reload forever.
      void loadWorkouts(db).then((arrived) => {
        if (arrived.length === 0 || reloading) return;
        reloading = true;
        unsubscribe?.();
        location.reload();
      });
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
  const routineOf = (w: WorkoutRow): RoutineExerciseRow[] | null => routines.find((r) => r.id === w.routineId)?.exercises ?? null;
  const overview = h(
    'div',
    { class: 'stack' },
    finished.length > 0 ? overviewSection(finished) : null,
    h('h2', { class: 'section' }, t('history.workouts')),
    workoutList(finished, routineOf),
    groups.length > 0
      ? h(
          'details',
          { class: 'disclosure' },
          h('summary', { class: 'section' }, t('history.byExercise')),
          h(
            'div',
            { class: 'stack' },
            h('section', { class: 'card' }, h('label', {}, t('history.exercise'), select), h('label', {}, t('history.metric'), metricSelect)),
            detail,
          ),
        )
      : null,
    deleteAllControl(finished.length),
  );
  const workoutView = h('div', { class: 'stack' });
  root.replaceChildren(overview, workoutView);

  async function deleteOne(workout: WorkoutRow): Promise<void> {
    await deleteWorkout(db, workout);
    void engine.sync({ force: true });
    window.history.replaceState(null, '', location.pathname);
    location.reload();
  }

  // The detail of one workout lives at #w=<id>, so the browser's back button returns to the list.
  function route(): void {
    const id = new URLSearchParams(location.hash.slice(1)).get('w');
    overview.hidden = id !== null;
    workoutView.hidden = id === null;
    workoutView.replaceChildren(...(id === null ? [] : workoutDetail(finished.find((w) => w.id === id), routineOfId(id), deleteOne)));
    if (id !== null) window.scrollTo(0, 0);
  }
  function routineOfId(id: string): RoutineExerciseRow[] | null {
    const workout = finished.find((w) => w.id === id);
    return workout ? routineOf(workout) : null;
  }
  window.addEventListener('hashchange', route);
  route();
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
