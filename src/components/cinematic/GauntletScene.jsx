import { useEffect, useMemo, useRef } from 'react';
import { Canvas } from '@react-three/fiber';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import GoldenGauntlet from './GoldenGauntlet';
import CameraController from './CameraController';
import EnergyEffects from './EnergyEffects';
import { isMobileViewport } from '../../utils/cinematicPrefs';

/**
 * PC-safe & iPad-safe 3D Stylized Crimson-Gold Gauntlet Scene.
 * Uses Three.js's synchronous RoomEnvironment (zero async HDR downloads, zero nested R3F portal
 * reconciler crashes, and zero dual-GPU postprocessing framebuffer failures on Windows laptops).
 */
export default function GauntletScene({ timelineRef, onWebGLFailure }) {
  const contactPosRef = useRef(new THREE.Vector3(-0.08, 0.09, 0.87));
  const isMobile = useMemo(() => isMobileViewport(), []);
  const canvasElRef = useRef(null);
  const envCleanupRef = useRef(null);

  useEffect(() => {
    return () => {
      envCleanupRef.current?.();
      envCleanupRef.current = null;
    };
  }, []);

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
        alpha: false,
        powerPreference: 'default',
        toneMapping: THREE.ACESFilmicToneMapping,
        toneMappingExposure: 1.22,
      }}
      camera={{ fov: 32, near: 0.1, far: 100, position: [0.68, -0.06, 4.15] }}
      onCreated={({ gl, scene }) => {
        canvasElRef.current = gl.domElement;
        try {
          const pmrem = new THREE.PMREMGenerator(gl);
          const room = new RoomEnvironment();
          const rt = pmrem.fromScene(room, 0.04);
          scene.environment = rt.texture;
          room.dispose?.();
          pmrem.dispose();
          envCleanupRef.current = () => {
            scene.environment = null;
            rt.dispose();
          };
        } catch {
          // Lighting still looks crisp via explicit studio spotlights if PMREM fails
        }
      }}
      className="block h-full w-full"
    >
      <color attach="background" args={['#07070c']} />
      <fog attach="fog" args={['#07070c', 5.5, 16]} />

      {/* Stylized Cel-Metallic Studio Lights (Warm Gold Key + Crimson Rim + Violet Back + Cool Fill) */}
      <ambientLight intensity={0.42} color="#262033" />
      <spotLight
        position={[3.0, 3.4, 3.8]}
        angle={0.5}
        penumbra={0.75}
        intensity={34}
        color="#ffe2a3"
      />
      <directionalLight position={[-3.4, 1.8, -2.2]} intensity={3.6} color="#e11d48" />
      <directionalLight position={[-1.8, 3.2, -3.0]} intensity={2.4} color="#c084fc" />
      <directionalLight position={[0.6, -2.6, 3.0]} intensity={1.5} color="#93c5fd" />

      <GoldenGauntlet timelineRef={timelineRef} contactPosRef={contactPosRef} />
      <CameraController timelineRef={timelineRef} contactPosRef={contactPosRef} />
      <EnergyEffects
        timelineRef={timelineRef}
        contactPosRef={contactPosRef}
        isMobile={isMobile}
      />
    </Canvas>
  );
}
