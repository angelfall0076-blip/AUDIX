import type { AudioAnalysisFrame } from '../audioAnalysis';

export type VisualizerPresetId =
  | 'warp'
  | 'kaleidoscope'
  | 'spectrum'
  | 'galaxy';

export type StudioColors = {
  primary: string;
  secondary: string;
  glow: string;
  highlight: string;
  surface: string;
  primaryHue: number;
  secondaryHue: number;
  glowHue: number;
};

export type PresetContext = {
  ctx: CanvasRenderingContext2D;
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
  dt: number;
  time: number;
  frame: AudioAnalysisFrame;
  colors: StudioColors;
  /** Fade-in factor after a preset change (0..1). */
  alpha: number;
  /** Adaptive performance budget (0..1). */
  quality: number;
  /** Translucent dark wash that prevents burn-in. */
  fade: (strength?: number) => void;
  /** Logarithmic spectrum sample at position 0..1 (bass → highs). */
  sampleBin: (position: number) => number;
};

export type PresetModule = {
  id: VisualizerPresetId;
  label: string;
  draw: (context: PresetContext) => void;
  reset?: () => void;
};
