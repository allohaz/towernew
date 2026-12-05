import { lerp, mulberry32 } from './math';

const fade = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);

function grad(h: number, x: number, y: number): number {
  switch (h & 7) {
    case 0: return x + y;
    case 1: return -x + y;
    case 2: return x - y;
    case 3: return -x - y;
    case 4: return x;
    case 5: return -x;
    case 6: return y;
    default: return -y;
  }
}

/** Классический 2D-шум Перлина с зерном. perlin() возвращает значение в диапазоне 0..1. */
export class Noise {
  private p = new Uint8Array(512);

  constructor(seed: number) {
    const r = mulberry32(seed);
    const a: number[] = [];
    for (let i = 0; i < 256; i++) a.push(i);
    for (let i = 255; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      const t = a[i]; a[i] = a[j]; a[j] = t;
    }
    for (let i = 0; i < 512; i++) this.p[i] = a[i & 255];
  }

  perlin(x: number, y: number): number {
    const X = Math.floor(x), Y = Math.floor(y);
    const xf = x - X, yf = y - Y;
    const xi = X & 255, yi = Y & 255;
    const u = fade(xf), v = fade(yf);
    const p = this.p;
    const aa = p[p[xi] + yi], ab = p[p[xi] + yi + 1];
    const ba = p[p[xi + 1] + yi], bb = p[p[xi + 1] + yi + 1];
    const x1 = lerp(grad(aa, xf, yf), grad(ba, xf - 1, yf), u);
    const x2 = lerp(grad(ab, xf, yf - 1), grad(bb, xf - 1, yf - 1), u);
    const r = lerp(x1, x2, v) * 0.5 + 0.5;
    return r < 0 ? 0 : r > 1 ? 1 : r;
  }

  fbm(x: number, y: number, octaves: number): number {
    let sum = 0, amp = 1, norm = 0;
    for (let i = 0; i < octaves; i++) {
      sum += amp * this.perlin(x, y);
      norm += amp;
      x *= 2; y *= 2; amp *= 0.5;
    }
    return sum / norm;
  }

  ridged(x: number, y: number, octaves: number): number {
    let sum = 0, amp = 1, norm = 0;
    for (let i = 0; i < octaves; i++) {
      const n = 1 - Math.abs(2 * this.perlin(x + 71.3, y + 33.7) - 1);
      sum += amp * n * n;
      norm += amp;
      x *= 2.1; y *= 2.1; amp *= 0.5;
    }
    return sum / norm;
  }
}
