import type { Vec } from '../../../shared/geometry';

export type OccultSiteId = string;

/** 备选港位：运输船可部署探头的固定观测点位（坐标与星系航图同一测绘坐标系，单位 m）。 */
export interface OccultSite {
  id: OccultSiteId;
  name: string;
  code: string;
  position: Vec;
  /** 港位特点，用于规划说明 */
  note: string;
  color: string;
}

/** 碎片候选假说：直径 D、漂移方向 θ、速度 v、弦线横向偏移 ρ、过原点时刻 τ。 */
export interface FragmentHypothesis {
  id: string;
  label: string;
  code: string;
  diameter: number;
  directionDeg: number;
  speed: number;
  offset: number;
  epoch: number;
  /** 登记册中真正的目标（仅模拟与回放使用，规划阶段不对玩家揭示） */
  actual?: boolean;
}

export interface OccultRequirement {
  code: string;
  diameterMin: number;
  diameterMax: number;
  directionMinDeg: number;
  directionMaxDeg: number;
}

export interface OccultCommission {
  id: string;
  title: string;
  client: string;
  brief: string;
  reward: number;
  /** 时钟到点的参考历元 */
  epoch: number;
  /** 抵达后部署探头耗时（时钟单位） */
  deployTicks: number;
  /** 探头就位后稳定校准耗时 */
  warmupTicks: number;
  /** 运输船巡航速度（测绘单位 / 时钟单位） */
  cruiseSpeed: number;
  /** 中点时刻测量噪声（时钟单位） */
  sigmaMid: number;
  /** 遮挡时长测量噪声（时钟单位） */
  sigmaDuration: number;
  noiseSeed: number;
  requirement: OccultRequirement;
  /** 标称星历：用于部署排序与航图弦线展示 */
  nominal: FragmentHypothesis;
  /** 客户端提供的碎片登记册（发射前用于区分候选） */
  candidates: readonly FragmentHypothesis[];
  truthId: string;
}

export type RecordStatus = 'recorded' | 'late' | 'shadowMiss';

export interface LightPoint {
  t: number;
  flux: number;
}

/** 一次真实遮光记录（或一次漏测）。 */
export interface OccultRecord {
  siteId: OccultSiteId;
  siteName: string;
  siteCode: string;
  color: string;
  position: Vec;
  status: RecordStatus;
  reason: string;
  /** 沿部署航线的抵达 / 探头就绪时刻 */
  arriveTime: number;
  readyTime: number;
  /** 真实（仿真）遮光区间与几何 */
  midTime?: number;
  ingress?: number;
  egress?: number;
  duration?: number;
  impact?: number;
  /** 含噪测量值 */
  measuredMid?: number;
  measuredDuration?: number;
  curveStart?: number;
  curveEnd?: number;
  curve?: readonly LightPoint[];
  /** 反演后归属的弦组 */
  groupId?: string;
  groupLabel?: string;
  /** 在证书中的角色 */
  supportRole: 'primary' | 'corroborating' | 'none';
}

export interface ChordGroup {
  id: string;
  label: string;
  siteIds: OccultSiteId[];
  /** 组内代表横向弦偏坐标 */
  crossCoord: number;
}

export type CertificateVerdict = 'certified' | 'insufficient' | 'outOfSpec';

export interface InferenceResult {
  verdict: CertificateVerdict;
  point: { diameter: number; directionDeg: number; speed: number } | null;
  interval: { dMin: number; dMax: number; thMin: number; thMax: number } | null;
  groups: ChordGroup[];
  independentGroups: number;
  /** 与实测相容的登记候选 id */
  compatibleCandidateIds: string[];
  /** 共同支持证书的主遮光记录 */
  supportingSiteIds: OccultSiteId[];
  /** 同弦重复印证的记录 */
  corroboratingSiteIds: OccultSiteId[];
  missedSiteIds: OccultSiteId[];
  reasons: string[];
  certificateNo: string | null;
}

export interface RouteLeg {
  from: Vec;
  to: Vec;
  start: number;
  end: number;
  siteId?: OccultSiteId;
}

export interface RouteStop {
  siteId: OccultSiteId;
  arrive: number;
  ready: number;
  feasible: boolean;
}

export interface RoutePlan {
  order: OccultSiteId[];
  legs: RouteLeg[];
  stops: RouteStop[];
  endTime: number;
}

export interface SiteWindow {
  siteId: OccultSiteId;
  travel: number;
  arrive: number;
  ready: number;
  feasible: boolean;
  /** 直达情况下的可部署时段文本边界 */
  windowStart: number;
  windowEnd: number;
}

export interface CandidateCluster {
  key: string;
  candidateIds: string[];
  label: string;
  distinguishable: boolean;
}

export interface RankedCombo {
  ids: OccultSiteId[];
  label: string;
  groups: number;
  feasible: boolean;
  /** 无噪标称星历下反演区间是否能收进交付窗口 */
  ready: boolean;
  /** 距交付窗口边界的最小裕量（m/° 归一化后） */
  margin: number;
  score: number;
}

export interface ComboAnalysis {
  selection: OccultSiteId[];
  route: RoutePlan;
  windows: SiteWindow[];
  /** 站位是否近似共线（同一观测弦） */
  collinear: boolean;
  /** 共线偏差（米），越小越接近同弦 */
  chordSpread: number;
  groups: ChordGroup[];
  independentGroups: number;
  clusters: CandidateCluster[];
  /** 当前组合无法区分的候选数量 */
  ambiguousCount: number;
  recommendedSwap?: { removeId: OccultSiteId; addId: OccultSiteId; reason: string };
  bestCombo: OccultSiteId[];
  /** 全部候选组合的可用性排行（发射前展示站位组合） */
  ranked: RankedCombo[];
}

export interface OccultRun {
  id: number;
  startedAt: number;
  departure: { time: number; position: Vec; portName: string; portColor: string };
  selection: OccultSiteId[];
  route: RoutePlan;
  records: OccultRecord[];
  inference: InferenceResult;
  timelineStart: number;
  timelineEnd: number;
  certified: boolean;
  reward: number;
  truth: FragmentHypothesis;
}
