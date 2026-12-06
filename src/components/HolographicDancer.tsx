import { useEffect, useRef } from 'react';
import type { PaletteColors } from '../types/audix';
import type { AudioAnalysisFrame } from '../visualizer/audioAnalysis';

type Particle = {
  joint: number;
  ox: number;
  oy: number;
  oz: number;
  size: number;
  tone: number;
};

type Joint = { x: number; y: number; z: number };

const JOINTS = 15;
const PARTICLES_PER_JOINT = 14;
const EXTRA_TORSO_PARTICLES = 90;

// Human silhouette in local 3D space. Units are abstract.
const BASE_JOINTS: Joint[] = [
  { x: 0, y: 1.75, z: 0 },       // head
  { x: 0, y: 1.45, z: 0 },       // neck
  { x: 0, y: 1.05, z: 0 },       // torso
  { x: -0.38, y: 1.32, z: 0 },   // left shoulder
  { x: -0.62, y: 0.98, z: 0 },   // left elbow
  { x: -0.82, y: 0.72, z: 0 },   // left hand
  { x: 0.38, y: 1.32, z: 0 },    // right shoulder
  { x: 0.62, y: 0.98, z: 0 },    // right elbow
  { x: 0.82, y: 0.72, z: 0 },    // right hand
  { x: -0.2, y: 0.62, z: 0 },    // left hip
  { x: -0.28, y: 0.25, z: 0 },   // left knee
  { x: -0.38, y: 0.0, z: 0 },    // left foot
  { x: 0.2, y: 0.62, z: 0 },     // right hip
  { x: 0.28, y: 0.25, z: 0 },    // right knee
  { x: 0.38, y: 0.0, z: 0 },     // right foot
];

type Props = {
  playing: boolean;
  hasSong: boolean;
  activeColors: PaletteColors;
  frame?: AudioAnalysisFrame | null;
  fftLevels?: number[];
};

export default function HolographicDancer({ playing, hasSong, activeColors, frame, fftLevels }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const playingRef = useRef(playing);
  const hasSongRef = useRef(hasSong);
  const frameRef = useRef<AudioAnalysisFrame | null | undefined>(frame);
  const fftRef = useRef<number[] | undefined>(fftLevels);
  const colorsRef = useRef(activeColors);

  playingRef.current = playing;
  hasSongRef.current = hasSong;
  frameRef.current = frame;
  fftRef.current = fftLevels;
  colorsRef.current = activeColors;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    let running = true;
    let last = performance.now();
    let time = 0;
    let intensity = 0;
    let assembled = 0;

    const particles = createParticles();
    const posed: Joint[] = BASE_JOINTS.map(j => ({ ...j }));

    const resize = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const rect = canvas.getBoundingClientRect();
      canvas.width = Math.round((rect.width || 32) * dpr);
      canvas.height = Math.round((rect.height || 32) * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const onResize = () => resize();
    window.addEventListener('resize', onResize);
    resize();

    const loop = (now: number) => {
      if (!running) return;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      time += dt;

      const rect = canvas.getBoundingClientRect();
      const width = Math.max(1, rect.width);
      const height = Math.max(1, rect.height);
      const centerX = width / 2;
      const centerY = height / 2;
      const scale = Math.min(width, height) * 0.22;

      const f = frameRef.current;
      const levels = fftRef.current ?? [];

      const subBass = f?.bands.subBass ?? sampleFft(levels, 0.0, 0.12);
      const bass = f?.bands.bass ?? sampleFft(levels, 0.12, 0.3);
      const mid = f?.bands.mid ?? sampleFft(levels, 0.3, 0.7);
      const high = f?.bands.high ?? sampleFft(levels, 0.7, 1.0);
      const beat = f?.beatEnergy ?? 0;

      const targetIntensity = playingRef.current ? 1 : 0;
      intensity += (targetIntensity - intensity) * 0.06;
      assembled += (1 - assembled) * 0.04;

      const phase = time * (1.2 + mid * 2.2 + bass * 0.8);
      const bounce = (subBass * 0.1 + bass * 0.07 + beat * 0.1) * intensity;
      const armSwing = Math.sin(phase) * (0.28 + mid * 0.45) * intensity;
      const armLift = Math.cos(phase * 0.5) * 0.12 * intensity;
      const legSwing = Math.sin(phase + Math.PI) * (0.22 + mid * 0.35) * intensity;
      const bodyTwist = Math.sin(phase * 0.5) * 0.12 * intensity;

      poseJoints(posed, time, intensity, armSwing, armLift, legSwing, bounce);

      ctx.clearRect(0, 0, width, height);
      ctx.globalCompositeOperation = 'lighter';

      const rotY = time * 0.25 * intensity + mid * 0.2;
      const rotX = Math.sin(time * 0.18) * 0.08 * intensity;

      const primary = colorsRef.current[0] ?? '#A855F7';
      const silver = '#C9CDD5';

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        const j = posed[p.joint];
        let x = j.x + p.ox;
        let y = j.y + p.oy + bounce;
        let z = j.z + p.oz;

        // apply body twist around y
        const cosT = Math.cos(bodyTwist);
        const sinT = Math.sin(bodyTwist);
        const tx = x * cosT + z * sinT;
        const tz = -x * sinT + z * cosT;
        x = tx; z = tz;

        // rotate whole figure
        const cosY = Math.cos(rotY);
        const sinY = Math.sin(rotY);
        const rx = x * cosY + z * sinY;
        const rz = -x * sinY + z * cosY;
        const cosX = Math.cos(rotX);
        const sinX = Math.sin(rotX);
        const ry = y * cosX - rz * sinX;
        const rz2 = y * sinX + rz * cosX;

        const persp = 2.2 / (2.2 + rz2);
        const sx = centerX + rx * scale * persp;
        const sy = centerY - ry * scale * persp;
        const size = Math.max(0.35, p.size * scale * 0.055 * persp * (1 + high * 0.5 + beat * 0.4));

        const sparkle = 0.55 + 0.45 * Math.sin(time * 8 + i);
        const alpha = (0.42 + 0.45 * sparkle + high * 0.3) * intensity * assembled + (1 - intensity) * 0.12;

        ctx.globalAlpha = Math.max(0.04, Math.min(0.95, alpha));
        ctx.fillStyle = i % 7 === 0 ? primary : silver;
        ctx.fillRect(sx - size / 2, sy - size / 2, size, size);
      }

      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';

      raf = requestAnimationFrame(loop);
    };

    raf = requestAnimationFrame(loop);

    return () => {
      running = false;
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
    };
  }, []);

  return <canvas ref={canvasRef} className="holographic-dancer" aria-hidden="true" />;
}

function createParticles(): Particle[] {
  const particles: Particle[] = [];

  for (let joint = 0; joint < JOINTS; joint++) {
    for (let i = 0; i < PARTICLES_PER_JOINT; i++) {
      particles.push({
        joint,
        ox: (Math.random() - 0.5) * 0.12,
        oy: (Math.random() - 0.5) * 0.12,
        oz: (Math.random() - 0.5) * 0.12,
        size: 0.5 + Math.random() * 0.8,
        tone: Math.random(),
      });
    }
  }

  // Extra torso volume makes the silhouette readable at tiny sizes.
  for (let i = 0; i < EXTRA_TORSO_PARTICLES; i++) {
    particles.push({
      joint: 2,
      ox: (Math.random() - 0.5) * 0.32,
      oy: (Math.random() - 0.5) * 0.55 + 0.2,
      oz: (Math.random() - 0.5) * 0.18,
      size: 0.35 + Math.random() * 0.65,
      tone: Math.random(),
    });
  }

  return particles;
}

function poseJoints(
  posed: Joint[],
  time: number,
  intensity: number,
  armSwing: number,
  armLift: number,
  legSwing: number,
  bounce: number
): void {
  // Reset to base.
  for (let i = 0; i < posed.length; i++) {
    posed[i].x = BASE_JOINTS[i].x;
    posed[i].y = BASE_JOINTS[i].y;
    posed[i].z = BASE_JOINTS[i].z;
  }

  const idle = 0.04 * Math.sin(time * 1.4);

  // Head idle + subtle nod on bass.
  posed[0].y += idle + bounce * 0.5;
  posed[0].x += Math.sin(time * 0.9) * 0.02 * intensity;

  // Arms.
  posed[3].x -= armSwing * 0.15; posed[3].y += armLift; posed[3].z += armSwing * 0.2;
  posed[4].x -= armSwing * 0.35; posed[4].y += armLift + armSwing * 0.15; posed[4].z += armSwing * 0.25;
  posed[5].x -= armSwing * 0.55; posed[5].y += armLift + armSwing * 0.2; posed[5].z += armSwing * 0.35;

  posed[6].x += armSwing * 0.15; posed[6].y -= armLift; posed[6].z -= armSwing * 0.2;
  posed[7].x += armSwing * 0.35; posed[7].y -= armLift + armSwing * 0.15; posed[7].z -= armSwing * 0.25;
  posed[8].x += armSwing * 0.55; posed[8].y -= armLift + armSwing * 0.2; posed[8].z -= armSwing * 0.35;

  // Legs.
  posed[9].x -= legSwing * 0.05; posed[9].z += legSwing * 0.08;
  posed[10].x -= legSwing * 0.12; posed[10].y += Math.abs(legSwing) * 0.03; posed[10].z += legSwing * 0.12;
  posed[11].x -= legSwing * 0.2; posed[11].y += Math.abs(legSwing) * 0.04; posed[11].z += legSwing * 0.18;

  posed[12].x += legSwing * 0.05; posed[12].z -= legSwing * 0.08;
  posed[13].x += legSwing * 0.12; posed[13].y += Math.abs(legSwing) * 0.03; posed[13].z -= legSwing * 0.12;
  posed[14].x += legSwing * 0.2; posed[14].y += Math.abs(legSwing) * 0.04; posed[14].z -= legSwing * 0.18;

  // Apply bounce to hips/torso.
  posed[2].y += bounce * 0.25;
  posed[9].y += bounce * 0.15;
  posed[12].y += bounce * 0.15;
}

function sampleFft(levels: number[], start: number, end: number): number {
  if (!levels.length) return 0;
  const a = Math.floor(start * (levels.length - 1));
  const b = Math.floor(end * (levels.length - 1));
  let sum = 0;
  let count = 0;
  for (let i = a; i <= b && i < levels.length; i++) {
    sum += levels[i] ?? 0;
    count++;
  }
  return count ? sum / (count * 100) : 0;
}
