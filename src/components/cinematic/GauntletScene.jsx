import { useEffect, useMemo, useRef } from 'react';
import { Canvas } from '@react-three/fiber';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import GoldenGauntlet from './GoldenGauntlet';
import CameraController from './CameraController';
import EnergyEffects from './EnergyEffects';
import { isMobileViewport } from '../../utils/cinematicPrefs';

/**
 * PC-safe & iPad-safe 3D Stylized Crimson-Gold Armored Hero & Gauntlet Scene.
 * Uses Three.js's synchronous RoomEnvironment (zero async HDR downloads, zero nested R3F portal
 * reconciler crashes, and zero dual-GPU postprocessing framebuffer failures on Windows laptops).
 */
export default function GauntletScene({ timelineRef, onAssetReady, onWebGLFailure }) {
  const contactPosRef = useRef(new THREE.Vector3(-0.16, 0.34, 0.32));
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
        toneMappingExposure: 1.0,
      }}
      camera={{ fov: 34, near: 0.1, far: 100, position: [0.04, 0.27, 1.85] }}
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
          // Studio directional lights below still illuminate cleanly if PMREM fails
        }
      }}
      className="block h-full w-full"
    >
      <color attach="background" args={['#07070c']} />
      <fog attach="fog" args={['#07070c', 3.2, 10.5]} />

      {/* Stylized Cel-Metallic Studio Lights (Balanced Key + Crimson Rim + Cosmic Violet Back + Subtle Fill) */}
      <ambientLight intensity={0.34} color="#241a32" />
      <spotLight
        position={[2.1, 2.6, 2.5]}
        angle={0.55}
        penumbra={0.8}
        intensity={10.5}
        color="#ffe6a8"
      />
      <directionalLight position={[-2.4, 1.2, -1.6]} intensity={3.6} color="#f43f5e" />
      <directionalLight position={[1.4, 2.4, -2.2]} intensity={2.8} color="#c084fc" />
      <directionalLight position={[-0.9, 0.5, 2.1]} intensity={1.1} color="#ffd984" />
      <directionalLight position={[0.4, -1.8, 2.0]} intensity={0.9} color="#7dd3fc" />

      <GoldenGauntlet
        timelineRef={timelineRef}
        contactPosRef={contactPosRef}
        onAssetReady={onAssetReady}
        onLoadError={onWebGLFailure}
      />
      <CameraController timelineRef={timelineRef} contactPosRef={contactPosRef} />
      <EnergyEffects
        timelineRef={timelineRef}
        contactPosRef={contactPosRef}
        isMobile={isMobile}
      />
    </Canvas>
  );
}
