import type { Vec } from '../../../shared/geometry';
import {
  CANDIDATE_SEP_TOL, CHORD_GROUP_TOL, MAX_STATIONS, OCCULT_COMMISSION, occultSite, OCCULT_SITES,
} from '../model/commission';
import type {
  CandidateCluster, ChordGroup, ComboAnalysis, FragmentHypothesis, InferenceResult,
  OccultRecord, OccultRun, RankedCombo, RoutePlan, SiteWindow,
} from '../model/types';
import {
  buildLightCurve, collinearitySpread, dot, gaussian, invertChords, mulberry32, predictChord, trackFrame,
} from './chord';
import type { FeasibleRange } from './chord';
import { planRoute, siteWindow, type Departure } from './route';

const CERT_TOL = 2.1;

/* ---------------------------------- 弦组 ---------------------------------- */

/** 按反演/标称方向计算各站横向坐标并聚类为观测弦组（弦偏相近 = 同一条弦的重复信息）。 */
export function groupByChord(siteIds: readonly string[], directionDeg: number): ChordGroup[] {
  const { n } = trackFrame(directionDeg);
  const items = siteIds.map(id => {
    const site = occultSite(id);
    return { id, cross: dot(site.position, n) };
  }).sort((a, b) => a.cross - b.cross);

  const groups: ChordGroup[] = [];
  for (const item of items) {
    const last = groups.at(-1);
    if (last) {
      const rep = last.crossCoord;
      if (Math.abs(item.cross - rep) <= CHORD_GROUP_TOL) {
        last.siteIds.push(item.id);
        last.crossCoord = (last.crossCoord * (last.siteIds.length - 1) + item.cross) / last.siteIds.length;
        continue;
      }
    }
    groups.push({
      id: 'G' + (groups.length + 1),
      label: '弦组 ' + String.fromCharCode(65 + groups.length),
      siteIds: [item.id],
      crossCoord: item.cross,
    });
  }
  return groups;
}

export function groupSpread(group: ChordGroup, directionDeg: number): number {
  const { n } = trackFrame(directionDeg);
  const crosses = group.siteIds.map(id => dot(occultSite(id).position, n));
  return Math.max(...crosses) - Math.min(...crosses);
}

/* ------------------------------ 候选可区分性 ------------------------------ */

function candidateSeparation(a: FragmentHypothesis, b: FragmentHypothesis, selection: readonly string[]): number {
  let sum = 0;
  let terms = 0;
  for (const id of selection) {
    const q = occultSite(id).position;
    const pa = predictChord(q, a);
    const pb = predictChord(q, b);
    if (pa.hit !== pb.hit) return Infinity;
    if (!pa.hit) continue;
    sum += ((pa.mid - pb.mid) / OCCULT_COMMISSION.sigmaMid) ** 2;
    sum += ((pa.duration - pb.duration) / OCCULT_COMMISSION.sigmaDuration) ** 2;
    terms += 2;
  }
  return terms === 0 ? 0 : Math.sqrt(sum);
}

/** 对登记册做单链聚类：归一化预测差异小于阈值的候选视为当前组合无法区分。 */
export function clusterCandidates(selection: readonly string[]): CandidateCluster[] {
  const candidates = OCCULT_COMMISSION.candidates;
  const parent = candidates.map((_, i) => i);
  const find = (x: number): number => (parent[x] === x ? x : (parent[x] = find(parent[x])));
  const union = (a: number, b: number) => { parent[find(a)] = find(b); };

  const pairs: { i: number; j: number; sep: number }[] = [];
  for (let i = 0; i < candidates.length; i++) {
    for (let j = i + 1; j < candidates.length; j++) {
      const sep = candidateSeparation(candidates[i], candidates[j], selection);
      pairs.push({ i, j, sep });
      if (Number.isFinite(sep) && sep <= CANDIDATE_SEP_TOL) union(i, j);
    }
  }

  const buckets = new Map<number, FragmentHypothesis[]>();
  candidates.forEach((c, i) => {
    const root = find(i);
    if (!buckets.has(root)) buckets.set(root, []);
    buckets.get(root)!.push(c);
  });

  return [...buckets.values()].map((members, index) => ({
    key: 'cluster-' + index,
    candidateIds: members.map(m => m.id),
    label: members.length > 1
      ? `不可区分簇 · ${members.map(m => m.code).join(' / ')}`
      : `可单独分辨 · ${members[0].code}`,
    distinguishable: members.length === 1,
  }));
}

/* ------------------------------ 组合评分/推荐 ------------------------------ */

function comboScore(selection: readonly string[], departure: Departure): { score: number; route: RoutePlan; groups: ChordGroup[]; feasible: boolean } {
  const route = planRoute(selection, departure);
  const feasible = route.stops.every(s => s.feasible);
  const groups = groupByChord(selection, OCCULT_COMMISSION.nominal.directionDeg);
  const points = selection.map(id => occultSite(id).position);
  const baseline = points.length >= 2 ? Math.max(...points.flatMap((p, i) => points.slice(i + 1).map(q => Math.hypot(p.x - q.x, p.y - q.y)))) : 0;
  const crossSpread = groups.length > 1
    ? Math.max(...groups.map(g => g.crossCoord)) - Math.min(...groups.map(g => g.crossCoord))
    : 0;
  const collinearPenalty = collinearitySpread(points) < 4 && groups.length === 1 ? 0.25 : 1;
  // 独立弦组数 + 基线跨度 + 横向弦偏跨度 + 可达性
  const score = (groups.length * 40 + baseline * 0.25 + crossSpread * 6) * collinearPenalty + (feasible ? 100 : -60);
  return { score, route, groups, feasible };
}

/** 用标称星历下的无噪预测做一次粗网格反演，评估组合把 D/θ 收进交付窗口的把握。 */
function readiness(combo: readonly string[], departure: Departure): { ready: boolean; margin: number; score: number; inversion: FeasibleRange | null } {
  const route = planRoute(combo, departure);
  const feasible = route.stops.every(s => s.feasible);
  const truth = OCCULT_COMMISSION.nominal;
  const records = combo.map(id => {
    const site = occultSite(id);
    const p = predictChord(site.position, truth);
    return { position: site.position, measuredMid: p.mid, measuredDuration: p.duration, hit: p.hit };
  }).filter(r => r.hit);
  const inversion = records.length >= 2
    ? invertChords(records, OCCULT_COMMISSION.sigmaMid, OCCULT_COMMISSION.sigmaDuration, { thStep: 1, rhoStep: 0.5 })
    : null;
  const req = OCCULT_COMMISSION.requirement;
  let margin = -99;
  let fit = false;
  if (inversion) {
    const dMargin = Math.min(inversion.dMin - req.diameterMin, req.diameterMax - inversion.dMax) / 10;
    const thMargin = Math.min(inversion.thMin - req.directionMinDeg, req.directionMaxDeg - inversion.thMax) / 10;
    margin = Math.min(dMargin, thMargin);
    fit = dMargin >= 0 && thMargin >= 0;
  }
  const groups = groupByChord(combo, truth.directionDeg);
  const points = combo.map(id => occultSite(id).position);
  const baseline = points.length >= 2 ? Math.max(...points.flatMap((p, i) => points.slice(i + 1).map(q => Math.hypot(p.x - q.x, p.y - q.y)))) : 0;
  const crossSpread = groups.length > 1 ? Math.max(...groups.map(g => g.crossCoord)) - Math.min(...groups.map(g => g.crossCoord)) : 0;
  const score = (fit ? 1000 : 0) + Math.max(0, margin) * 100 + groups.length * 30 + baseline * 0.12 + crossSpread * 5 + (feasible ? 500 : -500);
  return { ready: fit && feasible, margin, score, inversion };
}

/** 枚举全部 2–3 站组合并按出证把握/可达性/几何分散度排序。 */
export function rankCombos(departure: Departure, limit = 8): RankedCombo[] {
  const ids = OCCULT_SITES.map(s => s.id);
  const ranked: RankedCombo[] = [];
  for (let size = 2; size <= MAX_STATIONS; size++) {
    for (const combo of combinations(ids, size)) {
      const r = readiness(combo, departure);
      const groups = groupByChord(combo, OCCULT_COMMISSION.nominal.directionDeg);
      const feasible = planRoute(combo, departure).stops.every(s => s.feasible);
      ranked.push({
        ids: combo,
        label: combo.map(id => occultSite(id).name).join(' + '),
        groups: groups.length,
        feasible,
        ready: r.ready,
        margin: r.margin,
        score: r.score,
      });
    }
  }
  return ranked.sort((a, b) => b.score - a.score).slice(0, limit);
}

/** 枚举所有 2–3 站组合，返回出证把握最高的可达组合。 */
export function bestCombo(departure: Departure): string[] {
  const ranked = rankCombos(departure, 1);
  return ranked[0]?.ids ?? ['p1', 'p2', 'p4'];
}

function combinations<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  const walk = (start: number, picked: T[]) => {
    if (picked.length === size) { out.push(picked.slice()); return; }
    for (let i = start; i < items.length; i++) { picked.push(items[i]); walk(i + 1, picked); picked.pop(); }
  };
  walk(0, []);
  return out;
}

function buildSwapSuggestion(selection: readonly string[], analysis: ComboAnalysis, departure: Departure): ComboAnalysis['recommendedSwap'] {
  if (analysis.independentGroups >= 2 && analysis.collinear === false) return undefined;
  const selectedSet = new Set(selection);
  const unselected = OCCULT_SITES.map(s => s.id).filter(id => !selectedSet.has(id));
  let bestSwap: { removeId: string; addId: string; score: number; reason: string } | null = null;

  for (const removeId of selection) {
    const retained = selection.filter(id => id !== removeId);
    for (const addId of unselected) {
      const candidate = [...retained, addId];
      if (candidate.length > MAX_STATIONS) continue;
      const scored = comboScore(candidate, departure);
      const addSite = occultSite(addId);
      const later = scored.route.stops.find(s => s.siteId === addId)?.ready ?? 0;
      const reason = `用就位更晚、观测角度不同的「${addSite.name}」替换重复弦位「${occultSite(removeId).name}」，可形成 ${scored.groups.length} 条独立观测弦${scored.feasible ? '，航线时段可达' : '，但航线时间偏紧'}`;
      // 优先：可达 + 弦组增加 + 几何分；同分时偏好替换站就位更晚（贴合任务叙述）
      const score = scored.score + (scored.feasible ? 20 : 0) + later * 0.05;
      if (!bestSwap || score > bestSwap.score) bestSwap = { removeId, addId, score, reason };
    }
  }
  return bestSwap ? { removeId: bestSwap.removeId, addId: bestSwap.addId, reason: bestSwap.reason } : undefined;
}

/** 发射前完整组合分析：窗口、航线、共线判定、候选簇、替换建议。 */
export function analyzeSelection(selection: readonly string[], departure: Departure): ComboAnalysis {
  const route = planRoute(selection, departure);
  const windows: SiteWindow[] = selection.map(id => siteWindow(id, departure));
  const groups = groupByChord(selection, OCCULT_COMMISSION.nominal.directionDeg);
  const points = selection.map(id => occultSite(id).position);
  const chordSpread = collinearitySpread(points);
  const clusters = clusterCandidates(selection);
  const ambiguousCount = clusters.filter(c => !c.distinguishable).reduce((n, c) => n + c.candidateIds.length, 0);
  const ranked = rankCombos(departure, 8);
  const analysis: ComboAnalysis = {
    selection: selection.slice(),
    route,
    windows,
    collinear: selection.length >= 3 && chordSpread < 4 && groups.length === 1,
    chordSpread,
    groups,
    independentGroups: groups.length,
    clusters,
    ambiguousCount,
    bestCombo: ranked[0]?.ids ?? ['p1', 'p2', 'p4'],
    ranked,
  };
  analysis.recommendedSwap = buildSwapSuggestion(selection, analysis, departure);
  return analysis;
}

/* -------------------------------- 任务仿真 -------------------------------- */

function recordSeed(siteId: string, salt: number): number {
  let h = OCCULT_COMMISSION.noiseSeed + salt;
  for (const ch of siteId) h = (Math.imul(h, 31) + ch.charCodeAt(0)) >>> 0;
  return h >>> 0;
}

export function simulateOccultRun(params: { id: number; startedAt: number; departure: Departure; selection: readonly string[] }): OccultRun {
  const { id, startedAt, departure, selection } = params;
  const commission = OCCULT_COMMISSION;
  const truth = commission.candidates.find(c => c.id === commission.truthId) ?? commission.nominal;
  const route = planRoute(selection, departure);
  const stopBySite = new Map(route.stops.map(s => [s.siteId, s]));

  const records: OccultRecord[] = selection.map((siteId, index) => {
    const site = occultSite(siteId);
    const stop = stopBySite.get(siteId)!;
    const prediction = predictChord(site.position, truth);
    const operational = stop.ready + commission.warmupTicks;
    const base: OccultRecord = {
      siteId, siteName: site.name, siteCode: site.code, color: site.color, position: site.position,
      status: 'shadowMiss', reason: '', arriveTime: stop.arrive, readyTime: stop.ready, supportRole: 'none',
    };

    if (!prediction.hit) {
      return { ...base, status: 'shadowMiss', reason: `碎片阴影未覆盖该站（撞击参数 ${prediction.impact.toFixed(1)} m 超过半径 ${(truth.diameter / 2).toFixed(1)} m）` };
    }
    if (operational > prediction.ingress + 1e-6) {
      return {
        ...base, status: 'late',
        midTime: prediction.mid, ingress: prediction.ingress, egress: prediction.egress, duration: prediction.duration, impact: prediction.impact,
        reason: `探头 T+${operational.toFixed(1)} 才完成校准，晚于遮光开始 T+${prediction.ingress.toFixed(1)}（区间 T+${prediction.ingress.toFixed(1)}–T+${prediction.egress.toFixed(1)}），本次为漏测`,
      };
    }

    const rng = mulberry32(recordSeed(siteId, index * 17 + 5));
    const measuredMid = prediction.mid + gaussian(rng) * commission.sigmaMid;
    const measuredDuration = Math.max(0.25, prediction.duration + gaussian(rng) * commission.sigmaDuration);
    const depth = 0.8 + rng() * 0.07;
    const curve = buildLightCurve(prediction.ingress, prediction.egress, recordSeed(siteId, index * 31 + 101), depth);
    return {
      ...base, status: 'recorded',
      reason: `记录到亮度下降区间 ${prediction.duration.toFixed(1)} 时钟单位`,
      midTime: prediction.mid, ingress: prediction.ingress, egress: prediction.egress,
      duration: prediction.duration, impact: prediction.impact,
      measuredMid, measuredDuration,
      curveStart: curve.start, curveEnd: curve.end, curve: curve.points,
    };
  });

  const inference = certify(records, truth, id);

  const recorded = records.filter(r => r.status === 'recorded');
  const timelineStart = startedAt;
  const timelineEnd = Math.max(route.endTime + 6, ...recorded.map(r => (r.egress ?? startedAt) + 7), startedAt + 40);

  return {
    id, startedAt, departure, selection: selection.slice(), route, records, inference,
    timelineStart, timelineEnd, certified: inference.verdict === 'certified',
    reward: inference.verdict === 'certified' ? commission.reward : 0, truth,
  };
}

/* -------------------------------- 证书判定 -------------------------------- */

function certify(records: OccultRecord[], truth: FragmentHypothesis, runId: number): InferenceResult {
  const commission = OCCULT_COMMISSION;
  const req = commission.requirement;
  const recorded = records.filter(r => r.status === 'recorded');
  const missed = records.filter(r => r.status !== 'recorded');
  const reasons: string[] = [];

  for (const r of missed) {
    reasons.push(`漏测 · ${r.siteName}：${r.reason}。该站若承担独立弦位，其缺失不能由后续同弦站的重复遮光数据补齐。`);
  }

  if (recorded.length === 0) {
    return {
      verdict: 'insufficient', point: null, interval: null, groups: [], independentGroups: 0,
      compatibleCandidateIds: [], supportingSiteIds: [], corroboratingSiteIds: [],
      missedSiteIds: missed.map(r => r.siteId), certificateNo: null,
      reasons: ['所选站位没有任何有效遮光记录，无法形成测距数据。', ...reasons],
    };
  }

  const inversion = invertChords(
    recorded.map(r => ({ position: r.position, measuredMid: r.measuredMid!, measuredDuration: r.measuredDuration! })),
    commission.sigmaMid, commission.sigmaDuration,
  );
  const fitDirection = inversion?.best.directionDeg ?? commission.nominal.directionDeg;
  const groups = groupByChord(recorded.map(r => r.siteId), fitDirection);
  for (const group of groups) group.label = group.label;

  // 登记候选与实测相容度
  const compatibleCandidateIds = commission.candidates.filter(c => {
    return recorded.every(r => {
      const p = predictChord(r.position, c);
      if (!p.hit) return false;
      return Math.abs(p.mid - r.measuredMid!) <= CERT_TOL * commission.sigmaMid &&
        Math.abs(p.duration - r.measuredDuration!) <= CERT_TOL * commission.sigmaDuration;
    });
  }).map(c => c.id);

  const missedIds = missed.map(r => r.siteId);

  // 每个弦组选信噪比最高（时长最长）的一次作为主支持记录
  const primaryByGroup = groups.map(group => {
    const members = recorded.filter(r => group.siteIds.includes(r.siteId));
    return members.reduce((best, r) => (r.measuredDuration! > (best?.measuredDuration ?? -1) ? r : best), members[0]);
  });
  const supportingSiteIds = primaryByGroup.map(r => r.siteId);
  const supportingSet = new Set(supportingSiteIds);
  const corroboratingSiteIds = recorded.filter(r => !supportingSet.has(r.siteId)).map(r => r.siteId);

  // 回写记录的弦组与角色
  for (const record of records) {
    const group = groups.find(g => g.siteIds.includes(record.siteId));
    if (group) {
      record.groupId = group.id;
      record.groupLabel = group.label;
      record.supportRole = supportingSet.has(record.siteId) ? 'primary'
        : (group.siteIds.length > 1 ? 'corroborating' : 'none');
    }
  }

  const groupDesc = groups.map(g => {
    const names = g.siteIds.map(id => occultSite(id).name).join('、');
    const spread = groupSpread(g, fitDirection);
    return `${g.label}（${names}，横向弦偏跨度 ${spread.toFixed(1)} m）`;
  });

  const geometryOk = groups.length >= 2;
  let rangeOk = false;
  let specOutside = false;
  if (inversion) {
    const dOk = inversion.dMin >= req.diameterMin && inversion.dMax <= req.diameterMax;
    const thOk = inversion.thMin >= req.directionMinDeg && inversion.thMax <= req.directionMaxDeg;
    rangeOk = dOk && thOk;
    specOutside = inversion.dMax < req.diameterMin || inversion.dMin > req.diameterMax ||
      inversion.thMax < req.directionMinDeg || inversion.thMin > req.directionMaxDeg;
    reasons.push(`反演可行域：直径 ${inversion.dMin.toFixed(1)}–${inversion.dMax.toFixed(1)} m（交付要求 ${req.diameterMin}–${req.diameterMax} m），方向 ${inversion.thMin.toFixed(1)}–${inversion.thMax.toFixed(1)}°（要求 ${req.directionMinDeg}–${req.directionMaxDeg}°）。`);
    reasons.push(`直径约束${dOk ? '满足' : '未收进窗口'}；方向约束${thOk ? '满足' : '未收进窗口'}。`);
  } else {
    reasons.push('有效记录不足，无法完成直径与方向联合反演。');
  }

  if (groups.length === 1) {
    reasons.push(`全部 ${recorded.length} 次遮光同属 ${groupDesc[0]}，只有一条独立观测弦：直径 D 与弦线偏移 ρ 耦合，方向也缺少横向基线，重复记录不增加约束。`);
  } else {
    reasons.push(`观测构成 ${groups.length} 条相互独立的观测弦：${groupDesc.join('；')}，几何基线可同时约束直径与漂移方向。`);
    const supporterNames = primaryByGroup.map(r => `「${r.siteName}」`).join('、');
    reasons.push(`证书由 ${supportingSiteIds.length} 次主遮光 ${supporterNames} 共同支持${corroboratingSiteIds.length ? `，其余 ${corroboratingSiteIds.length} 次同弦遮光仅作重复印证` : ''}。`);
  }

  let verdict: InferenceResult['verdict'];
  let certificateNo: string | null = null;
  if (geometryOk && rangeOk) {
    verdict = 'certified';
    certificateNo = `${req.code}-CERT-${String(runId).padStart(3, '0')}`;
    reasons.unshift(`直径与方向均被独立弦数据收敛进交付窗口，准予出具测距证书 ${certificateNo}。`);
  } else if (specOutside && !rangeOk) {
    verdict = 'outOfSpec';
    reasons.unshift('反演可行域整体落在交付窗口之外：目标碎片不满足委托的直径/方向约束，不予出证。');
  } else {
    verdict = 'insufficient';
    if (!geometryOk) reasons.unshift('证据不足：独立观测弦数量不够（同弦重复不能替代异角站位）。');
    else reasons.unshift('证据不足：现有遮光精度/几何仍不能把直径与方向同时约束进交付窗口。');
  }

  return {
    verdict,
    point: inversion?.best ? { diameter: inversion.best.diameter, directionDeg: inversion.best.directionDeg, speed: inversion.best.speed } : null,
    interval: inversion ? { dMin: inversion.dMin, dMax: inversion.dMax, thMin: inversion.thMin, thMax: inversion.thMax } : null,
    groups,
    independentGroups: groups.length,
    compatibleCandidateIds,
    supportingSiteIds: verdict === 'certified' ? supportingSiteIds : [],
    corroboratingSiteIds: verdict === 'certified' ? corroboratingSiteIds : [],
    missedSiteIds: missedIds,
    reasons,
    certificateNo,
  };
}
