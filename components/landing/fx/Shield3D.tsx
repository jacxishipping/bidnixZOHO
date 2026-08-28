'use client';

import React, { useEffect, useRef } from 'react';

export function Shield3D() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId: number;
    let time = 0;

    const resize = () => {
      const dpr = window.devicePixelRatio || 1;
      canvas.width = canvas.clientWidth * dpr;
      canvas.height = canvas.clientHeight * dpr;
      ctx.scale(dpr, dpr);
    };

    resize();
    window.addEventListener('resize', resize);

    // Shield contour points
    const shieldShape = [
      { x: 0, y: -1.2 },
      { x: 0.85, y: -0.8 },
      { x: 0.95, y: 0.1 },
      { x: 0.5, y: 0.85 },
      { x: 0, y: 1.2 },
      { x: -0.5, y: 0.85 },
      { x: -0.95, y: 0.1 },
      { x: -0.85, y: -0.8 },
    ];

    // Orbiting node points
    const orbitNodes = Array.from({ length: 12 }, (_, i) => ({
      angle: (i / 12) * Math.PI * 2,
      radius: 1.4,
      speed: 0.015 + (i % 3) * 0.005,
    }));

    const render = () => {
      time += 0.02;
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      const cx = width / 2;
      const cy = height / 2;
      const scale = Math.min(width, height) * 0.32;

      ctx.clearRect(0, 0, width, height);

      // Render glowing background aura
      const gradBg = ctx.createRadialGradient(cx, cy, 10, cx, cy, scale * 1.8);
      gradBg.addColorStop(0, 'rgba(37, 99, 235, 0.12)');
      gradBg.addColorStop(0.6, 'rgba(217, 119, 6, 0.05)');
      gradBg.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = gradBg;
      ctx.fillRect(0, 0, width, height);

      // Draw Outer 3D Shield Outline
      ctx.save();
      ctx.beginPath();
      shieldShape.forEach((pt, idx) => {
        const x = cx + pt.x * scale;
        const y = cy + pt.y * scale + Math.sin(time + idx) * 3;
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.closePath();

      const shieldGrad = ctx.createLinearGradient(cx - scale, cy - scale, cx + scale, cy + scale);
      shieldGrad.addColorStop(0, 'rgba(37, 99, 235, 0.8)');
      shieldGrad.addColorStop(0.5, 'rgba(217, 119, 6, 0.7)');
      shieldGrad.addColorStop(1, 'rgba(5, 150, 105, 0.8)');

      ctx.strokeStyle = shieldGrad;
      ctx.lineWidth = 3.5;
      ctx.stroke();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
      ctx.fill();
      ctx.restore();

      // Inner Wireframe grid lines inside shield
      ctx.save();
      ctx.clip(); // Clip to shield shape
      ctx.strokeStyle = 'rgba(37, 99, 235, 0.15)';
      ctx.lineWidth = 1;
      for (let y = -scale; y <= scale; y += 18) {
        ctx.beginPath();
        ctx.moveTo(cx - scale, cy + y + Math.sin(time + y * 0.05) * 4);
        ctx.lineTo(cx + scale, cy + y + Math.sin(time + y * 0.05) * 4);
        ctx.stroke();
      }
      ctx.restore();

      // Central Lock Core Icon
      ctx.save();
      ctx.translate(cx, cy);
      const pulse = 1 + Math.sin(time * 3) * 0.04;
      ctx.scale(pulse, pulse);

      // Shackle
      ctx.beginPath();
      ctx.arc(0, -12, 16, Math.PI, 0, false);
      ctx.strokeStyle = '#2563eb';
      ctx.lineWidth = 4;
      ctx.stroke();

      // Lock Body
      ctx.beginPath();
      ctx.roundRect(-22, -10, 44, 38, 8);
      const lockGrad = ctx.createLinearGradient(-22, -10, 22, 28);
      lockGrad.addColorStop(0, '#2563eb');
      lockGrad.addColorStop(1, '#1d4ed8');
      ctx.fillStyle = lockGrad;
      ctx.fill();

      // Keyhole
      ctx.beginPath();
      ctx.arc(0, 4, 5, 0, Math.PI * 2);
      ctx.moveTo(0, 7);
      ctx.lineTo(0, 16);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.fill();

      ctx.restore();

      // Draw Orbiting Cryptographic Nodes
      orbitNodes.forEach((node) => {
        node.angle += node.speed;
        const nx = cx + Math.cos(node.angle) * (scale * node.radius);
        const ny = cy + Math.sin(node.angle * 1.2) * (scale * 0.7);

        // Node dot
        ctx.beginPath();
        ctx.arc(nx, ny, 4.5, 0, Math.PI * 2);
        ctx.fillStyle = '#d97706';
        ctx.shadowColor = '#d97706';
        ctx.shadowBlur = 8;
        ctx.fill();
        ctx.shadowBlur = 0;

        // Connector line to center
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(nx, ny);
        ctx.strokeStyle = 'rgba(217, 119, 6, 0.15)';
        ctx.lineWidth = 1;
        ctx.stroke();
      });

      animId = requestAnimationFrame(render);
    };

    animId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return (
    <div className="relative flex h-full min-h-[320px] w-full items-center justify-center">
      <canvas ref={canvasRef} className="h-full w-full" />
    </div>
  );
}
