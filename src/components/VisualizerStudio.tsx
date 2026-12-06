import { Pause, Play, Maximize2, Minimize2, Settings, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { hexToHsl } from '../palette/paletteStore';
import type { PaletteColors, Song } from '../types/audix';
import type { AudioAnalysisFrame } from '../visualizer/audioAnalysis';
import { VisualizerRenderer } from '../visualizer/renderer';
import { createWarpTunnel } from '../visualizer/presets/warpTunnel';
import { createKaleidoscopeWave } from '../visualizer/presets/kaleidoscopeWave';
import { createClassicSpectrum } from '../visualizer/presets/classicSpectrum';
import { createGalaxyParticles } from '../visualizer/presets/galaxyParticles';
import type { PresetModule, StudioColors } from '../visualizer/presets/types';

type Props = {
  current: Song | null;
  playing: boolean;
  activeColors: PaletteColors;
  frame: AudioAnalysisFrame;
  sensitivity?: number;
  onSensitivityChange?: (value: number) => void;
  onTogglePlayback: () => void;
  onExit: () => void;
};

const PRESETS = ['Warp Tunnel', 'Kaleidoscope Wave', 'Classic Spectrum', 'Galaxy Particles'] as const;

export default function VisualizerStudio({
  current,
  playing,
  activeColors,
  frame,
  sensitivity = 0.55,
  onSensitivityChange,
  onTogglePlayback,
  onExit,
}: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<VisualizerRenderer | null>(null);
  const frameRef = useRef(frame);
  frameRef.current = frame;

  const [hudVisible, setHudVisible] = useState(true);
  const [fullscreen, setFullscreen] = useState(false);
  const [presetIndex, setPresetIndex] = useState(0);
  const [localSensitivity, setLocalSensitivity] = useState(sensitivity);

  const presetModules = useMemo<PresetModule[]>(() => [
    createWarpTunnel(),
    createKaleidoscopeWave(),
    createClassicSpectrum(),
    createGalaxyParticles(),
  ], []);

  const studioColors = useMemo<StudioColors>(() => {
    const [primary, secondary, glow, highlight, surface] = activeColors;
    return {
      primary,
      secondary,
      glow,
      highlight,
      surface,
      primaryHue: hexToHsl(primary).h,
      secondaryHue: hexToHsl(secondary).h,
      glowHue: hexToHsl(glow).h,
    };
  }, [activeColors]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const renderer = new VisualizerRenderer(canvas);
    renderer.setPresets(presetModules);
    renderer.setColors(studioColors);
    renderer.setSensitivity(localSensitivity);
    renderer.updateFrame(frameRef.current);
    renderer.start();
    rendererRef.current = renderer;

    const onResize = () => renderer.resize();
    const onFullscreenChange = () => setFullscreen(Boolean(document.fullscreenElement));
    const onPopState = () => {
      if (document.fullscreenElement) {
        void document.exitFullscreen().catch(() => {});
      } else {
        onExit();
      }
    };

    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    document.addEventListener('fullscreenchange', onFullscreenChange);
    window.addEventListener('popstate', onPopState);

    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      window.removeEventListener('popstate', onPopState);
      renderer.destroy();
      rendererRef.current = null;
    };
    // Mount once; live values are pushed via separate effects.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [presetModules]);

  useEffect(() => { rendererRef.current?.setColors(studioColors); }, [studioColors]);
  useEffect(() => { rendererRef.current?.setSensitivity(localSensitivity); }, [localSensitivity]);
  useEffect(() => { rendererRef.current?.updateFrame(frame); }, [frame]);

  const toggleFullscreen = async () => {
    const root = rootRef.current;
    if (!root) return;

    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (root.requestFullscreen) {
        await root.requestFullscreen();
      }
    } catch {
      // Fullscreen can be blocked by the WebView; keep app state usable.
    }
  };

  return (
    <div ref={rootRef} className="studio-root" role="dialog" aria-modal="true" aria-label="Visualizer Studio">
      <canvas ref={canvasRef} className="studio-canvas" aria-hidden="true" />

      {hudVisible ? (
        <div className="studio-hud">
          <div className="studio-hud-top">
            <div className="studio-title">
              <span>AUDIX</span>
              <strong>{current?.title ?? 'No song'}</strong>
              <small>{current?.artist ?? 'Visualizer Studio'}</small>
            </div>
            <button className="studio-icon-btn" onClick={onExit} aria-label="Exit Visualizer Studio">
              <X size={18} />
            </button>
          </div>

          <div className="studio-controls">
            <button className="studio-icon-btn studio-play" onClick={onTogglePlayback} aria-label={playing ? 'Pause' : 'Play'}>
              {playing ? <Pause size={18} /> : <Play size={18} />}
            </button>

            <div className="studio-presets" role="tablist" aria-label="Preset">
              {PRESETS.map((label, index) => (
                <button
                  key={label}
                  className={index === presetIndex ? 'selected' : ''}
                  onClick={() => { setPresetIndex(index); rendererRef.current?.setActivePreset(index); }}
                  role="tab"
                  aria-selected={index === presetIndex}
                >
                  {label}
                </button>
              ))}
            </div>

            <label className="studio-sensitivity">
              <span>Sensitivity</span>
              <input
                type="range"
                min="0"
                max="1"
                step="0.02"
                value={localSensitivity}
                onChange={event => {
                  const value = Number(event.target.value);
                  setLocalSensitivity(value);
                  onSensitivityChange?.(value);
                }}
              />
              <b>{localSensitivity.toFixed(2)}</b>
            </label>

            <div className="studio-actions">
              <button className="studio-icon-btn" onClick={() => void toggleFullscreen()} aria-label={fullscreen ? 'Exit fullscreen' : 'Fullscreen'}>
                {fullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
              </button>
              <button className="studio-icon-btn" onClick={() => setHudVisible(false)} aria-label="Hide controls">
                <Settings size={16} />
              </button>
            </div>
          </div>
        </div>
      ) : (
        <button className="studio-show-hud" onClick={() => setHudVisible(true)} aria-label="Show controls">
          <Settings size={16} /> Controls
        </button>
      )}
    </div>
  );
}
