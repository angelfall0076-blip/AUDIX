import { useRef } from 'react';
import { Volume2, VolumeX } from 'lucide-react';

type Props = {
  volume: number;
  onVolumeChange: (volume: number) => void;
};

const clamp01 = (value: number) => Math.max(0, Math.min(1, value));

export default function MetallicVolumeKnob({ volume, onVolumeChange }: Props) {
  const knobRef = useRef<HTMLDivElement>(null);
  const lastNonZeroRef = useRef(volume > 0 ? volume : 0.75);
  const dragRef = useRef<{ pointerId: number } | null>(null);

  if (volume > 0) lastNonZeroRef.current = volume;

  const angle = -135 + volume * 270;

  const setFromPointer = (clientX: number, clientY: number) => {
    const rect = knobRef.current?.getBoundingClientRect();
    if (!rect) return;

    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let a = (Math.atan2(clientY - cy, clientX - cx) * 180) / Math.PI;
    if (a < -135) a += 360;
    const value = clamp01((a + 135) / 270);
    onVolumeChange(value);
  };

  return (
    <section className="volume-knob-card" aria-label="Master volume">
      <div className="volume-knob-head">
        <span>MASTER</span>
        <strong>{Math.round(volume * 100)}%</strong>
      </div>

      <div
        ref={knobRef}
        className="volume-knob"
        role="slider"
        tabIndex={0}
        aria-label="Master volume"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(volume * 100)}
        onPointerDown={event => {
          dragRef.current = { pointerId: event.pointerId };
          event.currentTarget.setPointerCapture(event.pointerId);
          setFromPointer(event.clientX, event.clientY);
        }}
        onPointerMove={event => {
          if (dragRef.current?.pointerId === event.pointerId) {
            setFromPointer(event.clientX, event.clientY);
          }
        }}
        onPointerUp={event => {
          dragRef.current = null;
          if (event.currentTarget.hasPointerCapture(event.pointerId)) {
            event.currentTarget.releasePointerCapture(event.pointerId);
          }
        }}
        onPointerCancel={() => { dragRef.current = null; }}
        onKeyDown={event => {
          if (event.key === 'ArrowUp' || event.key === 'ArrowRight') {
            event.preventDefault();
            onVolumeChange(clamp01(volume + 0.02));
          } else if (event.key === 'ArrowDown' || event.key === 'ArrowLeft') {
            event.preventDefault();
            onVolumeChange(clamp01(volume - 0.02));
          } else if (event.key === 'Home') {
            event.preventDefault();
            onVolumeChange(0);
          } else if (event.key === 'End') {
            event.preventDefault();
            onVolumeChange(1);
          }
        }}
      >
        <div className="volume-knob-ring" aria-hidden="true" />
        <div className="volume-knob-face" aria-hidden="true" />
        <div className="volume-knob-indicator" style={{ transform: `translate(-50%, -100%) rotate(${angle}deg)` }} aria-hidden="true" />
      </div>

      <button
        className="volume-mute-btn"
        onClick={() => {
          if (volume > 0) {
            lastNonZeroRef.current = volume;
            onVolumeChange(0);
            try { navigator.vibrate?.(8); } catch { /* ignore */ }
          } else {
            onVolumeChange(lastNonZeroRef.current || 0.75);
          }
        }}
        aria-label={volume > 0 ? 'Mute' : 'Unmute'}
      >
        {volume > 0 ? <Volume2 size={16} /> : <VolumeX size={16} />}
        {volume > 0 ? 'MUTE' : 'UNMUTE'}
      </button>
    </section>
  );
}
