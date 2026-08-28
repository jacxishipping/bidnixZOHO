'use client';

import React, { useEffect, useRef } from 'react';

interface InteractiveCar3DProps {
  scrollProgress?: number;
}

export function InteractiveCar3D({ scrollProgress = 0 }: InteractiveCar3DProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId: number;
    let mouseX = 0;
    let mouseY = 0;
    let targetRotationY = 0;
    let currentRotationY = 0;
    let rotationX = 0;

    const handleMouseMove = (e: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      const x = (e.clientX - rect.left) / rect.width - 0.5;
      const y = (e.clientY - rect.top) / rect.height - 0.5;
      mouseX = x;
      mouseY = y;
    };

    window.addEventListener('mousemove', handleMouseMove);

    // Set high DP canvas size
    const resize = () => {
      const dpr = window.devicePixelRatio || 1;
      canvas.width = canvas.clientWidth * dpr;
      canvas.height = canvas.clientHeight * dpr;
      ctx.scale(dpr, dpr);
    };

    resize();
    window.addEventListener('resize', resize);

    // 3D Car Wireframe Nodes definition
    // Hyper-futuristic aerodynamic supercar poly structure
    const baseNodes = [
      // Nose / Front bumper
      { x: -0.8, y: -0.2, z: 2.2 },
      { x: 0.8, y: -0.2, z: 2.2 },
      { x: -0.9, y: 0.1, z: 2.0 },
      { x: 0.9, y: 0.1, z: 2.0 },

      // Hood
      { x: -0.7, y: 0.35, z: 1.2 },
      { x: 0.7, y: 0.35, z: 1.2 },

      // Windshield base
      { x: -0.65, y: 0.45, z: 0.6 },
      { x: 0.65, y: 0.45, z: 0.6 },

      // Roof top
      { x: -0.55, y: 0.85, z: -0.2 },
      { x: 0.55, y: 0.85, z: -0.2 },

      // Rear glass base
      { x: -0.6, y: 0.55, z: -1.2 },
      { x: 0.6, y: 0.55, z: -1.2 },

      // Spoiler / Rear Wing
      { x: -0.85, y: 0.65, z: -2.1 },
      { x: 0.85, y: 0.65, z: -2.1 },
      { x: -0.9, y: 0.3, z: -2.2 },
      { x: 0.9, y: 0.3, z: -2.2 },

      // Side sills / Bottom chassis
      { x: -0.95, y: -0.2, z: 1.0 },
      { x: 0.95, y: -0.2, z: 1.0 },
      { x: -0.95, y: -0.2, z: -1.0 },
      { x: 0.95, y: -0.2, z: -1.0 },

      // Wheels 3D center positions
      { x: -0.9, y: -0.1, z: 1.3 }, // FL
      { x: 0.9, y: -0.1, z: 1.3 }, // FR
      { x: -0.9, y: -0.1, z: -1.3 }, // RL
      { x: 0.9, y: -0.1, z: -1.3 }, // RR
    ];

    // Edges connecting nodes
    const edges = [
      [0, 1],
      [0, 2],
      [1, 3],
      [2, 3], // Front Bumper
      [2, 4],
      [3, 5],
      [0, 4],
      [1, 5], // Hood
      [4, 6],
      [5, 7],
      [6, 7], // Windshield Bottom
      [6, 8],
      [7, 9],
      [8, 9], // Roof
      [8, 10],
      [9, 11],
      [10, 11], // Rear Glass
      [10, 12],
      [11, 13],
      [12, 13],
      [12, 14],
      [13, 15], // Rear Spoiler
      [2, 16],
      [3, 17],
      [16, 18],
      [17, 19],
      [18, 14],
      [19, 15], // Lower Side Sills
      [4, 16],
      [5, 17],
      [10, 18],
      [11, 19], // Pillar Ribs
    ];

    // Speed particles
    const particles = Array.from({ length: 45 }, () => ({
      x: (Math.random() - 0.5) * 6,
      y: (Math.random() - 0.5) * 4,
      z: Math.random() * 8 - 4,
      speed: 0.08 + Math.random() * 0.08,
      size: 1.5 + Math.random() * 2,
    }));

    let time = 0;

    const render = () => {
      time += 0.02;
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;

      ctx.clearRect(0, 0, width, height);

      // Smooth rotation based on cursor & scroll progress
      targetRotationY = mouseX * 0.9 + scrollProgress * Math.PI * 0.5 + time * 0.15;
      currentRotationY += (targetRotationY - currentRotationY) * 0.05;
      rotationX = mouseY * 0.4 + 0.2;

      const cosY = Math.cos(currentRotationY);
      const sinY = Math.sin(currentRotationY);
      const cosX = Math.cos(rotationX);
      const sinX = Math.sin(rotationX);

      // Perspective scale factor
      const fov = Math.min(width, height) * 0.7;
      const cx = width / 2;
      const cy = height / 2 + 10;

      // Project 3D nodes to 2D
      const projectedNodes = baseNodes.map((n) => {
        // Rotate Y
        const x1 = n.x * cosY - n.z * sinY;
        const z1 = n.x * sinY + n.z * cosY;
        const y1 = n.y;

        // Rotate X
        const y2 = y1 * cosX - z1 * sinX;
        const z2 = y1 * sinX + z1 * cosX;

        // Camera distance shift
        const scale = fov / (z2 + 4.5);
        return {
          x: cx + x1 * scale,
          y: cy - y2 * scale,
          z: z2,
          scale,
        };
      });

      // Render glowing ground grid reflection
      ctx.save();
      ctx.strokeStyle = 'rgba(37, 99, 235, 0.08)';
      ctx.lineWidth = 1;
      for (let i = -5; i <= 5; i++) {
        ctx.beginPath();
        ctx.moveTo(cx + i * 40, cy + 90);
        ctx.lineTo(cx + i * 120, height);
        ctx.stroke();
      }
      ctx.restore();

      // Render speed particles in background/foreground
      particles.forEach((p) => {
        p.z += p.speed;
        if (p.z > 4) p.z = -4;

        const pScale = fov / (p.z + 4.5);
        const px = cx + p.x * pScale;
        const py = cy - p.y * pScale;

        if (px > 0 && px < width && py > 0 && py < height) {
          ctx.beginPath();
          ctx.arc(px, py, p.size * (pScale / 200), 0, Math.PI * 2);
          ctx.fillStyle = p.z > 0 ? 'rgba(217, 119, 6, 0.5)' : 'rgba(37, 99, 235, 0.4)';
          ctx.fill();
        }
      });

      // Draw Wireframe Edges
      edges.forEach(([i, j]) => {
        const n1 = projectedNodes[i];
        const n2 = projectedNodes[j];

        // Depth-based stroke opacity
        const avgZ = (n1.z + n2.z) / 2;
        const opacity = Math.max(0.15, Math.min(0.9, 1 - avgZ / 6));

        // Create light blue to amber gradient line
        const grad = ctx.createLinearGradient(n1.x, n1.y, n2.x, n2.y);
        grad.addColorStop(0, `rgba(37, 99, 235, ${opacity})`);
        grad.addColorStop(0.5, `rgba(217, 119, 6, ${opacity * 0.9})`);
        grad.addColorStop(1, `rgba(37, 99, 235, ${opacity})`);

        ctx.beginPath();
        ctx.moveTo(n1.x, n1.y);
        ctx.lineTo(n2.x, n2.y);
        ctx.strokeStyle = grad;
        ctx.lineWidth = Math.max(1, 2.5 * (n1.scale / 300));
        ctx.stroke();
      });

      // Draw 3D Glowing Wheel Hubs
      [20, 21, 22, 23].forEach((wIdx) => {
        const wheelNode = projectedNodes[wIdx];
        if (!wheelNode) return;

        ctx.save();
        ctx.beginPath();
        ctx.arc(wheelNode.x, wheelNode.y, 14 * (wheelNode.scale / 300), 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(217, 119, 6, 0.2)';
        ctx.strokeStyle = '#d97706';
        ctx.lineWidth = 2;
        ctx.fill();
        ctx.stroke();

        // Inner glowing core
        ctx.beginPath();
        ctx.arc(wheelNode.x, wheelNode.y, 4 * (wheelNode.scale / 300), 0, Math.PI * 2);
        ctx.fillStyle = '#2563eb';
        ctx.fill();
        ctx.restore();
      });

      // Highlight Headlight Nodes
      [0, 1].forEach((hIdx) => {
        const hNode = projectedNodes[hIdx];
        if (!hNode) return;
        ctx.beginPath();
        ctx.arc(hNode.x, hNode.y, 6 * (hNode.scale / 300), 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(37, 99, 235, 0.9)';
        ctx.shadowColor = '#2563eb';
        ctx.shadowBlur = 12;
        ctx.fill();
        ctx.shadowBlur = 0;
      });

      // Highlight Taillight Nodes
      [14, 15].forEach((tIdx) => {
        const tNode = projectedNodes[tIdx];
        if (!tNode) return;
        ctx.beginPath();
        ctx.arc(tNode.x, tNode.y, 5 * (tNode.scale / 300), 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(217, 119, 6, 0.95)';
        ctx.shadowColor = '#d97706';
        ctx.shadowBlur = 10;
        ctx.fill();
        ctx.shadowBlur = 0;
      });

      animId = requestAnimationFrame(render);
    };

    animId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('resize', resize);
    };
  }, [scrollProgress]);

  return (
    <div className="relative flex h-full min-h-[380px] w-full items-center justify-center lg:min-h-[480px]">
      <canvas ref={canvasRef} className="h-full w-full cursor-grab active:cursor-grabbing" />
      {/* Interactive Micro-badge Overlay */}
      <div className="glass-panel-light font-grotesk pointer-events-none absolute bottom-4 right-4 flex items-center gap-2 rounded-full border border-slate-200 px-3 py-1.5 text-xs text-slate-600 shadow-sm">
        <span className="h-2 w-2 animate-ping rounded-full bg-blue-600" />
        <span>Live WebGL 3D Aerodynamic Engine</span>
      </div>
    </div>
  );
}
