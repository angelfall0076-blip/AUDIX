import { useMemo, useState } from 'react';
import { RotateCcw, SlidersHorizontal } from 'lucide-react';

export type ManualEqualizerPreset = {
  name: string;
  values: number[];
};

const BANDS = [
  { key: 'band60', label: '60 Hz', sub: 'Sub-bass' },
  { key: 'band230', label: '230 Hz', sub: 'Bass' },
  { key: 'band910', label: '910 Hz', sub: 'Midrange' },
  { key: 'band3600', label: '3.6 kHz', sub: 'Presence' },
  { key: 'band14k', label: '14 kHz', sub: 'Air' },
] as const;

export const MANUAL_EQ_PRESETS: ManualEqualizerPreset[] = [
  { name: 'Flat', values: [0, 0, 0, 0, 0] },
  { name: 'Bass Boost', values: [6, 4, 1, 0, -1] },
  { name: 'Vocal', values: [-2, 0, 4, 3, 1] },
  { name: 'Treble', values: [-1, 0, 1, 4, 6] },
  { name: 'Rock', values: [4, 2, -1, 2, 4] },
  { name: 'Jazz', values: [3, 1, -1, 2, 3] },
];

const MIN_DB = -12;
const MAX_DB = 12;

type Props = {
  values: number[];
  onChange: (values: number[]) => void;
  onApply: (values: number[]) => void | Promise<void>;
  available: boolean;
  message: string;
  disabled?: boolean;
};

export default function ManualEqualizer({
  values,
  onChange,
  onApply,
  available,
  message,
  disabled = false,
}: Props) {
  const [selectedPreset, setSelectedPreset] = useState('Flat');

  const safeValues = useMemo(() => {
    const result = [0, 0, 0, 0, 0];
    for (let i = 0; i < 5; i++) result[i] = clampDb(values[i] ?? 0);
    return result;
  }, [values]);

  const updateBand = (index: number, next: number) => {
    const copy = safeValues.slice();
    copy[index] = clampDb(next);
    onChange(copy);
    void onApply(copy);
  };

  const applyPreset = (preset: ManualEqualizerPreset) => {
    setSelectedPreset(preset.name);
    const copy = preset.values.slice(0, 5);
    while (copy.length < 5) copy.push(0);
    onChange(copy);
    void onApply(copy);
  };

  const reset = () => applyPreset(MANUAL_EQ_PRESETS[0]);

  return (
    <section className="manual-eq-card" aria-label="Manual five-band equalizer">
      <div className="section-head">
        <span><SlidersHorizontal size={15} /> MANUAL EQUALIZER</span>
        <strong>{safeValues.map(v => `${v > 0 ? '+' : ''}${v}`).join(' / ')} dB</strong>
      </div>

      <div className="eq-presets" role="tablist" aria-label="Equalizer presets">
        {MANUAL_EQ_PRESETS.map(preset => (
          <button
            key={preset.name}
            className={selectedPreset === preset.name ? 'selected' : ''}
            onClick={() => applyPreset(preset)}
            disabled={disabled || !available}
            role="tab"
            aria-selected={selectedPreset === preset.name}
          >
            {preset.name}
          </button>
        ))}
      </div>

      <div className="eq-bands">
        {BANDS.map((band, index) => (
          <label key={band.key} className="eq-band">
            <span className="eq-band-label">{band.label}</span>
            <input
              type="range"
              min={MIN_DB}
              max={MAX_DB}
              step={1}
              value={safeValues[index]}
              disabled={disabled || !available}
              aria-label={`${band.sub} ${band.label}`}
              onChange={event => updateBand(index, Number(event.target.value))}
            />
            <output>{safeValues[index] > 0 ? '+' : ''}{safeValues[index]} dB</output>
          </label>
        ))}
      </div>

      <div className="eq-actions">
        <button className="scan-btn" onClick={reset} disabled={disabled || !available}>
          <RotateCcw size={14} /> RESET
        </button>
      </div>

      <div className={`feature-note ${available ? '' : 'warning'}`} role="status">
        <SlidersHorizontal size={16} />
        <span>
          {available
            ? `${message || 'Android Equalizer connected.'} Frontend dB values are converted to Android millibels and clamped to device range.`
            : message || 'Equalizer is not available on this device.'}
        </span>
      </div>
    </section>
  );
}

const clampDb = (value: number) => Math.max(MIN_DB, Math.min(MAX_DB, Math.round(value)));
