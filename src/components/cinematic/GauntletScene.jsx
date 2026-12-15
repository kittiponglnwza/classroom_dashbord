import { Suspense, useEffect, useMemo, useRef } from 'react';
import { Canvas } from '@react-three/fiber';
import { Environment, Lightformer } from '@react-three/drei';
import { EffectComposer, Bloom } from '@react-three/postprocessing';
import * as THREE from 'three';
import GoldenGauntlet from './GoldenGauntlet';
import CameraController from './CameraController';
import EnergyEffects from './EnergyEffects';
import { isMobileViewport } from '../../utils/cinematicPrefs';

export default function GauntletScene({ timelineRef, onWebGLFailure }) {
  const contactPosRef = useRef(new THREE.Vector3(-0.08, 0.09, 0.87));
  const isMobile = useMemo(() => isMobileViewport(), []);
  const canvasElRef = useRef(null);

  useEffect(() => {
    const el = canvasElRef.current;
    if (!el) return undefined;
    const handleContextLost = (e) => {
      e.preventDefault();
      onWebGLFailure?.();
    };
    el.addEventListener('webglcontextlost', handleContextLost);
    return () => el.removeEventListener('webglcontextlost', handleContextLost);
  }, [onWebGLFailure]);

  return (
    <Canvas
      dpr={isMobile ? [1, 1.5] : [1, 2]}
      gl={{
        antialias: true,
        powerPreference: 'high-performance',
        alpha: false,
        toneMapping: THREE.ACESFilmicToneMapping,
        toneMappingExposure: 1.15,
      }}
      camera={{ fov: 32, near: 0.1, far: 100, position: [0.65, -0.1, 4.35] }}
      onCreated={({ gl }) => {
        canvasElRef.current = gl.domElement;
      }}
      className="h-full w-full block"
    >
      <color attach="background" args={['#050507']} />
      <fog attach="fog" args={['#050507', 5.5, 16]} />

      {/* Procedural Offline Studio HDR Environment for Realistic Metallic Reflections */}
      <Environment resolution={256}>
        <Lightformer
          form="rect"
          intensity={3.4}
          color="#ffe3a3"
          position={[3.5, 2.5, 3.0]}
          scale={[4, 6, 1]}
          target={[0, 0, 0]}
        />
        <Lightformer
          form="rect"
          intensity={2.4}
          color="#c91f2f"
          position={[-4.0, 1.2, -1.5]}
          scale={[5, 5, 1]}
          target={[0, 0, 0]}
        />
        <Lightformer
          form="ring"
          intensity={2.2}
          color="#ffd06b"
          position={[0, 5, 1]}
          scale={3.5}
          target={[0, 0, 0]}
        />
        <Lightformer
          form="rect"
          intensity={1.3}
          color="#9cb7e8"
          position={[-2.5, -2.5, 3.5]}
          scale={[4, 3, 1]}
          target={[0, 0, 0]}
        />
      </Environment>

      {/* Cinematic Key, Rim, and Fill Lights */}
      <ambientLight intensity={0.22} color="#1b1822" />
      <spotLight
        position={[2.8, 3.2, 3.6]}
        angle={0.45}
        penumbra={0.8}
        intensity={26}
        color="#ffe09e"
      />
      <directionalLight position={[-3.2, 1.6, -2.4]} intensity={2.8} color="#d92638" />
      <directionalLight position={[0.4, -2.6, 2.8]} intensity={1.1} color="#8ba6d9" />

      <Suspense fallback={null}>
        <GoldenGauntlet timelineRef={timelineRef} contactPosRef={contactPosRef} />
        <CameraController timelineRef={timelineRef} contactPosRef={contactPosRef} />
        <EnergyEffects
          timelineRef={timelineRef}
          contactPosRef={contactPosRef}
          isMobile={isMobile}
        />
      </Suspense>

      <EffectComposer multisampling={0}>
        <Bloom
          mipmapBlur
          luminanceThreshold={1.0}
          intensity={isMobile ? 0.85 : 1.15}
          radius={0.62}
        />
      </EffectComposer>
    </Canvas>
  );
}
