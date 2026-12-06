import type { AudioAnalysisFrame } from './audioAnalysis';
import type {
  PresetContext,
  PresetModule,
  StudioColors,
} from './presets/types';

const clamp01 = (value: number) => Math.max(0, Math.min(1, value));

/**
 * Single requestAnimationFrame renderer for Visualizer Studio.
 *
 * - Owns one RAF loop; never spawns duplicates.
 * - DPR-aware canvas sizing capped at 2x for performance.
 * - Reuses a mutable PresetContext and stable callbacks.
 * - Reads the latest shared AudioAnalysisFrame; no extra audio listeners.
 */
export class VisualizerRenderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly context: PresetContext;

  private rafId = 0;
  private running = false;
  private lastTime = 0;

  private width = 0;
  private height = 0;
  private dpr = 1;

  private frame: AudioAnalysisFrame = emptyFrame();
  private presets: PresetModule[] = [];
  private activePresetIndex = 0;
  private transitionAlpha = 1;

  private colors: StudioColors = {
    primary: '#A855F7',
    secondary: '#6D28D9',
    glow: '#C084FC',
    highlight: '#E9D5FF',
    surface: '#18181F',
    primaryHue: 285,
    secondaryHue: 270,
    glowHue: 285,
  };

  private sensitivity = 0.55;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    this.ctx = ctx;
    this.dpr = Math.min(2, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);

    this.context = {
      ctx,
      canvas,
      width: 0,
      height: 0,
      dt: 0,
      time: 0,
      frame: this.frame,
      colors: this.colors,
      alpha: 1,
      quality: 1,
      sampleBin: this.sampleBin,
      fade: this.fade,
    };

    this.resize();
  }

  resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    this.width = Math.max(1, rect.width);
    this.height = Math.max(1, rect.height);
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.context.width = this.width;
    this.context.height = this.height;
  }

  setPresets(modules: PresetModule[]): void {
    this.presets = modules;
    if (this.activePresetIndex >= this.presets.length) this.activePresetIndex = 0;
  }

  setActivePreset(index: number): void {
    const next = clampIndex(index, this.presets.length);
    if (next === this.activePresetIndex) return;
    this.presets[this.activePresetIndex]?.reset?.();
    this.activePresetIndex = next;
    this.transitionAlpha = 0;
  }

  setColors(colors: StudioColors): void {
    this.colors = colors;
    this.context.colors = colors;
  }

  setSensitivity(value: number): void {
    this.sensitivity = clamp01(value);
  }

  get sensitivityValue(): number {
    return this.sensitivity;
  }

  updateFrame(frame: AudioAnalysisFrame): void {
    this.frame = frame;
    this.context.frame = frame;
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.lastTime = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  stop(): void {
    this.running = false;
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.rafId = 0;
  }

  destroy(): void {
    this.stop();
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  private readonly loop = (now: number): void => {
    if (!this.running) return;

    const dt = Math.min(0.05, Math.max(0, (now - this.lastTime) / 1000));
    this.lastTime = now;

    if (this.transitionAlpha < 1) {
      this.transitionAlpha = Math.min(1, this.transitionAlpha + dt / 0.3);
    }

    const ctx = this.context.ctx;
    this.context.dt = dt;
    this.context.time = now / 1000;
    this.context.alpha = this.transitionAlpha;

    // Keep global alpha safe for every preset.
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';

    const active = this.presets[this.activePresetIndex];
    active?.draw(this.context);

    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';

    this.rafId = requestAnimationFrame(this.loop);
  };

  private readonly sampleBin = (position: number): number => {
    const bins = this.frame.bins;
    const count = this.frame.binCount;
    if (!count || !bins.length) return 0;

    const clamped = clamp01(position);
    const index = clamped * (count - 1);
    const low = Math.floor(index);
    const high = Math.ceil(index);
    if (low === high) return bins[low] ?? 0;

    const t = index - low;
    return (bins[low] ?? 0) * (1 - t) + (bins[high] ?? 0) * t;
  };

  private readonly fade = (strength = 1): void => {
    const alpha = clamp01(strength);
    const ctx = this.context.ctx;
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = alpha;
    ctx.fillStyle = '#09090D';
    ctx.fillRect(0, 0, this.context.width, this.context.height);
    ctx.restore();
  };
}

function clampIndex(index: number, length: number): number {
  if (!length) return 0;
  return Math.max(0, Math.min(length - 1, Math.round(index)));
}

function emptyFrame(): AudioAnalysisFrame {
  return {
    bands: { subBass: 0, bass: 0, mid: 0, high: 0 },
    bins: new Float32Array(0),
    binCount: 0,
    binWidthHz: 0,
    sampleRate: 0,
    overall: 0,
    bassEnergy: 0,
    bassAverage: 0,
    beat: false,
    beatStrength: 0,
    beatEnergy: 0,
    active: false,
  };
}

export default VisualizerRenderer;
