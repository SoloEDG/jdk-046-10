import type { Vec } from '../../../shared/geometry';

export const deg2rad = (deg: number) => (deg * Math.PI) / 180;
export const rad2deg = (rad: number) => (rad * 180) / Math.PI;

export const dot = (a: Vec, b: Vec): number => a.x * b.x + a.y * b.y;
export const cross = (a: Vec, b: Vec): number => a.x * b.y - a.y * b.x;
export const dist = (a: Vec, b: Vec): number => Math.hypot(a.x - b.x, a.y - b.y);

/** 确定性伪随机数（回放/测试稳定）。 */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a += 0x6d2b79f5;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function gaussian(rng: () => number): number {
  let u = 0;
  let v = 0;
  while (u === 0) u = rng();
  while (v === 0) v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

/** 漂移方向单位向量 u 与其左法向 n。 */
export function trackFrame(directionDeg: number): { u: Vec; n: Vec } {
  const theta = deg2rad(directionDeg);
  return { u: { x: Math.cos(theta), y: Math.sin(theta) }, n: { x: -Math.sin(theta), y: Math.cos(theta) } };
}

export interface ChordPrediction {
  hit: boolean;
  /** 站点沿漂移方向的坐标 s */
  along: number;
  /** 站点横向坐标 h = q·n */
  cross: number;
  /** 相对弦线的撞击参数 b = h - ρ */
  impact: number;
  mid: number;
  ingress: number;
  egress: number;
  duration: number;
}

/**
 * 掩星弦模型：碎片阴影为直径 D 的圆，以速度 v 沿方向 θ 平移；
 * 弦线由横向偏移 ρ 定义（t=epoch 时阴影中心位于 ρ·n）。
 * 站点 q 记录到的下降区间由圆与站点的弦交决定。
 */
export function predictChord(q: Vec, h: { diameter: number; directionDeg: number; speed: number; offset: number; epoch: number }): ChordPrediction {
  const { u, n } = trackFrame(h.directionDeg);
  const along = dot(q, u);
  const cross = dot(q, n);
  const impact = cross - h.offset;
  const radius = h.diameter / 2;
  const miss = Math.abs(impact) > radius + 1e-9;
  const mid = h.epoch + along / h.speed;
  if (miss) {
    return { hit: false, along, cross, impact, mid, ingress: NaN, egress: NaN, duration: 0 };
  }
  const halfChord = Math.sqrt(Math.max(0, radius * radius - impact * impact)) / h.speed;
  return {
    hit: true, along, cross, impact, mid,
    ingress: mid - halfChord, egress: mid + halfChord,
    duration: halfChord * 2,
  };
}

/** 生成一段带噪声的亮度曲线（0.78–1.02 通量域，下降为遮光）。 */
export function buildLightCurve(
  ingress: number,
  egress: number,
  seed: number,
  depth = 0.84,
): { points: { t: number; flux: number }[]; start: number; end: number } {
  const rng = mulberry32(seed);
  const span = egress - ingress;
  const start = ingress - Math.max(2.5, span * 0.35);
  const end = egress + Math.max(2.5, span * 0.35);
  const samples = 49;
  const smooth = (x: number) => x * x * (3 - 2 * x);
  const points = Array.from({ length: samples }, (_, i) => {
    const t = start + ((end - start) * i) / (samples - 1);
    const phase = Math.min(1, Math.max(0, (t - ingress) / span));
    const limb = smooth(Math.min(1, phase / 0.16)) * (1 - smooth(Math.max(0, (phase - 0.84) / 0.16)));
    const flux = 1 - depth * limb + gaussian(rng) * 0.011;
    return { t, flux: Math.min(1.015, Math.max(0.74, flux)) };
  });
  return { points, start, end };
}

/** 最小二乘解 m_i = tau + gx·qx + gy·qy，返回 [tau, gx, gy] 与秩。 */
export function fitTiming(records: readonly { position: Vec; measuredMid: number }[]): { tau: number; g: Vec; rank: number } {
  const n = records.length;
  const A = [
    [n, records.reduce((s, r) => s + r.position.x, 0), records.reduce((s, r) => s + r.position.y, 0)],
    [records.reduce((s, r) => s + r.position.x, 0), records.reduce((s, r) => s + r.position.x * r.position.x, 0), records.reduce((s, r) => s + r.position.x * r.position.y, 0)],
    [records.reduce((s, r) => s + r.position.y, 0), records.reduce((s, r) => s + r.position.x * r.position.y, 0), records.reduce((s, r) => s + r.position.y * r.position.y, 0)],
  ];
  const y = [
    records.reduce((s, r) => s + r.measuredMid, 0),
    records.reduce((s, r) => s + r.position.x * r.measuredMid, 0),
    records.reduce((s, r) => s + r.position.y * r.measuredMid, 0),
  ];
  const M = A.map((row, i) => [...row, y[i]]);
  let rank = 3;
  for (let col = 0; col < 3; col++) {
    let pivot = col;
    for (let r = col + 1; r < 3; r++) if (Math.abs(M[r][col]) > Math.abs(M[pivot][col])) pivot = r;
    if (Math.abs(M[pivot][col]) < 1e-7) { rank = col; break; }
    [M[col], M[pivot]] = [M[pivot], M[col]];
    const d = M[col][col];
    for (let j = col; j < 4; j++) M[col][j] /= d;
    for (let r = 0; r < 3; r++) {
      if (r === col) continue;
      const f = M[r][col];
      for (let j = col; j < 4; j++) M[r][j] -= f * M[col][j];
    }
  }
  return { tau: M[0][3], g: { x: M[1][3], y: M[2][3] }, rank };
}

export interface FeasibleRange {
  thMin: number;
  thMax: number;
  dMin: number;
  dMax: number;
  count: number;
  best: { diameter: number; directionDeg: number; offset: number; speed: number; sse: number };
}

/**
 * 网格剖面反演：θ 扫描 + 计时线性拟合 k=1/v、τ；每个 θ 下扫描弦线偏移 ρ，
 * 由时长反解半径 R。落在测量容差盒内的网格点构成可行域，给出 D/θ 的约束区间。
 * 共线站位会使可行域在 D–ρ（及 θ）方向大幅张开——这正是同弦退化。
 */
export function invertChords(
  records: readonly { position: Vec; measuredMid: number; measuredDuration: number }[],
  sigmaMid: number,
  sigmaDuration: number,
  grid: { thStep?: number; rhoStep?: number } = {},
): FeasibleRange | null {
  if (records.length < 2) return null;
  const thStep = grid.thStep ?? 0.5;
  const rhoStep = grid.rhoStep ?? 0.25;
  const tolerance = 2.1;
  const feasible: { th: number; d: number }[] = [];
  let best: FeasibleRange['best'] | null = null;

  for (let th = 0; th <= 60; th += thStep) {
    const theta = deg2rad(th);
    const u = { x: Math.cos(theta), y: Math.sin(theta) };
    const n = { x: -Math.sin(theta), y: Math.cos(theta) };
    // m_i = tau + k·(q_i·u)，k = 1/v
    let su = 0; let sm = 0; let suu = 0; let sum = 0;
    const nRec = records.length;
    for (const r of records) {
      const su_i = dot(r.position, u);
      su += su_i; sm += r.measuredMid; suu += su_i * su_i; sum += su_i * r.measuredMid;
    }
    const den = nRec * suu - su * su;
    if (Math.abs(den) < 1e-8) continue;
    const k = (nRec * sum - su * sm) / den;
    const tau = (sm - k * su) / nRec;
    if (k <= 0.02 || k > 1.2) continue;
    const speed = 1 / k;

    const halfChord = records.map(r => (r.measuredDuration * speed) / 2);
    const cross = records.map(r => dot(r.position, n));

    for (let rho = -25; rho <= 25; rho += rhoStep) {
      let r2Sum = 0;
      let sse = 0;
      for (let i = 0; i < nRec; i++) {
        const ri2 = halfChord[i] * halfChord[i] + (cross[i] - rho) * (cross[i] - rho);
        r2Sum += ri2;
        const modelA2 = r2Sum / nRec - (cross[i] - rho) * (cross[i] - rho);
        sse += (halfChord[i] * halfChord[i] - modelA2) ** 2;
      }
      const radius = Math.sqrt(r2Sum / nRec);
      const diameter = radius * 2;
      if (!best || sse < best.sse) best = { diameter, directionDeg: th, offset: rho, speed, sse };

      let within = true;
      for (let i = 0; i < nRec; i++) {
        const mPred = tau + k * crossAlong(records[i].position, u);
        const modelR2 = radius * radius - (cross[i] - rho) * (cross[i] - rho);
        const dPred = modelR2 > 0 ? (2 * Math.sqrt(modelR2)) / speed : 0;
        if (Math.abs(mPred - records[i].measuredMid) > tolerance * sigmaMid ||
            Math.abs(dPred - records[i].measuredDuration) > tolerance * sigmaDuration) {
          within = false;
          break;
        }
      }
      if (within) feasible.push({ th, d: diameter });
    }
  }

  if (!feasible.length || !best) return null;
  return {
    thMin: Math.min(...feasible.map(f => f.th)),
    thMax: Math.max(...feasible.map(f => f.th)),
    dMin: Math.min(...feasible.map(f => f.d)),
    dMax: Math.max(...feasible.map(f => f.d)),
    count: feasible.length,
    best,
  };
}

function crossAlong(q: Vec, u: Vec): number {
  return dot(q, u);
}

/** 计算点集对最佳拟合直线的最大偏离（共线性度量，米）。 */
export function collinearitySpread(points: readonly Vec[]): number {
  if (points.length < 3) return 0;
  const mean = points.reduce((acc, p) => ({ x: acc.x + p.x / points.length, y: acc.y + p.y / points.length }), { x: 0, y: 0 });
  // 主方向（协方差最大特征向量）
  let sxx = 0; let syy = 0; let sxy = 0;
  for (const p of points) {
    const dx = p.x - mean.x; const dy = p.y - mean.y;
    sxx += dx * dx; syy += dy * dy; sxy += dx * dy;
  }
  const angle = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  const u = { x: Math.cos(angle), y: Math.sin(angle) };
  const n = { x: -u.y, y: u.x };
  return Math.max(...points.map(p => Math.abs(dot({ x: p.x - mean.x, y: p.y - mean.y }, n))));
}
