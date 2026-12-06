import { useMemo, useRef } from 'react';
import {
  AudioWaveform,
  Disc3,
  Maximize2,
  Pause,
  Play,
  SkipBack,
  SkipForward
} from 'lucide-react';
import { getContrastText, hexToRgba } from '../palette/paletteStore';
import type { PaletteColors, Song } from '../types/audix';
import type { AudioAnalysisFrame } from '../visualizer/audioAnalysis';
import HolographicDancer from './HolographicDancer';

type NowPlayingViewProps = {
  current: Song | null;
  playing: boolean;
  position: number;
  duration: number;
  fftLevels: number[];
  activeColors: PaletteColors;
  visualizerMessage: string;
  canRetryVisualizer: boolean;
  onRetryVisualizer: () => void;
  onTogglePlayback: () => void;
  onPrevious: () => void;
  onNext: () => void;
  onSeek: (positionMs: number) => void;
  formatTime: (ms: number) => string;
  onOpenStudio?: () => void;
  analysisFrame?: AudioAnalysisFrame;
};

const RING_VIEWBOX = 280;
const RING_CENTER = RING_VIEWBOX / 2;
const PROGRESS_RADIUS = 124;
const PROGRESS_CIRCUMFERENCE = 2 * Math.PI * PROGRESS_RADIUS;
const RADIAL_BAR_COUNT = 48;
const WAVEFORM_BAR_COUNT = 48;

export default function NowPlayingView({
  current,
  playing,
  position,
  duration,
  fftLevels,
  activeColors,
  visualizerMessage,
  canRetryVisualizer,
  onRetryVisualizer,
  onTogglePlayback,
  onPrevious,
  onNext,
  onSeek,
  formatTime,
  onOpenStudio,
  analysisFrame
}: NowPlayingViewProps) {
  const ringRef = useRef<SVGSVGElement | null>(null);
  const draggingRingRef = useRef<boolean>(false);

  const [primary, secondary, glow, highlight, surface] = activeColors;

  const progress = useMemo(() => {
    if (!duration || duration <= 0) return 0;
    return Math.min(1, Math.max(0, position / duration));
  }, [position, duration]);

  // Average & bass FFT energy derived purely from real audioFft samples (0 when inactive).
  const { bassEnergy, avgEnergy } = useMemo(() => {
    if (!fftLevels.length) return { bassEnergy: 0, avgEnergy: 0 };
    let bassSum = 0;
    const bassBins = Math.min(8, fftLevels.length);
    for (let i = 0; i < bassBins; i++) {
      bassSum += fftLevels[i] ?? 0;
    }
    let totalSum = 0;
    for (let i = 0; i < fftLevels.length; i++) {
      totalSum += fftLevels[i] ?? 0;
    }
    return {
      bassEnergy: bassBins ? bassSum / (bassBins * 100) : 0,
      avgEnergy: totalSum / (fftLevels.length * 100)
    };
  }, [fftLevels]);

  const hasLiveFft = avgEnergy > 0.005;

  // Map real FFT bins cleanly across radial and waveform bars.
  const radialBars = useMemo(() => {
    return Array.from({ length: RADIAL_BAR_COUNT }, (_, i) => {
      const binIndex = Math.min(
        fftLevels.length - 1,
        Math.floor((i * Math.max(1, fftLevels.length)) / RADIAL_BAR_COUNT)
      );
      const level = Math.max(0, Math.min(100, fftLevels[binIndex] ?? 0));
      const angleDeg = (i / RADIAL_BAR_COUNT) * 360 - 90;
      const angleRad = (angleDeg * Math.PI) / 180;
      const innerR = 92;
      const outerR = innerR + 2.5 + (level / 100) * 20;

      return {
        x1: RING_CENTER + Math.cos(angleRad) * innerR,
        y1: RING_CENTER + Math.sin(angleRad) * innerR,
        x2: RING_CENTER + Math.cos(angleRad) * outerR,
        y2: RING_CENTER + Math.sin(angleRad) * outerR,
        level
      };
    });
  }, [fftLevels]);

  // Symmetrical FFT waveform (lows concentrated toward edges/center cleanly)
  const waveformBars = useMemo(() => {
    const half = WAVEFORM_BAR_COUNT / 2;
    return Array.from({ length: WAVEFORM_BAR_COUNT }, (_, i) => {
      const distanceFromCenter = Math.abs(i - (half - 0.5)) / half;
      const binIndex = Math.min(
        fftLevels.length - 1,
        Math.floor(distanceFromCenter * Math.max(1, fftLevels.length - 1))
      );
      const level = Math.max(0, Math.min(100, fftLevels[binIndex] ?? 0));
      return level;
    });
  }, [fftLevels]);

  const progressDashOffset = PROGRESS_CIRCUMFERENCE * (1 - progress);
  const thumbAngleRad = (progress * 2 * Math.PI) - Math.PI / 2;
  const thumbX = RING_CENTER + Math.cos(thumbAngleRad) * PROGRESS_RADIUS;
  const thumbY = RING_CENTER + Math.sin(thumbAngleRad) * PROGRESS_RADIUS;

  const seekFromPointer = (clientX: number, clientY: number) => {
    if (!current || !duration || duration <= 0) return;
    const svg = ringRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    // Angle clockwise from 12 o'clock (-90 deg)
    let angle = Math.atan2(clientY - cy, clientX - cx) + Math.PI / 2;
    if (angle < 0) angle += 2 * Math.PI;
    const ratio = Math.min(1, Math.max(0, angle / (2 * Math.PI)));
    onSeek(Math.round(ratio * duration));
  };

  const artistBadgeText = getContrastText(primary);
  const playBtnText = getContrastText(secondary);

  return (
    <section
      className="now-stage"
      style={{
        background: `radial-gradient(circle at 50% 42%, ${hexToRgba(surface, 0.72)} 0%, #101116 58%, #0b0c10 100%)`
      }}
    >
      {/* Top Track Title + Accent Artist Pill */}
      <div className="now-header">
        <div className="now-top-row">
          <span className="now-label">NOW PLAYING</span>
        </div>

        <h2 className="now-title-frame">
          {current?.title ?? 'No track selected'}
        </h2>

        <span
          className="now-artist-pill"
          style={{
            background: `linear-gradient(135deg, ${primary}, ${secondary})`,
            color: artistBadgeText,
            boxShadow: `0 6px 22px ${hexToRgba(primary, 0.36)}`
          }}
        >
          {current?.artist || 'Choose music from your device'}
        </span>

        <div className="now-emblem" style={{ color: highlight }}>
          <AudioWaveform size={17} />
        </div>

        <div
          className="now-time-pill"
          style={{
            background: hexToRgba(secondary, 0.88),
            borderColor: hexToRgba(glow, 0.4),
            color: getContrastText(secondary)
          }}
        >
          {formatTime(position)} | {formatTime(duration)}
        </div>
      </div>

      {/* Circular Artwork + Circular FFT Visualizer + Circular Progress Arc */}
      <div className="circular-stage">
        <svg
          ref={ringRef}
          className="circular-svg"
          viewBox={`0 0 ${RING_VIEWBOX} ${RING_VIEWBOX}`}
          role="slider"
          aria-label="Circular playback progress"
          aria-valuemin={0}
          aria-valuemax={Math.max(duration, 0)}
          aria-valuenow={Math.min(position, duration || 0)}
          onPointerDown={e => {
            if (!current || duration <= 0) return;
            draggingRingRef.current = true;
            e.currentTarget.setPointerCapture(e.pointerId);
            seekFromPointer(e.clientX, e.clientY);
          }}
          onPointerMove={e => {
            if (draggingRingRef.current) {
              seekFromPointer(e.clientX, e.clientY);
            }
          }}
          onPointerUp={e => {
            draggingRingRef.current = false;
            if (e.currentTarget.hasPointerCapture(e.pointerId)) {
              e.currentTarget.releasePointerCapture(e.pointerId);
            }
          }}
          onPointerCancel={() => {
            draggingRingRef.current = false;
          }}
        >
          <defs>
            <radialGradient id="audixHalo" cx="50%" cy="50%" r="50%">
              <stop offset="55%" stopColor={hexToRgba(primary, 0)} />
              <stop
                offset="84%"
                stopColor={hexToRgba(
                  glow,
                  hasLiveFft ? 0.14 + bassEnergy * 0.42 : 0.08
                )}
              />
              <stop offset="100%" stopColor={hexToRgba(primary, 0)} />
            </radialGradient>

            <linearGradient id="audixArcGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor={highlight} />
              <stop offset="55%" stopColor={primary} />
              <stop offset="100%" stopColor={secondary} />
            </linearGradient>
          </defs>

          {/* Subtle audio-reactive ambient halo */}
          <circle
            cx={RING_CENTER}
            cy={RING_CENTER}
            r={126}
            fill="url(#audixHalo)"
          />

          {/* Outer playback progress track */}
          <circle
            cx={RING_CENTER}
            cy={RING_CENTER}
            r={PROGRESS_RADIUS}
            fill="none"
            stroke="rgba(255,255,255,0.09)"
            strokeWidth={3.5}
          />

          {/* Active circular progress arc */}
          <circle
            cx={RING_CENTER}
            cy={RING_CENTER}
            r={PROGRESS_RADIUS}
            fill="none"
            stroke="url(#audixArcGrad)"
            strokeWidth={4}
            strokeLinecap="round"
            strokeDasharray={PROGRESS_CIRCUMFERENCE}
            strokeDashoffset={progressDashOffset}
            transform={`rotate(-90 ${RING_CENTER} ${RING_CENTER})`}
            style={{
              filter: `drop-shadow(0 0 8px ${hexToRgba(glow, 0.65)})`
            }}
          />

          {/* Draggable progress thumb dot */}
          <circle
            cx={thumbX}
            cy={thumbY}
            r={current ? 6.5 : 4.5}
            fill={highlight}
            stroke={primary}
            strokeWidth={2.5}
            style={{
              filter: `drop-shadow(0 0 8px ${glow})`
            }}
          />

          {/* Real FFT Radial Visualizer Bars around Artwork */}
          {radialBars.map((bar, idx) => (
            <line
              key={idx}
              x1={bar.x1}
              y1={bar.y1}
              x2={bar.x2}
              y2={bar.y2}
              stroke={bar.level > 45 ? highlight : glow}
              strokeOpacity={hasLiveFft ? 0.35 + (bar.level / 100) * 0.65 : 0.2}
              strokeWidth={2.4}
              strokeLinecap="round"
              style={
                bar.level > 25
                  ? { filter: `drop-shadow(0 0 5px ${hexToRgba(glow, 0.7)})` }
                  : undefined
              }
            />
          ))}
        </svg>

        {/* Large Circular Album Artwork */}
        <div
          className="circular-art"
          style={{
            background: `
              radial-gradient(circle at 38% 35%, ${hexToRgba(highlight, 0.72)}, transparent 45%),
              conic-gradient(from 40deg, ${surface}, ${primary}, ${highlight}, ${secondary}, ${surface})
            `,
            boxShadow: `
              0 0 ${hasLiveFft ? Math.round(24 + bassEnergy * 34) : 18}px ${hexToRgba(glow, hasLiveFft ? 0.28 + bassEnergy * 0.42 : 0.18)},
              inset 0 0 28px rgba(0, 0, 0, 0.55)
            `,
            borderColor: hexToRgba(glow, 0.35)
          }}
        >
          <div className="circular-art-core">
            <Disc3
              size={38}
              className={playing ? 'disc-spin' : ''}
              style={{ color: highlight }}
            />
          </div>
        </div>
      </div>

      {/* Music-Reactive Symmetrical Waveform (driven purely by audioFft) */}
      <div className="reactive-waveform" aria-label="Live audio waveform">
        {waveformBars.map((level, idx) => {
          const heightPct = hasLiveFft ? Math.max(6, level) : 5;
          return (
            <span
              key={idx}
              className="wave-bar"
              style={{
                height: `${heightPct}%`,
                background:
                  level > 55
                    ? `linear-gradient(180deg, ${highlight}, #ffffff, ${highlight})`
                    : level > 15
                      ? `linear-gradient(180deg, ${glow}, rgba(255,255,255,0.88), ${glow})`
                      : 'rgba(255, 255, 255, 0.28)',
                boxShadow:
                  level > 45
                    ? `0 0 8px ${hexToRgba(glow, 0.55)}`
                    : undefined
              }}
            />
          );
        })}
      </div>

      {/* Transport Controls: Previous, Glowing Play/Pause, Next */}
      <div className="now-transport">
        <button
          className="circle-transport-btn"
          onClick={onPrevious}
          aria-label="Previous"
        >
          <SkipBack size={18} />
        </button>

        <button
          className="circle-play-btn"
          onClick={onTogglePlayback}
          aria-label={playing ? 'Pause' : 'Play'}
          style={{
            background: `linear-gradient(145deg, ${primary}, ${secondary})`,
            color: playBtnText,
            boxShadow: `0 10px 30px ${hexToRgba(primary, 0.48)}, inset 0 1px 1px rgba(255,255,255,0.28)`
          }}
        >
          <HolographicDancer
            playing={playing}
            hasSong={!!current}
            activeColors={activeColors}
            frame={analysisFrame}
            fftLevels={fftLevels}
          />
          <span className="play-pause-glyph" aria-hidden="true">
            {playing ? <Pause size={14} fill="currentColor" /> : <Play size={14} fill="currentColor" />}
          </span>
        </button>

        <button
          className="circle-transport-btn"
          onClick={onNext}
          aria-label="Next"
        >
          <SkipForward size={18} />
        </button>
      </div>

      <div className="now-status-row">
        <small>
          {current
            ? playing
              ? hasLiveFft
                ? 'LIVE AUDIO FFT ACTIVE'
                : visualizerMessage
              : 'Playback paused'
            : 'Tap Play or open Library to pick a track.'}
        </small>

        {canRetryVisualizer && (
          <button className="text-btn" onClick={onRetryVisualizer}>
            ENABLE LIVE FFT
          </button>
        )}

        {onOpenStudio && (
          <button className="studio-open-btn" onClick={onOpenStudio}>
            <Maximize2 size={14} /> Visualizer Studio
          </button>
        )}
      </div>
    </section>
  );
}
