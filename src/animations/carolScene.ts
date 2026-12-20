import type { AnimationIntensity } from './types';

/**
 * Christmas night: the star over Bethlehem, snow falling past it, pines and
 * the town's lit windows along the bottom of the screen.
 *
 * Plain canvas code with no React, so the projection window can run it too:
 * it draws with the canvas's own window, whichever window that is.
 */

export interface CarolScene {
  stop(): void;
}

const STARS: Record<AnimationIntensity, number> = { light: 60, normal: 100, heavy: 150 };
const FLAKES: Record<AnimationIntensity, number> = { light: 55, normal: 110, heavy: 190 };

/** Where things sit, as shares of the screen */
const STAR = { x: 0.9, y: 0.14 };
const TOWN = { from: 0.66, to: 0.945 };

/** Repeatable randomness, so the town and the sky stay put when the window resizes */
function seeded(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Twinkle {
  x: number;
  y: number;
  size: number;
  alpha: number;
  speed: number;
  phase: number;
}

interface Flake {
  x: number;
  y: number;
  /** 0 far away, 1 close to the viewer */
  depth: number;
  phase: number;
}

interface Lamp {
  x: number;
  y: number;
  w: number;
  h: number;
  phase: number;
}

/** The star with its long rays, painted once and stamped each frame */
function paintStar(doc: Document, size: number): HTMLCanvasElement {
  const sprite = doc.createElement('canvas');
  sprite.width = size;
  sprite.height = size;
  const ctx = sprite.getContext('2d')!;
  const c = size / 2;

  const halo = ctx.createRadialGradient(c, c, 0, c, c, c);
  halo.addColorStop(0, 'rgba(170, 195, 255, 0.16)');
  halo.addColorStop(0.4, 'rgba(150, 180, 255, 0.05)');
  halo.addColorStop(1, 'rgba(150, 180, 255, 0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, size, size);

  const glow = ctx.createRadialGradient(c, c, 0, c, c, size * 0.11);
  glow.addColorStop(0, 'rgba(255, 246, 220, 0.75)');
  glow.addColorStop(0.3, 'rgba(255, 232, 180, 0.28)');
  glow.addColorStop(1, 'rgba(255, 232, 180, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, size, size);

  // Tapered rays: the long one reaches down towards the town
  const ray = (angle: number, length: number, width: number, alpha: number) => {
    ctx.save();
    ctx.translate(c, c);
    ctx.rotate(angle);
    const fade = ctx.createLinearGradient(0, 0, 0, length);
    fade.addColorStop(0, `rgba(255, 248, 226, ${alpha})`);
    fade.addColorStop(1, 'rgba(255, 248, 226, 0)');
    ctx.fillStyle = fade;
    ctx.beginPath();
    ctx.moveTo(-width, 0);
    ctx.lineTo(0, length);
    ctx.lineTo(width, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };
  const w = Math.max(1.2, size * 0.004);
  ray(0, size * 0.4, w, 0.8); // down
  ray(Math.PI, size * 0.2, w, 0.8); // up
  ray(Math.PI / 2, size * 0.15, w, 0.7);
  ray(-Math.PI / 2, size * 0.15, w, 0.7);
  for (const a of [0.25, 0.75, 1.25, 1.75]) ray(Math.PI * a, size * 0.055, w * 0.8, 0.5);

  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(c, c, Math.max(1.6, size * 0.006), 0, Math.PI * 2);
  ctx.fill();
  return sprite;
}

export function startCarolScene(
  canvas: HTMLCanvasElement,
  { intensity, wind = () => 0 }: { intensity: AnimationIntensity; wind?: () => number }
): CarolScene {
  const doc = canvas.ownerDocument;
  const view = doc.defaultView!;
  const ctx = canvas.getContext('2d')!;
  let width = 0;
  let height = 0;
  let sky: HTMLCanvasElement | null = null;
  let land: HTMLCanvasElement | null = null;
  let star: HTMLCanvasElement | null = null;
  let twinkles: Twinkle[] = [];
  let lamps: Lamp[] = [];
  let flakes: Flake[] = [];
  let frame = 0;
  let last = 0;
  let time = 0;

  /** Top of each ridge at x, as a share of the height */
  const farRidge = (x: number) => 0.9 - 0.028 * Math.sin((x / width) * Math.PI * 2.1 + 1) - 0.01 * Math.sin((x / width) * Math.PI * 5.3);
  const townRidge = (x: number) => 0.935 - 0.022 * Math.sin((x / width) * Math.PI * 1.3 + 0.5);
  const snowRidge = (x: number) => 0.962 - 0.016 * Math.sin((x / width) * Math.PI * 1.7 + 2.2);

  const ridge = (g: CanvasRenderingContext2D, top: (x: number) => number, fill: string | CanvasGradient, rim: string) => {
    g.beginPath();
    g.moveTo(0, height);
    for (let x = 0; x <= width + 8; x += 8) g.lineTo(x, top(x) * height);
    g.lineTo(width, height);
    g.closePath();
    g.fillStyle = fill;
    g.fill();
    // Snow catching the starlight along the crest
    g.beginPath();
    for (let x = 0; x <= width + 8; x += 8) g.lineTo(x, top(x) * height);
    g.strokeStyle = rim;
    g.lineWidth = Math.max(1, height / 540);
    g.stroke();
  };

  const pine = (g: CanvasRenderingContext2D, x: number, base: number, tall: number) => {
    const tiers = 5;
    const spread = tall * 0.26;
    g.fillStyle = '#040915';
    g.fillRect(x - tall * 0.02, base - tall * 0.12, tall * 0.04, tall * 0.14);
    for (let i = 0; i < tiers; i++) {
      const t = i / tiers;
      const top = base - tall + t * tall * 0.78;
      const bottom = top + tall * 0.34;
      const half = spread * (0.3 + t * 0.7);
      g.fillStyle = '#040915';
      g.beginPath();
      g.moveTo(x, top);
      g.lineTo(x + half, bottom);
      g.lineTo(x - half, bottom);
      g.closePath();
      g.fill();
      // Snow lying on the starlit side of each bough
      g.strokeStyle = 'rgba(206, 220, 255, 0.34)';
      g.lineWidth = Math.max(1, tall / 110);
      g.beginPath();
      g.moveTo(x + half * 0.08, top + (bottom - top) * 0.08);
      g.lineTo(x + half * 0.92, bottom - (bottom - top) * 0.06);
      g.stroke();
    }
  };

  const paintLand = () => {
    land = doc.createElement('canvas');
    land.width = width;
    land.height = height;
    const g = land.getContext('2d')!;
    const random = seeded(2512);
    const u = height / 100;
    lamps = [];

    const far = g.createLinearGradient(0, height * 0.86, 0, height);
    far.addColorStop(0, '#15295a');
    far.addColorStop(1, '#0c1a3d');
    ridge(g, farRidge, far, 'rgba(170, 195, 250, 0.1)');

    // Bethlehem: flat roofs, a few domes, one watchtower
    g.fillStyle = '#050b1d';
    const towerAt = 5 + Math.floor(random() * 4);
    let n = 0;
    for (let x = width * TOWN.from; x < width * TOWN.to; n++) {
      const tower = n === towerAt;
      const w = (tower ? 1.5 : 2 + random() * 2.2) * u;
      const h = (tower ? 9.5 : 2.6 + random() * 3.6) * u;
      const ground = townRidge(x + w / 2) * height;
      const top = ground - h;
      g.fillRect(x, top, w + 1, h + 3 * u);
      if (!tower && random() < 0.34) {
        g.beginPath();
        g.arc(x + w / 2, top, w * 0.36, Math.PI, 0);
        g.fill();
      }
      if (tower) g.fillRect(x - 0.25 * u, top - 0.5 * u, w + 0.5 * u, 0.7 * u);
      if (tower || random() < 0.72) {
        lamps.push({ x: x + w * (0.3 + random() * 0.3), y: top + h * (0.3 + random() * 0.25), w: Math.max(1.5, 0.34 * u), h: Math.max(2, 0.6 * u), phase: random() * 6.28 });
      }
      x += w + random() * 0.5 * u;
    }
    ridge(g, townRidge, '#0b1737', 'rgba(170, 195, 250, 0.1)');

    // Pines to either side, leaving the middle clear for the words
    const trees: [number, number][] = [
      [0.035, 17], [0.085, 12.5], [0.128, 8.5], [0.172, 6], [0.978, 11],
    ];
    for (const [at, tall] of trees) pine(g, width * at, snowRidge(width * at) * height + u, tall * u * (0.9 + random() * 0.2));

    const snow = g.createLinearGradient(0, height * 0.93, 0, height);
    snow.addColorStop(0, '#3b5394');
    snow.addColorStop(1, '#1a2a56');
    ridge(g, snowRidge, snow, 'rgba(214, 226, 255, 0.42)');
  };

  const paintSky = () => {
    sky = doc.createElement('canvas');
    sky.width = width;
    sky.height = height;
    const g = sky.getContext('2d')!;
    // Lamplight rising from the town
    const cx = width * (TOWN.from + TOWN.to) * 0.5;
    const warm = g.createRadialGradient(cx, height, 0, cx, height, height * 0.5);
    warm.addColorStop(0, 'rgba(255, 186, 110, 0.2)');
    warm.addColorStop(1, 'rgba(255, 186, 110, 0)');
    g.fillStyle = warm;
    g.fillRect(0, 0, width, height);
  };

  const resize = () => {
    width = view.innerWidth;
    height = view.innerHeight;
    canvas.width = width;
    canvas.height = height;

    paintSky();
    paintLand();
    star = paintStar(doc, Math.round(Math.min(width, height) * 0.62));

    const random = seeded(1225);
    twinkles = Array.from({ length: STARS[intensity] }, () => ({
      x: random() * width,
      y: random() * height * 0.72,
      size: 0.5 + random() * 1.1,
      alpha: 0.25 + random() * 0.6,
      speed: 0.0006 + random() * 0.0016,
      phase: random() * 6.28,
    }));
    flakes = Array.from({ length: FLAKES[intensity] }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      depth: Math.random(),
      phase: Math.random() * 6.28,
    }));
  };

  const tick = (now: number) => {
    const dt = last ? Math.min(now - last, 50) : 16;
    last = now;
    time += dt;
    ctx.clearRect(0, 0, width, height);
    if (sky) ctx.drawImage(sky, 0, 0);

    ctx.fillStyle = '#eef3ff';
    for (const s of twinkles) {
      ctx.globalAlpha = s.alpha * (0.55 + 0.45 * Math.sin(time * s.speed + s.phase));
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.size, 0, Math.PI * 2);
      ctx.fill();
    }

    if (star) {
      ctx.globalAlpha = 0.86 + 0.14 * Math.sin(time * 0.0011);
      ctx.drawImage(star, width * STAR.x - star.width / 2, height * STAR.y - star.height / 2);
    }
    ctx.globalAlpha = 1;
    if (land) ctx.drawImage(land, 0, 0);

    // Windows: lamplight that wavers a little
    for (const l of lamps) {
      ctx.fillStyle = `rgba(255, 205, 120, ${0.72 + 0.28 * Math.sin(time * 0.0021 + l.phase)})`;
      ctx.fillRect(l.x, l.y, l.w, l.h);
    }

    const breeze = wind();
    ctx.fillStyle = '#ffffff';
    for (const f of flakes) {
      f.y += (0.014 + f.depth * 0.034) * dt;
      f.x += (Math.sin(time * 0.0008 + f.phase) * 0.012 + breeze * (0.1 + f.depth * 0.25)) * dt;
      if (f.y > height + 6) {
        f.y = -6;
        f.x = Math.random() * width;
      }
      if (f.x < -6) f.x = width + 6;
      else if (f.x > width + 6) f.x = -6;
      ctx.globalAlpha = 0.3 + f.depth * 0.5;
      ctx.beginPath();
      ctx.arc(f.x, f.y, 0.8 + f.depth * 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    frame = view.requestAnimationFrame(tick);
  };

  resize();
  view.addEventListener('resize', resize);
  frame = view.requestAnimationFrame(tick);

  return {
    stop() {
      view.cancelAnimationFrame(frame);
      view.removeEventListener('resize', resize);
      ctx.clearRect(0, 0, width, height);
    },
  };
}
