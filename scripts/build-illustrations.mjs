// Generates the exercise pictograms in public/exercises as SVG. Original artwork drawn from coordinates
// in this file (no third-party images). Run: node scripts/build-illustrations.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const OUT = join(process.cwd(), 'public', 'exercises');
const INK = '#e4e4e7';
const MUTED = '#8b8b96';  // equipment and floor: about 5:1 on the card background (was 2.3:1)
const ACCENT = '#22c55e';
const FLOOR = 186;

const line = (pts, stroke, width, extra = '') =>
  `<polyline points="${pts.map((p) => p.join(',')).join(' ')}" fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" ${extra}/>`;
const dot = (c, r, stroke) => `<circle cx="${c[0]}" cy="${c[1]}" r="${r}" fill="${stroke}"/>`;

// A figure: head, shoulder, hip, arms [elbow, hand][], legs [knee, foot][] (side view, lines with round caps).
function figure(p, color = INK) {
  return [
    dot(p.head, 13, color),
    line([p.sh, p.hip], color, 18),
    ...p.arms.map((a) => line([p.sh, a[0], a[1]], color, 9)),
    ...p.legs.map((l) => line([p.hip, l[0], l[1]], color, 11)),
  ].join('\n  ');
}

const bar = (x1, x2, y) => line([[x1, y], [x2, y]], MUTED, 6) + [x1, x2].map((x) => dot([x, y], 6, MUTED)).join('');
const bench = (pts) => line(pts, MUTED, 10);
const seat = (x, y, w) => `<rect x="${x}" y="${y}" width="${w}" height="12" rx="6" fill="${MUTED}"/>`;
const cable = (a, b) => line([a, b], ACCENT, 2.5);
const band = (a, b) => line([a, b], ACCENT, 4, 'stroke-dasharray="6 4"');
const floor = (x1 = 20, x2 = 180) => line([[x1, FLOOR + 4], [x2, FLOOR + 4]], MUTED, 3);

// Standing base used by the standing exercises.
const STAND = {
  head: [100, 38],
  sh: [100, 64],
  hip: [100, 116],
  arms: [[[84, 92], [84, 118]]],
  legs: [[[96, 150], [96, FLOOR]]],
};

const POSES = {
  'pull-ups': {
    p: { head: [100, 64], sh: [100, 86], hip: [100, 134], arms: [[[76, 60], [90, 24]]], legs: [[[108, 164], [104, FLOOR]]] },
    // Chin rises above the bar: an accent arrow up beside the head.
    eq: bar(30, 170, 20) + line([[144, 96], [144, 44]], ACCENT, 4, 'marker-end="url(#arr)"'),
  },
  'band-assisted-pull-ups': {
    p: { head: [100, 64], sh: [100, 86], hip: [100, 134], arms: [[[76, 60], [90, 24]]], legs: [[[108, 164], [104, FLOOR]]] },
    eq: bar(30, 170, 20) + line([[112, 22], [110, 156]], ACCENT, 6, 'stroke-dasharray="8 5"'),
  },
  'pull-up-negatives': {
    p: { head: [100, 54], sh: [100, 80], hip: [100, 128], arms: [[[96, 50], [92, 22]]], legs: [[[116, 150], [134, 132]]] },
    // Lowering on purpose: a thick accent arrow down in front of the body, legs kicked back.
    eq: bar(30, 170, 20) + line([[58, 58], [58, 112]], ACCENT, 5, 'marker-end="url(#arr)"'),
  },
  'decline-chest-press': {
    p: { head: [54, 124], sh: [70, 120], hip: [128, 134], arms: [[[74, 88], [74, 46]]], legs: [[[140, 150], [164, 168]]] },
    eq: bench([[40, 130], [166, 168]]) + bar(56, 92, 44),
  },
  'dumbbell-bench-press': {
    p: { head: [54, 116], sh: [70, 112], hip: [126, 116], arms: [[[70, 84], [70, 46]]], legs: [[[134, 140], [150, FLOOR]]] },
    eq: bench([[44, 128], [160, 128]]) + bar(60, 80, 46),
  },
  'chest-press': {
    p: { head: [54, 116], sh: [70, 112], hip: [126, 116], arms: [[[70, 84], [70, 46]]], legs: [[[134, 140], [150, FLOOR]]] },
    eq: bench([[44, 128], [160, 128]]) + bar(60, 80, 46),
  },
  'cable-fly': {
    p: { head: [100, 38], sh: [100, 64], hip: [100, 116], arms: [[[72, 84], [92, 100]], [[128, 84], [108, 100]]], legs: [[[94, 150], [94, FLOOR]], [[106, 150], [106, FLOOR]]] },
    eq: cable([22, 14], [92, 100]) + cable([178, 14], [108, 100]) + dot([22, 14], 5, ACCENT) + dot([178, 14], 5, ACCENT),
  },
  'pec-deck-fly': {
    p: { head: [100, 44], sh: [100, 70], hip: [100, 126], arms: [[[70, 80], [94, 80]], [[130, 80], [106, 80]]], legs: [[[138, 150], [140, FLOOR]]] },
    eq: seat(78, 136, 50) + line([[80, 60], [80, 130]], MUTED, 8),
  },
  'reverse-grip-lat-pulldown': {
    p: { head: [100, 70], sh: [100, 94], hip: [100, 138], arms: [[[70, 70], [82, 36]], [[130, 70], [118, 36]]], legs: [[[140, 138], [140, FLOOR]]] },
    eq: bar(56, 144, 18) + cable([82, 18], [82, 36]) + cable([118, 18], [118, 36]) + seat(84, 146, 40),
  },
  'seated-leg-curl': {
    p: { head: [100, 40], sh: [100, 66], hip: [100, 120], arms: [[[86, 96], [92, 120]]], legs: [[[150, 120], [128, 146]]] },
    eq: seat(86, 128, 50) + line([[120, 148], [146, 148]], MUTED, 9),
  },
  'leg-extension': {
    p: { head: [100, 40], sh: [100, 66], hip: [96, 120], arms: [[[86, 96], [88, 120]]], legs: [[[146, 120], [170, 120]]] },
    eq: seat(84, 128, 50) + line([[150, 110], [170, 110]], MUTED, 9),
  },
  adductor: {
    p: { head: [100, 40], sh: [100, 66], hip: [100, 120], arms: [[[86, 96], [88, 120]]], legs: [[[128, 124], [132, 172]], [[72, 124], [68, 172]]] },
    eq: seat(84, 128, 32) + line([[96, 104], [104, 104]], MUTED, 9),
  },
  'standing-calf-raise': {
    p: { ...STAND, legs: [[[96, 150], [98, 176]]] },
    eq: line([[80, 182], [120, 182]], MUTED, 8),
  },
  'seated-calf-raise': {
    p: { head: [100, 40], sh: [100, 66], hip: [100, 120], arms: [[[86, 96], [88, 120]]], legs: [[[140, 124], [140, 176]]] },
    eq: seat(84, 128, 40) + line([[120, 118], [160, 118]], MUTED, 9),
  },
  'cable-curl': {
    p: { ...STAND, arms: [[[84, 94], [102, 72]]] },
    eq: cable([30, 184], [102, 72]),
  },
  'cable-pushdown': {
    p: { ...STAND, arms: [[[84, 92], [96, 116]]] },
    eq: cable([110, 0], [98, 116]),
  },
  'cable-french-press': {
    p: { ...STAND, arms: [[[82, 42], [96, 18]]] },
    eq: cable([104, 0], [96, 18]),
  },
  plank: {
    p: { head: [36, 96], sh: [58, 104], hip: [120, 110], arms: [[[58, 146], [84, 146]]], legs: [[[140, 124], [178, 146]]] },
    eq: floor(20, 190),
  },
  'scapular-pull-ups': {
    // Arms stay straight; only the shoulder blades move. Two accent arrows down at the shoulders.
    p: { head: [100, 66], sh: [100, 88], hip: [100, 134], arms: [[[100, 56], [100, 24]]], legs: [[[106, 164], [102, FLOOR]]] },
    eq: bar(30, 170, 20) + line([[132, 84], [132, 116]], ACCENT, 5, 'marker-end="url(#arr)"') + line([[68, 84], [68, 116]], ACCENT, 5, 'marker-end="url(#arr)"'),
  },
  'dead-hang': {
    // Fully hanging, legs straight and still: a timer ring marks the hold.
    p: { head: [100, 72], sh: [100, 94], hip: [100, 140], arms: [[[100, 62], [100, 24]]], legs: [[[100, 168], [100, 186]]] },
    eq: bar(30, 170, 20) + `<circle cx="160" cy="52" r="16" fill="none" stroke="${ACCENT}" stroke-width="5"/>` + line([[160, 44], [160, 52], [168, 56]], ACCENT, 4),
  },
  'push-ups': {
    p: { head: [40, 100], sh: [62, 108], hip: [128, 114], arms: [[[70, 150], [62, 186]]], legs: [[[156, 142], [176, 186]]] },
    eq: floor(20, 190),
  },
  'feet-assisted-pull-ups': {
    p: { head: [100, 64], sh: [100, 86], hip: [100, 134], arms: [[[76, 60], [90, 24]]], legs: [[[108, 156], [100, 180]]] },
    // A box under the feet, outlined in accent so the assistance reads at a glance.
    eq: bar(30, 170, 20) + `<rect x="74" y="166" width="52" height="20" rx="4" fill="none" stroke="${ACCENT}" stroke-width="5"/>`,
  },
  'glute-bridge': {
    p: { head: [44, 168], sh: [64, 172], hip: [110, 120], arms: [[[80, 178], [98, 186]]], legs: [[[146, 150], [156, 186]]] },
    eq: floor(20, 190),
  },
};

// Muscle groups: a body silhouette (front view, back view for the back) with the worked muscles in the accent colour.
const BODY = '#52525b';
const BODY_PARTS = [
  dot([100, 34], 19, BODY),
  `<path d="M90,48 h20 v14 l30,8 l-10,54 v16 h-60 v-16 l-10,-54 l30,-8 z" fill="${BODY}" stroke="${BODY}" stroke-width="8" stroke-linejoin="round"/>`,
  line([[61, 76], [47, 112], [40, 150]], BODY, 19),
  line([[139, 76], [153, 112], [160, 150]], BODY, 19),
  line([[83, 138], [80, 164], [78, 188]], BODY, 26),
  line([[117, 138], [120, 164], [122, 188]], BODY, 26),
].join('\n  ');

const muscle = (d) => `<path d="${d}" fill="${ACCENT}"/>`;
const GROUP_MUSCLES = {
  shoulders: muscle('M80,66 Q50,58 48,94 Q66,98 76,84 Z') + muscle('M120,66 Q150,58 152,94 Q134,98 124,84 Z'),
  chest: muscle('M97,70 H72 Q62,72 64,90 Q70,106 97,100 Z') + muscle('M103,70 H128 Q138,72 136,90 Q130,106 103,100 Z'),
  back:
    muscle('M100,56 L130,72 L100,104 L70,72 Z') +
    muscle('M67,86 Q68,114 95,130 L95,110 Z') +
    muscle('M133,86 Q132,114 105,130 L105,110 Z'),
  arms: line([[57, 88], [48, 110]], ACCENT, 17) + line([[143, 88], [152, 110]], ACCENT, 17) + line([[45, 123], [41, 144]], ACCENT, 14) + line([[155, 123], [159, 144]], ACCENT, 14),
  core: [0, 1, 2].flatMap((row) => [80, 103].map((x) => `<rect x="${x}" y="${93 + row * 17}" width="17" height="13" rx="5" fill="${ACCENT}"/>`)).join(''),
  legs: line([[83, 146], [81, 162]], ACCENT, 21) + line([[117, 146], [119, 162]], ACCENT, 21) + line([[79, 173], [78, 186]], ACCENT, 17) + line([[121, 173], [122, 186]], ACCENT, 17),
  // Used when the exercise is not recognised: a dumbbell over the plain body.
  general: line([[62, 108], [138, 108]], ACCENT, 10) + [[58, 26], [142, 26], [40, 18], [160, 18]].map(([x, r]) => line([[x, 108 - r], [x, 108 + r]], ACCENT, 14)).join(''),
};

function svg(body, label) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" role="img" aria-label="${label}">
  <defs><marker id="arr" markerWidth="6" markerHeight="6" refX="3" refY="3" orient="auto"><path d="M0,0 L6,3 L0,6 z" fill="${ACCENT}"/></marker></defs>
  <rect width="200" height="200" rx="28" fill="#151518"/>
  ${body}
</svg>
`;
}

mkdirSync(OUT, { recursive: true });
const written = [];
for (const [slug, { p, eq }] of Object.entries(POSES)) {
  const body = `${eq}\n  ${figure(p)}`;
  writeFileSync(join(OUT, `${slug}.svg`), svg(body, slug));
  written.push(`${slug}.svg`);
}
for (const [group, muscles] of Object.entries(GROUP_MUSCLES)) {
  writeFileSync(join(OUT, `group-${group}.svg`), svg(`${BODY_PARTS}\n  ${muscles}`, group));
  written.push(`group-${group}.svg`);
}
writeFileSync(join(OUT, 'manifest.json'), JSON.stringify(written.map((f) => `/exercises/${f}`), null, 2) + '\n');
console.log(`wrote ${written.length} illustrations`);
