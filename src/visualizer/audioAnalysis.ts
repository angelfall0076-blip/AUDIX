import type { AudioFftEvent } from '../types/audix';
import { BeatDetector } from './beatDetector';

/**
 * Shared real-audio analysis used by both Now Playing and Visualizer Studio.
 *
 * The native plugin emits normalised linear FFT magnitudes plus the actual
 * sample rate / FFT size. This module maps those bins to real frequency
 * ranges, smooths them, and derives bass energy and beat pulses. No audio is
 * captured here; it only consumes the existing AUDIX `audioFft` event.
 */

export const FREQUENCY_BAND_RANGES = [
  { key: 'subBass', minHz: 20, maxHz: 60 },
  { key: 'bass', minHz: 60, maxHz: 250 },
  { key: 'mid', minHz: 250, maxHz: 4000 },
  { key: 'high', minHz: 4000, maxHz: Infinity }
] as const;

export type FrequencyBandKey = (typeof FREQUENCY_BAND_RANGES)[number]['key'];

export type FrequencyBands = Record<FrequencyBandKey, number>;

export type AudioAnalysisFrame = {
  bands: FrequencyBands;
  bins: Float32Array;
  binCount: number;
  binWidthHz: number;
  sampleRate: number;
  overall: number;
  bassEnergy: number;
  bassAverage: number;
  beat: boolean;
  beatStrength: number;
  /** Decaying pulse energy for smooth glow after a transient. */
  beatEnergy: number;
  active: boolean;
};

const BIN_ATTACK = 0.42;
const BIN_RELEASE = 0.12;
const BAND_SMOOTHING = 0.28;

export class AudioAnalyzer {
  private smoothedBins = new Float32Array(0);
  private readonly bandValues = new Float32Array(FREQUENCY_BAND_RANGES.length);
  private readonly beatDetector = new BeatDetector();

  readonly frame: AudioAnalysisFrame = {
    bands: { subBass: 0, bass: 0, mid: 0, high: 0 },
    bins: this.smoothedBins,
    binCount: 0,
    binWidthHz: 0,
    sampleRate: 0,
    overall: 0,
    bassEnergy: 0,
    bassAverage: 0,
    beat: false,
    beatStrength: 0,
    beatEnergy: 0,
    active: false
  };

  update(event: AudioFftEvent | null | undefined, sensitivity: number): AudioAnalysisFrame {
    const sens = clamp01(sensitivity);

    if (!event) {
      this.reset();
      return this.frame;
    }

    const sampleRate = positive(event.samplingRate);
    const rawBins = Array.isArray(event.bins) ? event.bins : null;

    const eventBinCount = positive(event.binCount);
    const eventFftSize = positive(event.fftSize);
    const eventBinWidth = positive(event.binWidthHz);

    let binCount = rawBins ? rawBins.length : eventBinCount;
    if (!binCount && eventFftSize) binCount = Math.floor(eventFftSize / 2);

    const fftSize = eventFftSize || binCount * 2;
    const binWidthHz =
      eventBinWidth || (sampleRate > 0 && fftSize > 0 ? sampleRate / fftSize : 0);

    if (sampleRate <= 0 || binCount < 2 || binWidthHz <= 0) {
      this.reset();
      return this.frame;
    }

    if (this.smoothedBins.length !== binCount) {
      this.smoothedBins = new Float32Array(binCount);
      this.frame.bins = this.smoothedBins;
      this.bandValues.fill(0);
      this.beatDetector.reset();
    }

    const levels = Array.isArray(event.levels) ? event.levels : null;

    for (let i = 0; i < binCount; i++) {
      const raw = rawBins
        ? Number(rawBins[i] ?? 0)
        : fallbackFromDisplayLevels(i, binCount, binWidthHz, levels, sampleRate);

      const magnitude = normalizedMagnitude(raw);
      const previous = this.smoothedBins[i];
      const coefficient = magnitude > previous ? BIN_ATTACK : BIN_RELEASE;

      this.smoothedBins[i] = previous + (magnitude - previous) * coefficient;
    }

    // A little user-controlled gain keeps quiet tracks expressive without
    // turning silence into false beats.
    const gain = 1.15 + sens * 1.55;

    for (let bandIndex = 0; bandIndex < FREQUENCY_BAND_RANGES.length; bandIndex++) {
      const range = FREQUENCY_BAND_RANGES[bandIndex];
      const start = Math.max(1, Math.ceil(range.minHz / binWidthHz));
      const end = Math.min(
        binCount - 1,
        range.maxHz === Infinity
          ? binCount - 1
          : Math.floor(range.maxHz / binWidthHz)
      );

      let target = 0;

      if (end >= start) {
        let squaredSum = 0;
        let count = 0;

        for (let bin = start; bin <= end; bin++) {
          const value = this.smoothedBins[bin];
          squaredSum += value * value;
          count++;
        }

        if (count > 0) {
          target = clamp01(Math.sqrt(squaredSum / count) * gain);
        }
      }

      this.bandValues[bandIndex] +=
        (target - this.bandValues[bandIndex]) * BAND_SMOOTHING;
    }

    const subBass = this.bandValues[0];
    const bass = this.bandValues[1];
    const mid = this.bandValues[2];
    const high = this.bandValues[3];

    this.frame.bands.subBass = subBass;
    this.frame.bands.bass = bass;
    this.frame.bands.mid = mid;
    this.frame.bands.high = high;

    this.frame.overall = clamp01(
      subBass * 0.2 + bass * 0.25 + mid * 0.35 + high * 0.2
    );
    this.frame.bassEnergy = clamp01(
      (subBass * 0.35 + bass * 0.65) * (1 + sens * 0.25)
    );

    const nowMs = getNowMs();
    const beat = this.beatDetector.update(this.frame.bassEnergy, sens, nowMs);

    this.frame.bassAverage = beat.average;
    this.frame.beat = beat.beat;
    this.frame.beatStrength = beat.strength;
    this.frame.beatEnergy = this.beatDetector.pulseEnergy;
    this.frame.binCount = binCount;
    this.frame.binWidthHz = binWidthHz;
    this.frame.sampleRate = sampleRate;
    this.frame.active = this.frame.overall > 0.008 || this.frame.bassEnergy > 0.012;

    return this.frame;
  }

  reset() {
    this.smoothedBins.fill(0);
    this.bandValues.fill(0);
    this.beatDetector.reset();

    this.frame.bins = this.smoothedBins;
    this.frame.binCount = 0;
    this.frame.binWidthHz = 0;
    this.frame.sampleRate = 0;
    this.frame.bands.subBass = 0;
    this.frame.bands.bass = 0;
    this.frame.bands.mid = 0;
    this.frame.bands.high = 0;
    this.frame.overall = 0;
    this.frame.bassEnergy = 0;
    this.frame.bassAverage = 0;
    this.frame.beat = false;
    this.frame.beatStrength = 0;
    this.frame.beatEnergy = 0;
    this.frame.active = false;
  }
}

/**
 * Legacy fallback for events without raw bins. Native now supplies bins, but
 * older cached plugins may only send the 48 log-spaced display levels.
 */
const fallbackFromDisplayLevels = (
  binIndex: number,
  binCount: number,
  binWidthHz: number,
  levels: number[] | null,
  sampleRate: number
): number => {
  if (!levels || levels.length === 0) return 0;

  const nyquist = sampleRate / 2;
  const minHz = Math.min(40, nyquist / 2);
  const hz = Math.max(minHz, binIndex * binWidthHz);
  const ratio = Math.max(1.000001, nyquist / minHz);
  const position = Math.log(hz / minHz) / Math.log(ratio);
  const levelIndex = Math.max(
    0,
    Math.min(levels.length - 1, Math.floor(position * levels.length))
  );

  const display = Number(levels[levelIndex]);
  return normalizedMagnitude(display / 100) * Math.min(1, 48 / Math.max(1, binCount));
};

const normalizedMagnitude = (value: number) =>
  Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;

const positive = (value: number | undefined): number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;

const clamp01 = (value: number) =>
  Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;

const getNowMs = () =>
  typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
