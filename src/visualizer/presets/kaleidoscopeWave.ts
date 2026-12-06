import type { PresetContext, PresetModule } from './types';

export const createKaleidoscopeWave = (): PresetModule => {
  let phase = 0;

  return {
    id: 'kaleidoscope',
    label: 'Kaleidoscope Wave',
    reset() { phase = 0; },
    draw(context: PresetContext) {
      const { ctx, width, height, dt, frame, colors } = context;
      const minDim = Math.min(width, height);
      const bass = frame.bands.bass;
      const mids = frame.bands.mid;
      const beat = frame.beatEnergy;
      const cx = width / 2;
      const cy = height / 2;

      phase += dt * (0.22 + mids * 0.55);
      context.fade(0.28);

      const segments = 8;
      const pointsPerSegment = 24;
      const baseRadius = minDim * (0.14 + bass * 0.07 + beat * 0.05);

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      if (beat > 0.01 || bass > 0.12) {
        ctx.globalAlpha = context.alpha * Math.min(0.16, 0.03 + beat * 0.12);
        ctx.lineWidth = 3 + beat * 12;
        ctx.strokeStyle = colors.glow;
        ctx.beginPath();
        ctx.arc(cx, cy, baseRadius + minDim * 0.06, 0, Math.PI * 2);
        ctx.stroke();
      }

      for (let segment = 0; segment < segments; segment++) {
        const segmentAngle = (segment / segments) * Math.PI * 2 + phase * 0.12;
        const direction = segment % 2 === 0 ? 1 : -1;
        const halfSpan = Math.PI / segments;

        ctx.beginPath();
        for (let point = 0; point < pointsPerSegment; point++) {
          const mirrored = point <= pointsPerSegment / 2 ? point : pointsPerSegment - point;
          const position = mirrored / (pointsPerSegment / 2);
          const amplitude = context.sampleBin(position);
          const angle = segmentAngle + direction * (position * 2 - 1) * halfSpan;
          const radius = baseRadius + amplitude * minDim * 0.1;
          const x = cx + Math.cos(angle) * radius;
          const y = cy + Math.sin(angle) * radius;
          if (point === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }

        ctx.globalAlpha = context.alpha * Math.min(0.62, 0.28 + bass * 0.22 + beat * 0.18);
        ctx.lineWidth = 1.2 + bass * 1.5 + beat * 1.2;
        ctx.strokeStyle = segment % 3 === 0 ? colors.highlight : colors.primary;
        ctx.stroke();
      }

      const spokes = 32;
      ctx.lineWidth = 1;
      for (let spoke = 0; spoke < spokes; spoke++) {
        const value = context.sampleBin(spoke / (spokes - 1));
        const angle = (spoke / spokes) * Math.PI * 2 - phase * 0.18;
        const inner = baseRadius + minDim * 0.1;
        const outer = inner + value * minDim * 0.1;
        ctx.globalAlpha = context.alpha * Math.min(0.45, 0.1 + value * 0.35);
        ctx.strokeStyle = spoke % 2 === 0 ? colors.secondary : colors.glow;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(angle) * inner, cy + Math.sin(angle) * inner);
        ctx.lineTo(cx + Math.cos(angle) * outer, cy + Math.sin(angle) * outer);
        ctx.stroke();
      }

      ctx.restore();
    }
  };
};
