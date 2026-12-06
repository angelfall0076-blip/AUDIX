import { useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import type { AudioAnalysisFrame } from '../visualizer/audioAnalysis';
import type { PaletteColors } from '../types/audix';
import type { Group, Mesh, Points, PointsMaterial } from 'three';

type Props = {
  frame?: AudioAnalysisFrame | null;
  fftLevels: number[];
  activeColors: PaletteColors;
  playing: boolean;
};

type SceneProps = Props;

function sample(levels: number[], start: number, end: number): number {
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

function ReactiveScene({ frame, fftLevels, activeColors, playing }: SceneProps) {
  const core = useRef<Mesh>(null!);
  const shell = useRef<Mesh>(null!);
  const rings = useRef<Group>(null!);
  const particles = useRef<Points>(null!);

  const particlePositions = useMemo(() => {
    const count = 260;
    const values = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const radius = 1.35 + Math.random() * 1.05;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      values[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
      values[i * 3 + 1] = radius * Math.cos(phi);
      values[i * 3 + 2] = radius * Math.sin(phi) * Math.sin(theta);
    }
    return values;
  }, []);

  useFrame((state, delta) => {
    const bass = frame?.bands.bass ?? sample(fftLevels, 0.04, 0.24);
    const mid = frame?.bands.mid ?? sample(fftLevels, 0.24, 0.66);
    const high = frame?.bands.high ?? sample(fftLevels, 0.66, 1);
    const beat = frame?.beatEnergy ?? 0;
    const time = state.clock.elapsedTime;
    const pulse = playing ? beat * 0.16 : 0;
    const targetScale = 1 + bass * 0.24 + pulse;

    if (core.current) {
      core.current.scale.setScalar(targetScale);
      core.current.rotation.y += delta * (playing ? 0.18 + mid * 0.55 : 0.035);
      core.current.rotation.x += delta * (playing ? 0.08 + high * 0.22 : 0.015);
    }

    if (shell.current) {
      const shellScale = 1.13 + high * 0.09 + pulse * 0.45;
      shell.current.scale.setScalar(shellScale);
      shell.current.rotation.y -= delta * (playing ? 0.12 + high * 0.35 : 0.025);
      shell.current.rotation.z += delta * 0.035;
    }

    if (rings.current) {
      rings.current.rotation.x = 0.72 + Math.sin(time * 0.22) * 0.08;
      rings.current.rotation.y += delta * (playing ? 0.12 + mid * 0.45 : 0.018);
      rings.current.rotation.z -= delta * (playing ? 0.08 + bass * 0.3 : 0.012);
      rings.current.scale.setScalar(1 + bass * 0.08 + pulse * 0.35);
    }

    if (particles.current) {
      particles.current.rotation.y += delta * (playing ? 0.035 + high * 0.13 : 0.008);
      particles.current.rotation.x = Math.sin(time * 0.18) * 0.12;
      const material = particles.current.material as PointsMaterial;
      material.size = 0.018 + high * 0.018 + pulse * 0.025;
    }
  });

  const [primary, secondary, glow] = activeColors;

  return (
    <>
      <ambientLight intensity={0.65} />
      <pointLight position={[3, 2, 4]} intensity={2.4} color={glow} />
      <pointLight position={[-3, -1, -2]} intensity={1.5} color={secondary} />
      <pointLight position={[0, 3, -3]} intensity={1.1} color="#ffffff" />

      <group>
        <mesh ref={core}>
          <icosahedronGeometry args={[0.82, 5]} />
          <meshPhysicalMaterial
            color="#171b27"
            metalness={0.88}
            roughness={0.2}
            clearcoat={1}
            clearcoatRoughness={0.12}
            emissive={primary}
            emissiveIntensity={0.16}
          />
        </mesh>

        <mesh ref={shell} scale={1.13}>
          <icosahedronGeometry args={[0.82, 2]} />
          <meshBasicMaterial color={glow} wireframe transparent opacity={0.2} />
        </mesh>

        <group ref={rings}>
          <mesh rotation={[Math.PI / 2.6, 0.2, -0.28]}>
            <torusGeometry args={[1.18, 0.012, 8, 180]} />
            <meshStandardMaterial color={primary} metalness={0.85} roughness={0.22} emissive={primary} emissiveIntensity={0.65} />
          </mesh>
          <mesh rotation={[0.35, 0.8, 0.72]}>
            <torusGeometry args={[1.34, 0.008, 8, 180]} />
            <meshStandardMaterial color="#d8e0f0" metalness={0.9} roughness={0.25} emissive={glow} emissiveIntensity={0.35} />
          </mesh>
          <mesh rotation={[1.1, -0.5, 0.2]}>
            <torusGeometry args={[1.48, 0.006, 8, 180]} />
            <meshStandardMaterial color={secondary} metalness={0.8} roughness={0.3} emissive={secondary} emissiveIntensity={0.45} />
          </mesh>
        </group>

        <points ref={particles}>
          <bufferGeometry>
            <bufferAttribute attach="attributes-position" args={[particlePositions, 3]} />
          </bufferGeometry>
          <pointsMaterial
            color="#f5f7ff"
            size={0.022}
            sizeAttenuation
            transparent
            opacity={0.82}
            depthWrite={false}
          />
        </points>
      </group>
    </>
  );
}

export default function OrbVisualizer({ frame, fftLevels, activeColors, playing }: Props) {
  const bass = frame?.bands.bass ?? sample(fftLevels, 0.04, 0.24);
  const mid = frame?.bands.mid ?? sample(fftLevels, 0.24, 0.66);
  const high = frame?.bands.high ?? sample(fftLevels, 0.66, 1);

  return (
    <section
      className={`orb-visualizer ${playing ? 'is-playing' : ''}`}
      aria-label="Real-time 3D audio orb"
    >
      <div className="orb-shadow" />
      <div className="orb-canvas">
        <Canvas
          camera={{ position: [0, 0, 4.8], fov: 42 }}
          dpr={[1, 1.35]}
          gl={{ antialias: true, alpha: true, powerPreference: 'low-power' }}
        >
          <ReactiveScene
            frame={frame}
            fftLevels={fftLevels}
            activeColors={activeColors}
            playing={playing}
          />
        </Canvas>
      </div>
      <div className="orb-readout" aria-hidden="true">
        <span>BASS {Math.round(bass * 100)}</span>
        <span>MID {Math.round(mid * 100)}</span>
        <span>HIGH {Math.round(high * 100)}</span>
      </div>
    </section>
  );
}
