/**
 * Bass-focused transient detector.
 *
 * It compares the current low-frequency energy with a short rolling baseline.
 * A beat is only emitted when the energy is clearly above both an absolute
 * silence floor and that baseline, which prevents sustained loud sections and
 * silence from producing continuous triggers.
 */

const HISTORY_SIZE = 48;
const BASE_COOLDOWN_MS = 190;
const PULSE_DECAY = 0.86;

export type BeatResult = {
  beat: boolean;
  strength: number;
  energy: number;
  average: number;
};

export class BeatDetector {
  private readonly history = new Float32Array(HISTORY_SIZE);
  private historyIndex = 0;
  private historyCount = 0;
  private lastBeatAt = -Infinity;
  private pulse = 0;

  private readonly result: BeatResult = {
    beat: false,
    strength: 0,
    energy: 0,
    average: 0
  };

  update(
    bassEnergy: number,
    sensitivity: number,
    nowMs: number
  ): BeatResult {
    const energy = clamp01(bassEnergy);
    const sens = clamp01(sensitivity);

    let baseline = 0;
    if (this.historyCount > 0) {
      for (let i = 0; i < this.historyCount; i++) {
        baseline += this.history[i];
      }
      baseline /= this.historyCount;
    }

    // More sensitivity lowers the multiplier and the absolute gate.
    const multiplier = 1.85 - sens * 0.85;
    const absoluteFloor = 0.085 + (1 - sens) * 0.055;
    const minimumRise = 0.018 + (1 - sens) * 0.022;
    const cooldown = BASE_COOLDOWN_MS - sens * 70;

    const rise = energy - baseline;
    const isBeat =
      this.historyCount >= 4 &&
      energy >= absoluteFloor &&
      rise >= minimumRise &&
      energy >= baseline * multiplier &&
      nowMs - this.lastBeatAt >= cooldown;

    if (isBeat) {
      this.lastBeatAt = nowMs;
      this.pulse = Math.max(
        0.45,
        Math.min(1, rise / Math.max(0.05, baseline))
      );
    } else {
      this.pulse *= PULSE_DECAY;
      if (this.pulse < 0.001) this.pulse = 0;
    }

    this.history[this.historyIndex] = energy;
    this.historyIndex = (this.historyIndex + 1) % HISTORY_SIZE;
    if (this.historyCount < HISTORY_SIZE) this.historyCount += 1;

    this.result.beat = isBeat;
    this.result.strength = isBeat ? this.pulse : 0;
    this.result.energy = energy;
    this.result.average = baseline;

    return this.result;
  }

  reset() {
    this.history.fill(0);
    this.historyIndex = 0;
    this.historyCount = 0;
    this.lastBeatAt = -Infinity;
    this.pulse = 0;
    this.result.beat = false;
    this.result.strength = 0;
    this.result.energy = 0;
    this.result.average = 0;
  }

  get pulseEnergy() {
    return this.pulse;
  }
}

const clamp01 = (value: number) =>
  Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
