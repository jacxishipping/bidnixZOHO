'use client';

import React, { useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import {
  Environment,
  Float,
  useGLTF,
  ContactShadows,
  PresentationControls,
} from '@react-three/drei';
import * as THREE from 'three';

interface InteractiveGavel3DProps {
  scrollProgress?: number;
}

function GavelModel({ scrollProgress }: { scrollProgress: number }) {
  const { scene } = useGLTF('/gavel.glb');
  const groupRef = useRef<THREE.Group>(null);

  useFrame((state) => {
    if (!groupRef.current) return;

    // Smoothly rotate slowly continuously
    const t = state.clock.getElapsedTime();
    groupRef.current.position.y = Math.sin(t * 1.5) * 0.1;
    groupRef.current.rotation.y = t * 0.2;

    // React to scroll progress (tilt back)
    groupRef.current.rotation.x = THREE.MathUtils.lerp(
      groupRef.current.rotation.x,
      scrollProgress * 0.5,
      0.05,
    );
  });

  return (
    <group ref={groupRef} dispose={null} scale={2} position={[0, 0, 0]}>
      <primitive object={scene} />
    </group>
  );
}

export function InteractiveCar3D({ scrollProgress = 0 }: InteractiveGavel3DProps) {
  // Keeping export name InteractiveCar3D so imports don't break but implementing Gavel
  return (
    <div className="relative flex h-full min-h-[380px] w-full cursor-grab items-center justify-center active:cursor-grabbing lg:min-h-[480px]">
      <Canvas shadows dpr={[1, 2]} camera={{ position: [0, 0, 6], fov: 45 }}>
        <color attach="background" args={['transparent']} />

        {/* Crisp lighting setup for a "premium" look */}
        <ambientLight intensity={0.5} />
        <spotLight position={[10, 10, 10]} angle={0.15} penumbra={1} intensity={1} castShadow />
        <pointLight position={[-10, -10, -10]} intensity={0.5} />

        {/* Floating animated container */}
        <PresentationControls
          global
          snap={true}
          rotation={[0.1, -Math.PI / 4, 0]}
          polar={[-Math.PI / 3, Math.PI / 3]}
          azimuth={[-Math.PI / 1.4, Math.PI / 2]}
        >
          <Float speed={2} rotationIntensity={0.5} floatIntensity={1}>
            <GavelModel scrollProgress={scrollProgress} />
          </Float>
        </PresentationControls>

        {/* Soft elegant shadow below the gavel */}
        <ContactShadows
          position={[0, -1.8, 0]}
          opacity={0.6}
          scale={10}
          blur={2.5}
          far={4}
          color="#cca752"
        />

        {/* High quality environment map */}
        <Environment preset="city" />
      </Canvas>

      {/* Interactive Micro-badge Overlay */}
      <div className="glass-panel-light font-grotesk pointer-events-none absolute bottom-4 right-4 flex items-center gap-2 rounded-full border border-border px-3 py-1.5 text-xs text-textSecondary shadow-sm">
        <span className="h-2 w-2 animate-ping rounded-full bg-gold" />
        <span>Live WebGL 3D Gavel Engine</span>
      </div>
    </div>
  );
}
