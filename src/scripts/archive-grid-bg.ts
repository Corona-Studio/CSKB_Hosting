interface GridPulse {
  axis: 'h' | 'v';
  lineIndex: number;
  progress: number;
  speed: number;
  length: number;
  isSignal: boolean;
}

interface GridPalette {
  minorLine: string;
  majorLine: string;
  crosshair: string;
  label: string;
  primary: string;
  signal: string;
}

function readGridPalette(): GridPalette {
  const isDark = document.documentElement.getAttribute('theme-mode') === 'dark';
  const styles = getComputedStyle(document.documentElement);
  const primary = styles.getPropertyValue('--primary').trim() || '#ffb21a';
  const signal = styles.getPropertyValue('--signal').trim() || '#d9f66f';

  if (isDark) {
    return {
      minorLine: 'rgba(243, 238, 226, 0.032)',
      majorLine: 'rgba(243, 238, 226, 0.085)',
      crosshair: 'rgba(255, 178, 26, 0.28)',
      label: 'rgba(180, 172, 155, 0.36)',
      primary,
      signal,
    };
  }

  return {
    minorLine: 'rgba(41, 37, 31, 0.042)',
    majorLine: 'rgba(41, 37, 31, 0.095)',
    crosshair: 'rgba(129, 80, 0, 0.26)',
    label: 'rgba(93, 87, 77, 0.42)',
    primary,
    signal,
  };
}

/**
 * Renders a flat 2D orthographic drafting & technical blueprint grid background
 * with subtle index-scan pulses and pointer intersection reticle.
 */
export function mountArchiveGrid(host: HTMLElement): () => void {
  const canvas = document.createElement('canvas');
  canvas.style.display = 'block';
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  host.appendChild(canvas);

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return () => {
      canvas.remove();
    };
  }

  const MAJOR = 64;
  const MINOR = 16;

  const pulses: GridPulse[] = [
    { axis: 'h', lineIndex: 2, progress: 0.12, speed: 0.048, length: 112, isSignal: false },
    { axis: 'h', lineIndex: 5, progress: 0.65, speed: 0.036, length: 92, isSignal: true },
    { axis: 'v', lineIndex: 4, progress: 0.28, speed: 0.052, length: 84, isSignal: false },
    { axis: 'v', lineIndex: 11, progress: 0.72, speed: 0.041, length: 96, isSignal: false },
    { axis: 'v', lineIndex: 16, progress: 0.15, speed: 0.033, length: 76, isSignal: true },
  ];

  let palette = readGridPalette();
  let width = 0;
  let height = 0;
  let dpr = 1;
  let frame = 0;
  let previous = 0;
  let visible = true;
  let disposed = false;
  let pointer: { x: number; y: number } | null = null;

  const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)');

  const draw = () => {
    if (!width || !height || disposed) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    // 1. Minor 16px drafting grid
    ctx.strokeStyle = palette.minorLine;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = MINOR; x < width; x += MINOR) {
      if (x % MAJOR === 0) continue;
      const px = x + 0.5;
      ctx.moveTo(px, 0);
      ctx.lineTo(px, height);
    }
    for (let y = MINOR; y < height; y += MINOR) {
      if (y % MAJOR === 0) continue;
      const py = y + 0.5;
      ctx.moveTo(0, py);
      ctx.lineTo(width, py);
    }
    ctx.stroke();

    // 2. Major 64px coordinate grid
    ctx.strokeStyle = palette.majorLine;
    ctx.beginPath();
    for (let x = MAJOR; x < width; x += MAJOR) {
      const px = x + 0.5;
      ctx.moveTo(px, 0);
      ctx.lineTo(px, height);
    }
    for (let y = MAJOR; y < height; y += MAJOR) {
      const py = y + 0.5;
      ctx.moveTo(0, py);
      ctx.lineTo(width, py);
    }
    ctx.stroke();

    // 3. Sparse drafting crosshairs & margin coordinate labels
    ctx.strokeStyle = palette.crosshair;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let gx = 1; gx * MAJOR < width; gx += 2) {
      for (let gy = 1; gy * MAJOR < height; gy += 2) {
        const cx = gx * MAJOR + 0.5;
        const cy = gy * MAJOR + 0.5;
        ctx.moveTo(cx - 4, cy);
        ctx.lineTo(cx + 4, cy);
        ctx.moveTo(cx, cy - 4);
        ctx.lineTo(cx, cy + 4);
      }
    }
    ctx.stroke();

    ctx.font = '600 9px monospace';
    ctx.fillStyle = palette.label;
    ctx.textBaseline = 'top';
    for (let gx = 2; gx * MAJOR < width - 48; gx += 3) {
      const code = `KB-${String(gx).padStart(2, '0')}`;
      ctx.fillText(code, gx * MAJOR + 6, 8);
    }
    for (let gy = 1; gy * MAJOR < height - 24; gy += 2) {
      const rowCode = `R${String(gy).padStart(2, '0')}`;
      ctx.fillText(rowCode, Math.max(8, width - 34), gy * MAJOR + 5);
    }

    // 4. Orthogonal index-scan pulses along major grid lines
    const maxCols = Math.max(1, Math.floor(width / MAJOR));
    const maxRows = Math.max(1, Math.floor(height / MAJOR));

    for (const pulse of pulses) {
      ctx.save();
      ctx.strokeStyle = pulse.isSignal ? palette.signal : palette.primary;
      ctx.globalAlpha = pulse.isSignal ? 0.42 : 0.48;
      ctx.lineWidth = 1.5;

      if (pulse.axis === 'h') {
        const y = (pulse.lineIndex % maxRows || 1) * MAJOR + 0.5;
        const headX = pulse.progress * (width + pulse.length) - pulse.length;
        ctx.beginPath();
        ctx.moveTo(Math.max(0, headX), y);
        ctx.lineTo(Math.min(width, headX + pulse.length), y);
        ctx.stroke();
      } else {
        const x = (pulse.lineIndex % maxCols || 1) * MAJOR + 0.5;
        const headY = pulse.progress * (height + pulse.length) - pulse.length;
        ctx.beginPath();
        ctx.moveTo(x, Math.max(0, headY));
        ctx.lineTo(x, Math.min(height, headY + pulse.length));
        ctx.stroke();
      }
      ctx.restore();
    }

    // 5. Pointer proximity intersection reticle (desktop fine pointer only)
    if (pointer && finePointer.matches) {
      const snapX = Math.round(pointer.x / MAJOR) * MAJOR;
      const snapY = Math.round(pointer.y / MAJOR) * MAJOR;
      const dist = Math.hypot(pointer.x - snapX, pointer.y - snapY);
      if (dist < 46 && snapX > 0 && snapX < width && snapY > 0 && snapY < height) {
        const alpha = (1 - dist / 46) * 0.55;
        ctx.save();
        ctx.strokeStyle = palette.primary;
        ctx.globalAlpha = alpha;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(snapX - 28, snapY + 0.5);
        ctx.lineTo(snapX + 28, snapY + 0.5);
        ctx.moveTo(snapX + 0.5, snapY - 28);
        ctx.lineTo(snapX + 0.5, snapY + 28);
        ctx.stroke();

        ctx.fillStyle = palette.primary;
        ctx.fillRect(snapX - 2.5, snapY - 2.5, 5, 5);
        ctx.restore();
      }
    }
  };

  const animate = (now: number) => {
    frame = 0;
    if (disposed || !visible || document.hidden || motionQuery.matches) return;
    const dt = previous ? Math.min((now - previous) / 1000, 0.05) : 0;
    previous = now;
    for (const pulse of pulses) {
      pulse.progress = (pulse.progress + dt * pulse.speed) % 1;
    }
    draw();
    frame = requestAnimationFrame(animate);
  };

  const sync = () => {
    cancelAnimationFrame(frame);
    previous = 0;
    if (disposed || !visible || document.hidden) return;
    if (motionQuery.matches) {
      draw();
    } else {
      frame = requestAnimationFrame(animate);
    }
  };

  const resize = () => {
    if (disposed) return;
    const rect = host.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    width = Math.round(rect.width);
    height = Math.round(rect.height);
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    draw();
  };

  const onPointerMove = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse' || motionQuery.matches) return;
    const rect = host.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    if (x < 0 || y < 0 || x > rect.width || y > rect.height) {
      pointer = null;
      return;
    }
    pointer = { x, y };
  };

  const onPointerLeave = () => {
    pointer = null;
  };

  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(host);

  const intersectionObserver = new IntersectionObserver(([entry]) => {
    visible = entry?.isIntersecting ?? false;
    sync();
  });
  intersectionObserver.observe(host);

  const themeObserver = new MutationObserver(() => {
    palette = readGridPalette();
    draw();
  });
  themeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['theme-mode'],
  });

  window.addEventListener('pointermove', onPointerMove, { passive: true });
  document.addEventListener('pointerleave', onPointerLeave);
  document.addEventListener('visibilitychange', sync);
  motionQuery.addEventListener('change', sync);

  resize();
  sync();

  return () => {
    disposed = true;
    cancelAnimationFrame(frame);
    resizeObserver.disconnect();
    intersectionObserver.disconnect();
    themeObserver.disconnect();
    window.removeEventListener('pointermove', onPointerMove);
    document.removeEventListener('pointerleave', onPointerLeave);
    document.removeEventListener('visibilitychange', sync);
    motionQuery.removeEventListener('change', sync);
    canvas.remove();
  };
}
