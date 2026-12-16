// End-of-rest tone plan. Pure: no Web Audio, DOM or network access. The client maps these pulses onto an AudioContext.

// The end-of-rest tone must carry over music and gym noise: a square wave around 2.4 kHz (where the ear is most
// sensitive) at full scale, five pulses instead of three. Full scale is the top of Web Audio; the device volume
// is the only limit above it.
export const REST_TONE = { wave: 'square' as const, frequencyHz: 2400, peak: 1 };

export interface TonePulse {
  startS: number;
  durationS: number;
}

export function restTonePulses(count = 5, spacingS = 0.45, durationS = 0.32): TonePulse[] {
  return Array.from({ length: count }, (_, i) => ({ startS: i * spacingS, durationS }));
}
