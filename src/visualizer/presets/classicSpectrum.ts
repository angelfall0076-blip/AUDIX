import type { PresetContext, PresetModule } from './types';

export const createClassicSpectrum = (): PresetModule => {
  let phase = 0;

  return {
    id: 'spectrum',
    label: 'Classic Spectrum',
    reset() { phase = 0; },
    draw(context: PresetContext) {
      const { ctx, width, height, dt, frame, colors } = context;
      const minDim = Math.min(width, height);
      const bass = frame.bands.bass;
      const treble = frame.bands.high;
      const beat = frame.beatEnergy;
      const cx = width / 2;
      const cy = height / 2;

      phase += dt * (0.12 + bass * 0.16);
      context.fade(0.26);

      const barCount = 48;
      const innerRadius = minDim * 0.22;
      const maxBar = minDim * 0.22;
      const barSpacing = (Math.PI * 2) / barCount;

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      for (let i = 0; i < barCount; i++) {
        const position = i / (barCount - 1);
        const magnitude = context.sampleBin(position);
        const barLength = maxBar * (0.08 + magnitude * 0.92) * (1 + bass * 0.25);
        const angle = i * barSpacing + phase;

        const x1 = cx + Math.cos(angle) * innerRadius;
        const y1 = cy + Math.sin(angle) * innerRadius;
        const x2 = cx + Math.cos(angle) * (innerRadius + barLength);
        const y2 = cy + Math.sin(angle) * (innerRadius + barLength);

        ctx.globalAlpha = context.alpha * Math.min(0.82, 0.25 + magnitude * 0.5 + beat * 0.15);
        ctx.lineWidth = 2 + beat * 1.5;
        ctx.strokeStyle = i % 3 === 0 ? colors.highlight : i % 3 === 1 ? colors.primary : colors.secondary;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }

      // Central hub with treble/bass color reaction.
      ctx.globalAlpha = context.alpha * (0.28 + bass * 0.12 + treble * 0.1);
      ctx.fillStyle = colors.glow;
      ctx.beginPath();
      ctx.arc(cx, cy, minDim * 0.1, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }
  };
};
