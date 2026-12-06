export type Tab = 'Home' | 'Library' | 'Effects' | 'Visuals' | 'Palette' | 'Settings';

export type Song = {
  id: number;
  title: string;
  artist: string;
  album: string;
  duration: number;
  uri: string;
};

export type PlayerState = {
  uri: string;
  playing: boolean;
  position: number;
  duration: number;
};

export type PlaybackErrorEvent = {
  message?: string;
  uri?: string;
  what?: number;
  extra?: number;
};

export type PluginListenerHandle = {
  remove: () => Promise<void>;
};

export type AudioFftEvent = {
  levels: number[];
  bins?: number[];
  fftSize?: number;
  binCount?: number;
  binWidthHz?: number;
  samplingRate: number;
  captureSize?: number;
};

export interface AudixAudioPlugin {
  listSongs(): Promise<{ songs: Song[] }>;
  play(options: {
    uri: string;
    speed?: number;
    pitch?: number;
  }): Promise<{ playing: boolean; duration: number }>;
  pause(): Promise<{ playing: boolean }>;
  resume(): Promise<{ playing: boolean }>;
  seek(options: { position: number }): Promise<void>;
  setSpeed(options: { speed: number }): Promise<void>;
  setPitch(options: { pitch: number }): Promise<void>;

  setVolume(options: { left?: number; right?: number; volume?: number }): Promise<void>;
  getVolume(): Promise<{ left: number; right: number; volume: number }>;

  setEffect(options: { effect: string }): Promise<{
    effect: string;
    applied?: boolean;
    equalizerAvailable: boolean;
    bassBoostAvailable: boolean;
    reverbAvailable: boolean;
    reason?: string;
  }>;

  setEqualizer(options: { levels: number[] }): Promise<void>;
  getEqualizerInfo(): Promise<{
    available: boolean;
    bands: number;
    minLevel: number;
    maxLevel: number;
    centerFrequencies: number[];
    bandFreqRanges: Array<[number, number]>;
  }>;

  startVisualizer(): Promise<{
    active: boolean;
    captureSize: number;
    fftSize?: number;
    binCount?: number;
    samplingRate?: number;
  }>;

  stopVisualizer(): Promise<void>;

  addListener(
    eventName: 'audioFft',
    listenerFunc: (data: AudioFftEvent) => void
  ): Promise<PluginListenerHandle>;

  addListener(
    eventName: 'playbackCompleted',
    listenerFunc: (data: { uri?: string }) => void
  ): Promise<PluginListenerHandle>;

  addListener(
    eventName: 'playbackError',
    listenerFunc: (data: PlaybackErrorEvent) => void
  ): Promise<PluginListenerHandle>;

  stop(): Promise<void>;
  getPlaybackState(): Promise<PlayerState>;
}

export type PaletteColors = [string, string, string, string, string];

export type SavedPalette = {
  id: string;
  name: string;
  colors: PaletteColors;
  builtIn?: boolean;
};

export type HslColor = {
  h: number; // 0..360
  s: number; // 0..100
  l: number; // 0..100
};
