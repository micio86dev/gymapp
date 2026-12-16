import { describe, expect, it } from 'vitest';
import { REST_TONE, restTonePulses } from './rest-tone';

describe('end-of-rest tone', () => {
  it('plays five pulses that do not overlap and finish within three seconds', () => {
    const pulses = restTonePulses();
    expect(pulses).toHaveLength(5);
    for (let i = 1; i < pulses.length; i++) {
      expect(pulses[i].startS).toBeGreaterThanOrEqual(pulses[i - 1].startS + pulses[i - 1].durationS);
    }
    const last = pulses[pulses.length - 1];
    expect(last.startS + last.durationS).toBeLessThanOrEqual(3);
  });

  it('stays at full scale or below (louder than before, never clipped above 1.0)', () => {
    expect(REST_TONE.peak).toBeLessThanOrEqual(1);
    expect(REST_TONE.peak).toBeGreaterThan(0.4);
  });

  it('uses a frequency in the 2-4 kHz band the ear hears best over noise', () => {
    expect(REST_TONE.frequencyHz).toBeGreaterThanOrEqual(2000);
    expect(REST_TONE.frequencyHz).toBeLessThanOrEqual(4000);
  });
});
