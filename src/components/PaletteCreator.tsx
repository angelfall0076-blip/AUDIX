import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Disc3,
  Palette,
  Pause,
  Plus,
  Sparkles,
  Trash2
} from 'lucide-react';
import {
  PALETTE_ROLE_LABELS,
  QUICK_SWATCHES,
  clamp,
  derivePaletteFromSingleColor,
  getContrastText,
  hexToHsl,
  hslToHex,
  normalizeHex
} from '../palette/paletteStore';
import type { PaletteColors, SavedPalette } from '../types/audix';

type PaletteCreatorProps = {
  activeColors: PaletteColors;
  activePaletteId: string;
  palettes: SavedPalette[];
  applyToAll: boolean;
  onToggleApplyToAll: (next: boolean) => void;
  onUpdateLiveColors: (colors: PaletteColors, paletteId?: string) => void;
  onSelectPalette: (palette: SavedPalette) => void;
  onSavePalette: (name: string, colors: PaletteColors, editingId?: string) => void;
  onDeletePalette: (id: string) => void;
};

type SubView = 'studio' | 'palettes';

const WHEEL_SIZE = 212;

export default function PaletteCreator({
  activeColors,
  activePaletteId,
  palettes,
  applyToAll,
  onToggleApplyToAll,
  onUpdateLiveColors,
  onSelectPalette,
  onSavePalette,
  onDeletePalette
}: PaletteCreatorProps) {
  const [subView, setSubView] = useState<SubView>('studio');
  const [selectedSlot, setSelectedSlot] = useState<number>(0);
  const [hexDraft, setHexDraft] = useState<string>(activeColors[0]);
  const [paletteName, setPaletteName] = useState<string>('');
  const [editingCustomId, setEditingCustomId] = useState<string | undefined>(
    undefined
  );
  const [statusNote, setStatusNote] = useState<string>('');
  const [hexEditing, setHexEditing] = useState<boolean>(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const draggingWheelRef = useRef<boolean>(false);

  // Apply-to-all always edits the Primary colour, regardless of which role
  // was selected before the toggle was enabled.
  const effectiveSlot = applyToAll ? 0 : selectedSlot;
  const selectedHex = activeColors[effectiveSlot] ?? activeColors[0];
  const hsl = useMemo(() => hexToHsl(selectedHex), [selectedHex]);

  const activeSavedPalette = useMemo(
    () => palettes.find(palette => palette.id === activePaletteId),
    [palettes, activePaletteId]
  );

  const hasUnsavedChanges = useMemo(() => {
    if (!activeSavedPalette) return false;

    return activeColors.some(
      (hex, index) =>
        hex.toUpperCase() !==
        (activeSavedPalette.colors[index] ?? '').toUpperCase()
    );
  }, [activeColors, activeSavedPalette]);

  useEffect(() => {
    if (applyToAll) {
      setSelectedSlot(0);
    }
  }, [applyToAll]);

  useEffect(() => {
    if (!hexEditing) {
      setHexDraft(selectedHex);
    }
  }, [selectedHex, hexEditing]);

  // Draw HSV/HSL radial colour wheel once onto the canvas.
  useEffect(() => {
    if (subView !== 'studio') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const size = WHEEL_SIZE;
    canvas.width = size;
    canvas.height = size;

    const radius = size / 2;
    const image = ctx.createImageData(size, size);
    const data = image.data;

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const dx = x - radius;
        const dy = y - radius;
        const dist = Math.sqrt(dx * dx + dy * dy);
        const offset = (y * size + x) * 4;

        if (dist > radius) {
          data[offset + 3] = 0;
          continue;
        }

        const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
        const hue = (angle + 360) % 360;
        const sat = clamp((dist / radius) * 100, 0, 100);
        // Center smoothly blends toward white (lightness 100 -> 50 at rim)
        const light = 100 - (sat / 100) * 50;
        const hex = hslToHex(hue, sat, light);
        const r = parseInt(hex.slice(1, 3), 16);
        const g = parseInt(hex.slice(3, 5), 16);
        const b = parseInt(hex.slice(5, 7), 16);

        data[offset] = r;
        data[offset + 1] = g;
        data[offset + 2] = b;
        data[offset + 3] = 255;
      }
    }

    ctx.putImageData(image, 0, 0);
  }, [subView]);

  const commitColor = (nextHex: string) => {
    const normalized = normalizeHex(nextHex);
    if (!normalized) return;

    if (applyToAll) {
      // The typed/wheel colour becomes Primary; all other roles derive from it.
      onUpdateLiveColors(derivePaletteFromSingleColor(normalized));
    } else {
      const updated: PaletteColors = [...activeColors] as PaletteColors;
      updated[effectiveSlot] = normalized;
      onUpdateLiveColors(updated);
    }
  };

  const commitHexDraft = () => {
    const normalized = normalizeHex(hexDraft);

    if (normalized) {
      commitColor(normalized);
      setHexDraft(normalized);
    } else {
      setHexDraft(selectedHex);
    }

    setHexEditing(false);
  };

  const updateHsl = (nextH: number, nextS: number, nextL: number) => {
    commitColor(
      hslToHex(
        ((nextH % 360) + 360) % 360,
        clamp(nextS, 0, 100),
        clamp(nextL, 6, 94)
      )
    );
  };

  const pickWheelPoint = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = clientX - cx;
    const dy = clientY - cy;
    const radius = rect.width / 2;
    const dist = Math.min(radius, Math.sqrt(dx * dx + dy * dy));
    const hue = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360;
    const sat = clamp((dist / radius) * 100, 0, 100);
    const light = clamp(100 - (sat / 100) * 50, 12, 92);
    commitColor(hslToHex(hue, sat, light));
  };

  // Selector dot coordinates inside the wheel
  const wheelAngleRad = (hsl.h * Math.PI) / 180;
  const wheelRadiusPct = clamp(hsl.s, 0, 100) / 2; // 0..50% from center
  const markerLeft = 50 + Math.cos(wheelAngleRad) * wheelRadiusPct;
  const markerTop = 50 + Math.sin(wheelAngleRad) * wheelRadiusPct;

  const handleSave = () => {
    const trimmed = paletteName.trim() || `Custom ${palettes.filter(p => !p.builtIn).length + 1}`;
    onSavePalette(trimmed, activeColors, editingCustomId);
    setStatusNote(
      editingCustomId ? `Updated "${trimmed}" and applied.` : `Saved "${trimmed}" and applied.`
    );
    setPaletteName('');
    setEditingCustomId(undefined);
  };

  const startNewPalette = () => {
    setEditingCustomId(undefined);
    setPaletteName('');
    setSelectedSlot(0);
    setStatusNote('Pick colours on the wheel and save your new palette.');
    setSubView('studio');
  };

  return (
    <section className="page-section palette-page">
      <div className="palette-header">
        <div className="page-title compact">
          <span className="eyebrow">CUSTOM THEME STUDIO</span>
          <h1>
            Palette <em>Creator.</em>
          </h1>
          <p>Shape your dark interface and reactive accent glow.</p>
        </div>

        <div className="segmented-pills" role="tablist" aria-label="Palette Creator Views">
          <button
            role="tab"
            aria-selected={subView === 'studio'}
            className={subView === 'studio' ? 'pill-active' : ''}
            onClick={() => setSubView('studio')}
          >
            <Palette size={14} /> Studio
          </button>
          <button
            role="tab"
            aria-selected={subView === 'palettes'}
            className={subView === 'palettes' ? 'pill-active' : ''}
            onClick={() => setSubView('palettes')}
          >
            <Sparkles size={14} /> Saved ({palettes.length})
          </button>
        </div>
      </div>

      {subView === 'studio' ? (
        <div className="palette-studio">
          {/* Colour Wheel Stage */}
          <div className="wheel-card">
            <div className="wheel-stage">
              <canvas
                ref={canvasRef}
                className="color-wheel-canvas"
                onPointerDown={e => {
                  draggingWheelRef.current = true;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  pickWheelPoint(e.clientX, e.clientY);
                }}
                onPointerMove={e => {
                  if (draggingWheelRef.current) {
                    pickWheelPoint(e.clientX, e.clientY);
                  }
                }}
                onPointerUp={e => {
                  draggingWheelRef.current = false;
                  if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                    e.currentTarget.releasePointerCapture(e.pointerId);
                  }
                }}
                onPointerCancel={() => {
                  draggingWheelRef.current = false;
                }}
              />
              <span
                className="wheel-marker"
                style={{
                  left: `${markerLeft}%`,
                  top: `${markerTop}%`,
                  background: selectedHex
                }}
              />
            </div>

            <div className="wheel-meta-row">
              <label className="hex-pill-wrap">
                <span
                  className="hex-dot"
                  style={{ background: selectedHex }}
                />
                <input
                  aria-label="Hex colour value"
                  className="hex-input"
                  value={hexDraft}
                  maxLength={7}
                  spellCheck={false}
                  onFocus={() => setHexEditing(true)}
                  onChange={e => setHexDraft(e.target.value)}
                  onBlur={commitHexDraft}
                  onKeyDown={e => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      e.currentTarget.blur();
                    }
                  }}
                />
              </label>

              <div className="role-chip">
                {applyToAll
                  ? 'HARMONIZING ALL ROLES'
                  : `SLOT: ${PALETTE_ROLE_LABELS[selectedSlot].toUpperCase()}`}
              </div>
            </div>

            {/* Active 5-swatch Palette Bar (inspired by Reference 2) */}
            <div className="active-swatches-row">
              {activeColors.map((hex, index) => (
                <button
                  key={`${PALETTE_ROLE_LABELS[index]}-${index}`}
                  className={
                    'role-swatch ' +
                    (!applyToAll && selectedSlot === index ? 'selected' : '')
                  }
                  style={{ background: hex }}
                  disabled={applyToAll}
                  onClick={() => setSelectedSlot(index)}
                  title={
                    applyToAll
                      ? 'Apply to All edits the Primary colour'
                      : `${PALETTE_ROLE_LABELS[index]}: ${hex}`
                  }
                  aria-label={`${PALETTE_ROLE_LABELS[index]} swatch ${hex}`}
                  aria-disabled={applyToAll}
                >
                  <span>{PALETTE_ROLE_LABELS[index].slice(0, 3)}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Apply this colour to all toggle */}
          <div className="palette-card apply-all-card">
            <div>
              <b>Apply this colour to all</b>
              <small>
                {applyToAll
                  ? 'One colour drives primary, secondary, glow, and surface tints.'
                  : 'Edit individual palette swatches independently.'}
              </small>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={applyToAll}
              aria-label="Apply this colour to all"
              className={'toggle ' + (applyToAll ? 'on' : '')}
              onClick={() => onToggleApplyToAll(!applyToAll)}
            >
              <i />
            </button>
          </div>

          {/* HSL Sliders with steppers (inspired by Reference 2) */}
          <div className="palette-card hsl-card">
            <div className="hsl-row">
              <div className="hsl-head">
                <span>HUE</span>
                <div className="stepper">
                  <button
                    aria-label="Decrease hue"
                    onClick={() => updateHsl(hsl.h - 5, hsl.s, hsl.l)}
                  >
                    <ChevronLeft size={14} />
                  </button>
                  <b>{hsl.h}°</b>
                  <button
                    aria-label="Increase hue"
                    onClick={() => updateHsl(hsl.h + 5, hsl.s, hsl.l)}
                  >
                    <ChevronRight size={14} />
                  </button>
                </div>
              </div>
              <input
                aria-label="Hue"
                type="range"
                min={0}
                max={359}
                value={hsl.h}
                className="hsl-slider hue-track"
                onChange={e => updateHsl(Number(e.target.value), hsl.s, hsl.l)}
              />
            </div>

            <div className="hsl-row">
              <div className="hsl-head">
                <span>SATURATION</span>
                <div className="stepper">
                  <button
                    aria-label="Decrease saturation"
                    onClick={() => updateHsl(hsl.h, hsl.s - 5, hsl.l)}
                  >
                    <ChevronLeft size={14} />
                  </button>
                  <b>{hsl.s}%</b>
                  <button
                    aria-label="Increase saturation"
                    onClick={() => updateHsl(hsl.h, hsl.s + 5, hsl.l)}
                  >
                    <ChevronRight size={14} />
                  </button>
                </div>
              </div>
              <input
                aria-label="Saturation"
                type="range"
                min={0}
                max={100}
                value={hsl.s}
                className="hsl-slider"
                style={{
                  background: `linear-gradient(90deg, ${hslToHex(hsl.h, 0, hsl.l)}, ${hslToHex(hsl.h, 100, hsl.l)})`
                }}
                onChange={e => updateHsl(hsl.h, Number(e.target.value), hsl.l)}
              />
            </div>

            <div className="hsl-row">
              <div className="hsl-head">
                <span>LIGHTNESS</span>
                <div className="stepper">
                  <button
                    aria-label="Decrease lightness"
                    onClick={() => updateHsl(hsl.h, hsl.s, hsl.l - 4)}
                  >
                    <ChevronLeft size={14} />
                  </button>
                  <b>{hsl.l}%</b>
                  <button
                    aria-label="Increase lightness"
                    onClick={() => updateHsl(hsl.h, hsl.s, hsl.l + 4)}
                  >
                    <ChevronRight size={14} />
                  </button>
                </div>
              </div>
              <input
                aria-label="Lightness"
                type="range"
                min={8}
                max={92}
                value={hsl.l}
                className="hsl-slider"
                style={{
                  background: `linear-gradient(90deg, #09090d, ${hslToHex(hsl.h, hsl.s, 50)}, #f8fafc)`
                }}
                onChange={e => updateHsl(hsl.h, hsl.s, Number(e.target.value))}
              />
            </div>
          </div>

          {/* Clean Grid of Colour Swatches */}
          <div className="palette-card">
            <div className="card-subhead">
              <span>COLOUR SWATCHES</span>
              <small>Tap to apply</small>
            </div>
            <div className="swatch-grid">
              {QUICK_SWATCHES.map(swatch => {
                const isSelected =
                  selectedHex.toUpperCase() === swatch.toUpperCase();
                return (
                  <button
                    key={swatch}
                    className={'grid-swatch ' + (isSelected ? 'selected' : '')}
                    style={{ background: swatch }}
                    onClick={() => commitColor(swatch)}
                    aria-label={`Select swatch ${swatch}`}
                  >
                    {isSelected && (
                      <Check
                        size={14}
                        color={getContrastText(swatch)}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Live Preview of Selected Colours */}
          <div
            className="palette-card live-preview-card"
            style={{
              background: `radial-gradient(circle at 80% 0%, ${activeColors[4]}, #0f1016 70%)`,
              borderColor: `${activeColors[0]}55`
            }}
          >
            <div className="card-subhead">
              <span>LIVE PREVIEW</span>
              <small style={{ color: activeColors[3] }}>ADAPTIVE THEME</small>
            </div>

            <div className="preview-stage">
              <div
                className="preview-disc"
                style={{
                  borderColor: activeColors[0],
                  boxShadow: `0 0 22px ${activeColors[2]}66`,
                  background: `radial-gradient(circle at 35% 30%, ${activeColors[2]}, ${activeColors[1]} 55%, ${activeColors[4]} 100%)`
                }}
              >
                <Disc3 size={22} color={getContrastText(activeColors[1])} />
              </div>

              <div className="preview-meta">
                <b>AUDIX Studio</b>
                <span
                  className="preview-artist-badge"
                  style={{
                    background: activeColors[0],
                    color: getContrastText(activeColors[0])
                  }}
                >
                  Reactive Accent
                </span>
                <div className="preview-bars">
                  {[38, 72, 95, 56, 84, 42, 68, 48].map((h, i) => (
                    <i
                      key={i}
                      style={{
                        height: `${h}%`,
                        background: i % 2 === 0 ? activeColors[3] : activeColors[0]
                      }}
                    />
                  ))}
                </div>
              </div>

              <div
                className="preview-play"
                style={{
                  background: `linear-gradient(135deg, ${activeColors[2]}, ${activeColors[1]})`,
                  color: getContrastText(activeColors[1]),
                  boxShadow: `0 6px 18px ${activeColors[0]}55`
                }}
              >
                <Pause size={15} />
              </div>
            </div>
          </div>

          {/* Save Custom Palette */}
          <div className="palette-card save-palette-card">
            <div className="card-subhead">
              <span>
                {editingCustomId ? 'UPDATE PALETTE' : 'SAVE CUSTOM PALETTE'}
              </span>
              {editingCustomId && (
                <button
                  className="text-btn"
                  onClick={() => {
                    setEditingCustomId(undefined);
                    setPaletteName('');
                  }}
                >
                  CANCEL EDIT
                </button>
              )}
            </div>

            {hasUnsavedChanges && (
              <div className="palette-note unsaved-note">
                UNSAVED COLOUR CHANGES
              </div>
            )}

            <div className="save-row">
              <input
                className="search-input save-name-input"
                placeholder="Palette name (e.g. Midnight Neon)…"
                value={paletteName}
                maxLength={28}
                onChange={e => setPaletteName(e.target.value)}
              />
              <button className="scan-btn" onClick={handleSave}>
                <Plus size={15} />
                {editingCustomId ? 'UPDATE' : 'SAVE'}
              </button>
            </div>

            {statusNote && <div className="palette-note">{statusNote}</div>}
          </div>
        </div>
      ) : (
        <div className="saved-palettes-list">
          <button className="new-palette-row" onClick={startNewPalette}>
            <span className="new-palette-plus">
              <Plus size={16} />
            </span>
            <b>New Palette</b>
            <small>Create from colour wheel</small>
          </button>

          {palettes.map(palette => {
            const isActive = palette.id === activePaletteId;
            return (
              <div
                key={palette.id}
                className={
                  'saved-palette-card ' + (isActive ? 'active' : '')
                }
              >
                <div className="saved-palette-top">
                  <div>
                    <b>{palette.name}</b>
                    <small>
                      {palette.builtIn ? 'PRESET' : 'CUSTOM'}
                      {isActive
                        ? ` · ACTIVE${hasUnsavedChanges ? ' · UNSAVED' : ''}`
                        : ''}
                    </small>
                  </div>

                  <div className="saved-palette-actions">
                    {!palette.builtIn && (
                      <>
                        <button
                          className="mini-action-btn"
                          onClick={() => {
                            onSelectPalette(palette);
                            setEditingCustomId(palette.id);
                            setPaletteName(palette.name);
                            setSubView('studio');
                          }}
                        >
                          Edit
                        </button>
                        <button
                          className="mini-action-btn danger"
                          aria-label={`Delete ${palette.name}`}
                          onClick={() => {
                            const confirmed = window.confirm(
                              `Delete "${palette.name}"? This cannot be undone.`
                            );
                            if (!confirmed) return;

                            if (editingCustomId === palette.id) {
                              setEditingCustomId(undefined);
                              setPaletteName('');
                            }

                            onDeletePalette(palette.id);
                          }}
                        >
                          <Trash2 size={13} />
                        </button>
                      </>
                    )}
                    <button
                      className={
                        'apply-pill ' + (isActive ? 'applied' : '')
                      }
                      onClick={() => onSelectPalette(palette)}
                    >
                      {isActive ? (
                        <>
                          <Check size={12} /> Active
                        </>
                      ) : (
                        'Apply'
                      )}
                    </button>
                  </div>
                </div>

                <button
                  className="palette-swatch-strip"
                  onClick={() => onSelectPalette(palette)}
                  aria-label={`Apply ${palette.name} palette`}
                >
                  {palette.colors.map((hex, i) => (
                    <span key={`${palette.id}-${i}`} style={{ background: hex }} />
                  ))}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
