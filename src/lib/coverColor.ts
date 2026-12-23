// Browser only. Reads a cover and works out the cloth its spine should be
// bound in, so a book on the shelf matches the edition it is.

import type { SpineColors } from './bookTypes';

const SAMPLE_W = 40;
const SAMPLE_H = 60;

function toHsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h *= 60;
  return [h < 0 ? h + 360 : h, s, l];
}

function toHex(h: number, s: number, l: number): string {
  const a = s * Math.min(l, 1 - l);
  const channel = (n: number) => {
    const k = (n + h / 30) % 12;
    const value = l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(value * 255)
      .toString(16)
      .padStart(2, '0');
  };
  return `#${channel(0)}${channel(8)}${channel(4)}`;
}

// The hue covering the most of the cover, weighted towards strong colour so a
// white title or a black border does not win. The lightness is then held in
// the range cloth comes in, which also keeps the lettering readable.
export function spineFromPixels(data: Uint8ClampedArray): SpineColors {
  const bins = Array.from({ length: 24 }, () => ({ weight: 0, x: 0, y: 0, s: 0, l: 0 }));
  let greyLight = 0;
  let coloured = 0;
  const count = data.length / 4;

  for (let i = 0; i < data.length; i += 4) {
    const [h, s, l] = toHsl(data[i], data[i + 1], data[i + 2]);
    greyLight += l;
    const weight = s * (1 - Math.abs(2 * l - 1));
    if (weight < 0.06) continue;
    coloured += 1;
    const bin = bins[Math.floor(h / 15) % 24];
    const angle = (h * Math.PI) / 180;
    bin.weight += weight;
    // Hue goes round in a circle, so it is averaged as a direction.
    bin.x += Math.cos(angle) * weight;
    bin.y += Math.sin(angle) * weight;
    bin.s += s * weight;
    bin.l += l * weight;
  }

  if (coloured < count * 0.08) {
    const l = Math.min(0.3, Math.max(0.13, greyLight / count));
    return { base: toHex(0, 0, l), edge: toHex(0, 0, l * 0.6), ink: '#e4e4e4' };
  }

  // Judged with its neighbours, or a colour straddling two bins would lose to
  // a smaller one sitting squarely inside a third.
  const score = (i: number) =>
    bins[i].weight + (bins[(i + 1) % 24].weight + bins[(i + 23) % 24].weight) / 2;
  let best = 0;
  for (let i = 1; i < 24; i += 1) if (score(i) > score(best)) best = i;
  if (bins[best].weight === 0) {
    best = bins.reduce((top, bin, i) => (bin.weight > bins[top].weight ? i : top), 0);
  }

  const bin = bins[best];
  const h = ((Math.atan2(bin.y, bin.x) * 180) / Math.PI + 360) % 360;
  const s = Math.min(0.62, Math.max(0.2, bin.s / bin.weight));
  const l = Math.min(0.32, Math.max(0.2, (bin.l / bin.weight) * 0.75));
  return {
    base: toHex(h, s, l),
    edge: toHex(h, s, l * 0.6),
    ink: toHex(h, Math.min(s, 0.5), 0.9),
  };
}

// Null when the image cannot be read. The book then keeps the binding it
// would have had anyway.
export function spineFromCover(url: string): Promise<SpineColors | null> {
  return new Promise((resolve) => {
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.onerror = () => resolve(null);
    image.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = SAMPLE_W;
        canvas.height = SAMPLE_H;
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve(null);
        ctx.drawImage(image, 0, 0, SAMPLE_W, SAMPLE_H);
        resolve(spineFromPixels(ctx.getImageData(0, 0, SAMPLE_W, SAMPLE_H).data));
      } catch {
        resolve(null);
      }
    };
    image.src = url;
  });
}
