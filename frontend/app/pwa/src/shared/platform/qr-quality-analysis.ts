export type QrGuidance =
  'search' | 'dark' | 'glare' | 'small' | 'blur' | 'motion' | 'near' | 'clipped' | 'tilt' | 'ready';
interface QrBox {
  x: number;
  y: number;
  w: number;
  h: number;
  ppm: number;
  tilt: number;
  score: number;
}
interface Finder {
  x: number;
  y: number;
  m: number;
  n: number;
}
interface Metrics {
  p90: number;
  contrast: number;
  sharpness: number;
  gradient: number;
  bright: number;
  flatBright: number;
}
// Lightweight, bounded heuristics. Thresholds require physical-device calibration.
function gray(image: ImageData, maxSide = 1920) {
  const scale = Math.min(1, maxSide / Math.max(image.width, image.height));
  const w = Math.max(1, Math.round(image.width * scale)),
    h = Math.max(1, Math.round(image.height * scale));
  const a = new Uint8Array(w * h),
    hist = new Uint32Array(256);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i =
        (Math.min(image.height - 1, Math.floor(y / scale)) * image.width +
          Math.min(image.width - 1, Math.floor(x / scale))) *
        4;
      const v = Math.round(0.299 * image.data[i]! + 0.587 * image.data[i + 1]! + 0.114 * image.data[i + 2]!);
      a[y * w + x] = v;
      hist[v]!++;
    }
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += hist[i]! * i;
  let count = 0,
    partial = 0,
    best = -1,
    threshold = 127;
  for (let i = 0; i < 255; i++) {
    count += hist[i]!;
    partial += hist[i]! * i;
    if (!count || count === a.length) continue;
    const variance = count * (a.length - count) * (partial / count - (sum - partial) / (a.length - count)) ** 2;
    if (variance > best) {
      best = variance;
      threshold = i;
    }
  }
  return { a, w, h, scale, threshold };
}
function ratio(r: number[]) {
  const m = r.reduce((a, b) => a + b, 0) / 7;
  return m >= 1 && r.every((n, i) => Math.abs(n - (i === 2 ? 3 : 1) * m) < m * 0.85);
}
export function locate(image: ImageData) {
  const { a, w, h, scale, threshold } = gray(image),
    candidates: Finder[] = [];
  const black = (x: number, y: number) => x >= 0 && x < w && y >= 0 && y < h && a[y * w + x]! <= threshold;
  for (let y = 1; y < h - 1; y += 2) {
    const runs: Array<{ start: number; n: number; color: boolean }> = [];
    let start = 0,
      color = black(0, y);
    for (let x = 1; x <= w; x++)
      if (x === w || black(x, y) !== color) {
        runs.push({ start, n: x - start, color });
        if (runs.length > 5) runs.shift();
        if (runs.length === 5 && runs[0]!.color && ratio(runs.map((r) => r.n))) {
          const cx = Math.round(runs[2]!.start + (runs[2]!.n - 1) / 2),
            v = [0, 0, 0, 0, 0];
          let yy = y;
          while (yy >= 0 && black(cx, yy)) {
            v[2]!++;
            yy--;
          }
          while (yy >= 0 && !black(cx, yy) && v[1]! < runs[2]!.n * 2) {
            v[1]!++;
            yy--;
          }
          while (yy >= 0 && black(cx, yy) && v[0]! < runs[2]!.n * 2) {
            v[0]!++;
            yy--;
          }
          const top = yy + 1;
          yy = y + 1;
          while (yy < h && black(cx, yy)) {
            v[2]!++;
            yy++;
          }
          while (yy < h && !black(cx, yy) && v[3]! < runs[2]!.n * 2) {
            v[3]!++;
            yy++;
          }
          while (yy < h && black(cx, yy) && v[4]! < runs[2]!.n * 2) {
            v[4]!++;
            yy++;
          }
          if (ratio(v)) {
            const m = v.reduce((a, b) => a + b, 0) / 7,
              cy = top + v[0]! + v[1]! + (v[2]! - 1) / 2;
            const existing = candidates.find((c) => Math.hypot(c.x - cx, c.y - cy) < m * 2);
            if (existing) {
              existing.n++;
            } else if (candidates.length < 40) candidates.push({ x: cx, y: cy, m, n: 1 });
          }
        }
        start = x;
        color = !color;
      }
  }
  const c = candidates
    .filter((c) => c.n >= 2)
    .sort((a, b) => b.n - a.n)
    .slice(0, 16);
  let best: QrBox | null = null;
  for (let i = 0; i < c.length; i++)
    for (let j = 0; j < c.length; j++)
      for (let k = j + 1; k < c.length; k++) {
        if (i === j || i === k) continue;
        const o = c[i]!,
          u = c[j]!,
          v = c[k]!;
        const ux = u.x - o.x,
          uy = u.y - o.y,
          vx = v.x - o.x,
          vy = v.y - o.y,
          du = Math.hypot(ux, uy),
          dv = Math.hypot(vx, vy);
        const m = (o.m + u.m + v.m) / 3,
          cos = Math.abs((ux * vx + uy * vy) / (du * dv));
        if (
          cos > 0.28 ||
          Math.min(du, dv) / Math.max(du, dv) < 0.55 ||
          Math.min(du, dv) / m < 14 ||
          Math.max(o.m, u.m, v.m) / Math.min(o.m, u.m, v.m) > 1.8
        )
          continue;
        const moduleCount = (du + dv) / (2 * m) + 7,
          version = Math.round((moduleCount - 17) / 4);
        if (version < 1 || version > 40 || Math.abs(moduleCount - (17 + 4 * version)) > 2) continue;
        const pts = [o, u, v, { x: u.x + v.x - o.x, y: u.y + v.y - o.y }],
          pad = m * 4;
        const x = (Math.min(...pts.map((p) => p.x)) - pad) / scale,
          y = (Math.min(...pts.map((p) => p.y)) - pad) / scale;
        const right = (Math.max(...pts.map((p) => p.x)) + pad) / scale,
          bottom = (Math.max(...pts.map((p) => p.y)) + pad) / scale;
        const score = o.n + u.n + v.n - cos * 10;
        if (!best || score > best.score)
          best = {
            x,
            y,
            w: right - x,
            h: bottom - y,
            ppm: m / scale,
            tilt: Math.min(du, dv) / Math.max(du, dv),
            score,
          };
      }
  return best;
}
export function measure(image: ImageData, box: Pick<QrBox, 'x' | 'y' | 'w' | 'h'>): Metrics {
  const x = Math.max(0, Math.floor(box.x)),
    y = Math.max(0, Math.floor(box.y));
  const w = Math.min(image.width - x, Math.ceil(box.w)),
    h = Math.min(image.height - y, Math.ceil(box.h));
  const step = Math.max(1, Math.ceil(Math.max(w, h) / 256)),
    hist = new Uint32Array(256);
  let count = 0,
    bright = 0,
    flatBright = 0,
    gradient = 0,
    energy = 0;
  const lum = (x: number, y: number) => {
    const i = (y * image.width + x) * 4;
    return 0.299 * image.data[i]! + 0.587 * image.data[i + 1]! + 0.114 * image.data[i + 2]!;
  };
  for (let yy = y + step; yy < y + h - step; yy += step)
    for (let xx = x + step; xx < x + w - step; xx += step) {
      const a = lum(xx, yy),
        l = lum(xx - step, yy),
        r = lum(xx + step, yy),
        t = lum(xx, yy - step),
        b = lum(xx, yy + step);
      hist[Math.round(a)]!++;
      count++;
      const g = Math.abs(r - l) + Math.abs(b - t);
      gradient += g;
      energy += (4 * a - l - r - t - b) ** 2;
      if (a > 248) {
        bright++;
        if (Math.min(l, r, t, b) > 248) flatBright++;
      }
    }
  const q = (p: number) => {
    let n = 0;
    for (let i = 0; i < 256; i++) {
      n += hist[i]!;
      if (n >= count * p) return i;
    }
    return 0;
  };
  return {
    p90: q(0.9),
    contrast: q(0.9) - q(0.1),
    sharpness: energy / Math.max(1, count),
    gradient: gradient / Math.max(1, count),
    bright: bright / Math.max(1, count),
    flatBright: flatBright / Math.max(1, count),
  };
}
export class QualityTracker {
  box: QrBox | null = null;
  seen = -Infinity;
  previous: (QrBox & { time: number }) | null = null;
  baseline: (Metrics & { w: number; time: number }) | null = null;
  pending: QrGuidance = 'search';
  since = 0;
  current: QrGuidance = 'search';
  changed = 0;
  constructor() {
    this.reset();
  }
  reset() {
    this.box = null;
    this.seen = -Infinity;
    this.previous = null;
    this.baseline = null;
    this.pending = 'search';
    this.since = 0;
    this.current = 'search';
    this.changed = 0;
  }
  analyze(image: ImageData, now: number) {
    const found = locate(image),
      old = this.previous;
    if (found) {
      this.box = found;
      this.seen = now;
      this.previous = { ...found, time: now };
    }
    const tracked = this.box && now - this.seen < 1500,
      box = tracked ? this.box : null;
    let reason: QrGuidance = 'search';
    let metrics: Metrics;
    if (box) {
      metrics = measure(image, box);
      const moving =
        found &&
        old &&
        now - old.time < 700 &&
        Math.hypot(found.x + found.w / 2 - old.x - old.w / 2, found.y + found.h / 2 - old.y - old.h / 2) /
          Math.max(old.w, old.h) >
          0.12;
      const baseline = this.baseline;
      const closer =
        found &&
        baseline &&
        now - baseline.time < 1500 &&
        found.w > baseline.w * 1.12 &&
        metrics.sharpness < baseline.sharpness * 0.6;
      const newGlare =
        baseline &&
        now - baseline.time < 1500 &&
        metrics.flatBright > baseline.flatBright + 0.12 &&
        metrics.bright > 0.4;
      const clipped = box.x < 0 || box.y < 0 || box.x + box.w > image.width || box.y + box.h > image.height;
      if (clipped) reason = 'clipped';
      else if (metrics.p90 < 85) reason = 'dark';
      else if (newGlare || (metrics.flatBright > 0.38 && metrics.contrast < 180)) reason = 'glare';
      else if (moving) reason = 'motion';
      else if (box.ppm < 2) reason = 'small';
      else if (metrics.sharpness < 500) reason = closer ? 'near' : 'blur';
      else if (box.tilt < 0.72) reason = 'tilt';
      else reason = 'ready';
      if (found && (!this.baseline || now - this.baseline.time > 1000) && reason === 'ready')
        this.baseline = { w: found.w, time: now, ...metrics };
    } else {
      // A global darkness hint is allowed; never diagnose occlusion/distance without a QR.
      metrics = measure(image, { x: 0, y: 0, w: image.width, h: image.height });
      if (metrics.p90 < 55) reason = 'dark';
    }
    if (reason !== this.pending) {
      this.pending = reason;
      this.since = now;
    }
    if (now - this.since >= 600 && now - this.changed >= 1200) {
      this.current = reason;
      this.changed = now;
    }
    return { reason: this.current, candidate: reason, located: !!found, tracked: !!box, box, metrics };
  }
}
