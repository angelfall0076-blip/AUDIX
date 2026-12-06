import type { PresetContext, PresetModule } from './types';

type Particle = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  hue: number;
  life: number;
};

const MAX_PARTICLES = 72;
const MIN_PARTICLES = 28;

export const createGalaxyParticles = (): PresetModule => {
  const particles: Particle[] = [];

  return {
    id: 'galaxy',
    label: 'Galaxy Particles',
    reset() { particles.length = 0; },
    draw(context: PresetContext) {
      const { ctx, width, height, dt, frame, colors, alpha } = context;
      const minDim = Math.min(width, height);
      const bass = frame.bands.bass;
      const high = frame.bands.high;
      const beat = frame.beatEnergy;
      const cx = width / 2;
      const cy = height / 2;

      const targetCount = Math.round(MIN_PARTICLES + (MAX_PARTICLES - MIN_PARTICLES) * context.quality);
      while (particles.length < targetCount) {
        particles.push(createParticle(width, height, minDim, high));
      }
      if (particles.length > targetCount) particles.length = targetCount;

      context.fade(0.32);

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        const bassForce = bass * 0.02 + beat * 0.04;

        p.vx += Math.sin((p.y + i) * 0.001 + context.time * 0.2) * 0.002;
        p.vy += bassForce * dt * 30 - 0.0008;
        p.vx *= 0.985;
        p.vy *= 0.985;
        p.x += p.vx * dt * 60;
        p.y += p.vy * dt * 60;
        p.life -= dt * 0.12;

        if (p.life <= 0 || p.x < -20 || p.x > width + 20 || p.y < -20 || p.y > height + 20) {
          const replacement = createParticle(width, height, minDim, high);
          p.x = replacement.x;
          p.y = replacement.y;
          p.vx = replacement.vx;
          p.vy = replacement.vy;
          p.radius = replacement.radius;
          p.hue = replacement.hue;
          p.life = replacement.life;
        }

        const lifeAlpha = Math.max(0.05, Math.min(1, p.life));
        ctx.globalAlpha = alpha * 0.55 * lifeAlpha;
        ctx.fillStyle = colors.highlight;
        ctx.fillRect(p.x - p.radius, p.y - p.radius, p.radius * 2, p.radius * 2);
      }

      // Central bass ring.
      ctx.globalAlpha = alpha * Math.min(0.22, 0.04 + bass * 0.14 + beat * 0.12);
      ctx.lineWidth = 1.5 + bass * 8;
      ctx.strokeStyle = colors.glow;
      ctx.beginPath();
      ctx.arc(cx, cy, minDim * (0.08 + bass * 0.1 + beat * 0.08), 0, Math.PI * 2);
      ctx.stroke();

      ctx.restore();
    }
  };
};

function createParticle(width: number, height: number, minDim: number, high: number): Particle {
  const angle = Math.random() * Math.PI * 2;
  const radius = Math.random() * minDim * 0.5 + minDim * 0.05;
  const speed = 0.01 + Math.random() * 0.02 + high * 0.004;

  return {
    x: width / 2 + Math.cos(angle) * radius,
    y: height / 2 + Math.sin(angle) * radius,
    vx: Math.cos(angle + Math.PI / 2) * speed,
    vy: Math.sin(angle + Math.PI / 2) * speed,
    radius: 0.6 + Math.random() * 1.2,
    hue: 270 + high * 60,
    life: 0.5 + Math.random() * 0.5,
  };
}
