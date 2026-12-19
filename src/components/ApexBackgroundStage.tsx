import { useEffect, useRef } from 'react';

interface StudioParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  alpha: number;
  phase: number;
  color: 'cyan' | 'gold';
}

interface PulseRing {
  xFrac: number;
  yFrac: number;
  phase: number;
  speed: number;
  maxRadius: number;
  color: 'cyan' | 'gold';
}

const STUDIO_BG_IMAGE = '/src/assets/images/apex_90_host_studio_1797667942319.jpg';

export function ApexBackgroundStage() {
  const stageRef = useRef<HTMLDivElement>(null);
  const photoWrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const photoWrap = photoWrapRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reducedMotionQuery =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;

    let rafId = 0;
    let width = 0;
    let height = 0;
    let dpr = 1;
    let lastTime = performance.now();

    // Subtle pointer parallax target & smoothed offset
    let targetPx = 0;
    let targetPy = 0;
    let px = 0;
    let py = 0;

    const particles: StudioParticle[] = Array.from({ length: 58 }, (_, i) => ({
      x: Math.random(),
      y: Math.random(),
      vx: -0.008 - Math.random() * 0.015,
      vy: -0.007 - Math.random() * 0.013,
      radius: 0.8 + Math.random() * 2.1,
      alpha: 0.16 + Math.random() * 0.42,
      phase: Math.random() * Math.PI * 2,
      color: i % 3 === 0 ? 'gold' : 'cyan',
    }));

    // Ambient broadcast HUD radar pulses positioned on left & right wings away from the host's face
    const pulses: PulseRing[] = [
      { xFrac: 0.16, yFrac: 0.44, phase: 0.0, speed: 0.42, maxRadius: 72, color: 'cyan' },
      { xFrac: 0.22, yFrac: 0.56, phase: 0.52, speed: 0.36, maxRadius: 48, color: 'gold' },
      { xFrac: 0.82, yFrac: 0.48, phase: 0.24, speed: 0.38, maxRadius: 68, color: 'cyan' },
      { xFrac: 0.72, yFrac: 0.32, phase: 0.72, speed: 0.46, maxRadius: 44, color: 'gold' },
    ];

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth || 1280;
      height = window.innerHeight || 720;
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const drawStaticFrame = () => {
      ctx.clearRect(0, 0, width, height);
      if (photoWrap) {
        photoWrap.style.transform = 'translate3d(0, 0, 0)';
      }
    };

    const renderFrame = (now: number) => {
      if (reducedMotionQuery?.matches || document.hidden) {
        drawStaticFrame();
        rafId = 0;
        return;
      }

      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      const t = now * 0.001;

      // Smooth pointer parallax on studio layer
      px += (targetPx - px) * Math.min(1, dt * 4.5);
      py += (targetPy - py) * Math.min(1, dt * 4.5);
      if (photoWrap) {
        const shiftX = (-px * 10).toFixed(2);
        const shiftY = (-py * 6).toFixed(2);
        photoWrap.style.transform = `translate3d(${shiftX}px, ${shiftY}px, 0) scale(1.03)`;
      }

      ctx.clearRect(0, 0, width, height);

      // 1. Subtle breathing floodlight beams from upper studio corners
      const beamPulse = 0.55 + 0.45 * Math.sin(t * 0.75);
      const drawBeam = (ox: number, oy: number, tx: number, ty: number, spread: number, rgb: string, alpha: number) => {
        const grad = ctx.createLinearGradient(ox, oy, tx, ty);
        grad.addColorStop(0, `rgba(${rgb}, ${(alpha * beamPulse).toFixed(3)})`);
        grad.addColorStop(1, `rgba(${rgb}, 0)`);
        ctx.beginPath();
        ctx.moveTo(ox, oy);
        ctx.lineTo(tx - spread, ty);
        ctx.lineTo(tx + spread, ty);
        ctx.closePath();
        ctx.fillStyle = grad;
        ctx.fill();
      };
      const driftX = Math.sin(t * 0.35) * width * 0.05;
      drawBeam(width * 0.14, -10, width * 0.32 + driftX, height * 0.85, width * 0.16, '34, 211, 238', 0.09);
      drawBeam(width * 0.86, -10, width * 0.68 - driftX, height * 0.85, width * 0.16, '250, 204, 21', 0.075);

      // 2. Ambient tactical HUD pulse rings on left & right studio displays
      for (const ring of pulses) {
        const progress = (t * ring.speed + ring.phase) % 1;
        const radius = 6 + progress * ring.maxRadius;
        const fade = (1 - progress) * (1 - progress) * 0.42;
        const cx = ring.xFrac * width - px * 14;
        const cy = ring.yFrac * height - py * 8;
        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0, Math.PI * 2);
        ctx.strokeStyle =
          ring.color === 'gold'
            ? `rgba(250, 204, 21, ${fade.toFixed(3)})`
            : `rgba(34, 211, 238, ${fade.toFixed(3)})`;
        ctx.lineWidth = 1.4;
        ctx.stroke();

        // Inner crisp node dot
        const coreAlpha = 0.25 + 0.35 * Math.sin(t * 3 + ring.phase * 6);
        ctx.beginPath();
        ctx.arc(cx, cy, 2.4, 0, Math.PI * 2);
        ctx.fillStyle =
          ring.color === 'gold'
            ? `rgba(250, 204, 21, ${coreAlpha.toFixed(3)})`
            : `rgba(34, 211, 238, ${coreAlpha.toFixed(3)})`;
        ctx.fill();
      }

      // 3. Subtle glowing equalizer waveform along lower-left and lower-right ticker wings
      const barCount = 16;
      const drawWaveCluster = (startX: number, baseY: number, dir: 1 | -1, baseRgb: string) => {
        for (let i = 0; i < barCount; i += 1) {
          const wave =
            0.25 +
            0.75 *
              Math.abs(Math.sin(t * 3.1 + i * 0.55) * Math.cos(t * 1.4 - i * 0.22));
          const barH = 4 + wave * 20;
          const bx = startX + dir * i * 7;
          ctx.fillStyle = `rgba(${baseRgb}, ${(0.18 + wave * 0.28).toFixed(3)})`;
          ctx.fillRect(bx, baseY - barH * 0.5, 3, barH);
        }
      };
      drawWaveCluster(width * 0.04, height * 0.87, 1, '34, 211, 238');
      drawWaveCluster(width * 0.96, height * 0.87, -1, '250, 204, 21');

      // 4. Floating glowing studio dust particles (cyan & gold)
      for (const p of particles) {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.x < -0.02) p.x = 1.02;
        if (p.y < -0.02) p.y = 1.02;

        const twinkle = 0.5 + 0.5 * Math.sin(t * 2.4 + p.phase);
        const alpha = p.alpha * twinkle;
        const cx = p.x * width - px * (6 + p.radius * 4);
        const cy = p.y * height - py * (4 + p.radius * 3);

        ctx.beginPath();
        ctx.arc(cx, cy, p.radius, 0, Math.PI * 2);
        ctx.fillStyle =
          p.color === 'gold'
            ? `rgba(250, 204, 21, ${alpha.toFixed(3)})`
            : `rgba(34, 211, 238, ${alpha.toFixed(3)})`;
        ctx.fill();
      }

      rafId = window.requestAnimationFrame(renderFrame);
    };

    const startLoop = () => {
      if (reducedMotionQuery?.matches || document.hidden) {
        drawStaticFrame();
        return;
      }
      if (!rafId) {
        lastTime = performance.now();
        rafId = window.requestAnimationFrame(renderFrame);
      }
    };

    const stopLoop = () => {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    const handlePointerMove = (e: PointerEvent | TouchEvent) => {
      if (reducedMotionQuery?.matches) return;
      const clientX =
        'touches' in e && e.touches[0]
          ? e.touches[0].clientX
          : 'clientX' in e
            ? e.clientX
            : null;
      const clientY =
        'touches' in e && e.touches[0]
          ? e.touches[0].clientY
          : 'clientY' in e
            ? e.clientY
            : null;
      if (typeof clientX !== 'number' || typeof clientY !== 'number') return;
      targetPx = Math.max(-1, Math.min(1, (clientX / (width || 1) - 0.5) * 2));
      targetPy = Math.max(-1, Math.min(1, (clientY / (height || 1) - 0.5) * 2));
    };

    const handleVisibility = () => {
      if (document.hidden) stopLoop();
      else startLoop();
    };

    const handleMotionChange = () => {
      if (reducedMotionQuery?.matches) {
        stopLoop();
        drawStaticFrame();
      } else {
        startLoop();
      }
    };

    resize();
    startLoop();

    window.addEventListener('resize', resize, { passive: true });
    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('touchmove', handlePointerMove, { passive: true });
    document.addEventListener('visibilitychange', handleVisibility);
    reducedMotionQuery?.addEventListener?.('change', handleMotionChange);

    return () => {
      stopLoop();
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('touchmove', handlePointerMove);
      document.removeEventListener('visibilitychange', handleVisibility);
      reducedMotionQuery?.removeEventListener?.('change', handleMotionChange);
    };
  }, []);

  return (
    <div ref={stageRef} className="apex-bg-stage" aria-hidden="true">
      <div ref={photoWrapRef} className="apex-bg-photo-wrap">
        <img
          src={STUDIO_BG_IMAGE}
          alt=""
          referrerPolicy="no-referrer"
          className="apex-bg-photo"
        />
      </div>
      <div className="apex-bg-scan-sweep" />
      <canvas ref={canvasRef} className="apex-bg-canvas apex-bg-canvas-active" aria-hidden="true" />
      <div className="apex-bg-vignette" />
    </div>
  );
}
