import type { PresetContext, PresetModule } from './types';

export const createWarpTunnel = (): PresetModule => {
  let phase = 0;
  let rotation = 0;

  return {
    id: 'warp',
    label: 'Warp Tunnel',
    reset() { phase = 0; rotation = 0; },
    draw(context: PresetContext) {
      const { ctx, canvas, width, height, dt, frame, colors } = context;
      const minDim = Math.min(width, height);
      const bass = frame.bands.bass;
      const highs = frame.bands.high;
      const beat = frame.beatEnergy;

      phase = (phase + dt * (0.08 + bass * 0.14 + beat * 0.1)) % 1;
      rotation += dt * (0.035 + highs * 0.14);

      context.fade(0.22);

      ctx.save();
      ctx.globalAlpha = Math.min(0.18, 0.1 + beat * 0.08);
      ctx.translate(width / 2, height / 2);
      ctx.rotate(0.0015 + highs * 0.003);
      const scale = 1.006 + bass * 0.01;
      ctx.scale(scale, scale);
      ctx.drawImage(canvas, -width / 2, -height / 2, width, height);
      ctx.restore();

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineJoin = 'round';

      const rings = 18;
      const vertices = 8;

      for (let ring = 0; ring < rings; ring++) {
        const depth = (ring / rings + phase) % 1;
        const radius = minDim * (0.04 + Math.pow(depth, 1.55) * 0.72);
        const ringRotation = rotation + depth * 1.8;
        const wobble = 1 + context.sampleBin((ring % 7) / 7) * 0.05 * Math.sin(depth * 11 + rotation * 3);

        ctx.beginPath();
        for (let vertex = 0; vertex < vertices; vertex++) {
          const angle = ringRotation + (vertex / vertices) * Math.PI * 2;
          const r = radius * wobble;
          const x = width / 2 + Math.cos(angle) * r;
          const y = height / 2 + Math.sin(angle) * r * 0.86;
          if (vertex === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.closePath();

        const fade = Math.sin(depth * Math.PI);
        ctx.globalAlpha = context.alpha * Math.min(0.65, (0.1 + fade * 0.45) * (0.75 + bass * 0.45 + beat * 0.3));
        ctx.lineWidth = 0.8 + depth * 1.8 + beat * 1.2;
        ctx.strokeStyle = ring % 3 === 0 ? colors.highlight : ring % 3 === 1 ? colors.primary : colors.secondary;
        ctx.stroke();
      }

      ctx.restore();
    }
  };
};
