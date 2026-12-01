import type { OccultCommission, OccultSite } from './types';

/**
 * 备选港位（≥4，本委托提供 6 处）。
 * 坐标位于与星系航图一致的测绘平面（背景光源「烛龙」在原点，单位 m）。
 * 前 three 站沿标称漂移弦近乎共线（同一观测弦组）；
 * 转屿港沿弦更远、横向弦偏不同且部署时刻更晚；
 * 望潮港是另一侧的大角度弦位；暮礁港在弦的西延端，阴影通过早于运输船抵达。
 */
export const OCCULT_SITES: readonly OccultSite[] = [
  { id: 'p1', name: '落弦港', code: 'LUOXIAN', position: { x: -73.5, y: -26.3 }, color: '#72c9ed',
    note: '弦组 A 西端，距出发港最近，遮光时刻最早。' },
  { id: 'p2', name: '叠弦港', code: 'DIEXIAN', position: { x: -11.5, y: -3.7 }, color: '#88e2b8',
    note: '弦组 A 中段，与落弦港横向弦偏几乎一致。' },
  { id: 'p3', name: '共弦港', code: 'GONGXIAN', position: { x: 47.1, y: 22.4 }, color: '#f49c86',
    note: '弦组 A 东端，与前两站几乎排在同一条观测弦上。' },
  { id: 'p4', name: '转屿港', code: 'ZHUANYU', position: { x: 132.9, y: 66.1 }, color: '#e9b868',
    note: '沿弦东延、横向错开一条弦；航线靠后，就位较晚但观测角度不同。' },
  { id: 'p5', name: '望潮港', code: 'WANGCHAO', position: { x: 31.0, y: 3.4 }, color: '#b79cf0',
    note: '弦线南侧的大弦偏站位，可提供交叉约束。' },
  { id: 'p6', name: '暮礁港', code: 'MUJIAO', position: { x: -197.9, y: -84.2 }, color: '#e06c75',
    note: '弦西延远端，遮光窗口早；运输船直航也可能赶不上。' },
];

export const occultSite = (id: string): OccultSite => OCCULT_SITES.find(site => site.id === id)!;

/** 交付证书要求：直径与漂移方向必须同时收敛进窗口。 */
export const OCCULT_COMMISSION: OccultCommission = {
  id: 'occ-07',
  title: '移动碎片掩星测距',
  client: '深空载具认证局',
  brief: '一颗漂移碎片将在时钟到点时越过背景光源「烛龙」。运输船从六处备选港位中选至多三处部署探头，记录亮度下降区间，为碎片直径与漂移方向出具测距证书。',
  reward: 880,
  epoch: 120,
  deployTicks: 3,
  warmupTicks: 4,
  cruiseSpeed: 3.0,
  sigmaMid: 0.35,
  sigmaDuration: 0.45,
  noiseSeed: 20261201,
  requirement: {
    code: 'OC-07',
    diameterMin: 20,
    diameterMax: 34,
    directionMinDeg: 14,
    directionMaxDeg: 32,
  },
  nominal: { id: 'nominal', label: '标称星历 β', code: 'EPHEM-β', diameter: 26, directionDeg: 22, speed: 3.0, offset: 2, epoch: 120 },
  candidates: [
    // 与共弦三站的预测信号高度相近、但直径/方向不同的登记碎片（共弦组合无法区分）
    { id: 'fA', label: '长弦碎片 α', code: 'DBR-A', diameter: 29, directionDeg: 22, speed: 3.0, offset: -4, epoch: 120 },
    { id: 'fB', label: '基准碎片 β', code: 'DBR-B', diameter: 26, directionDeg: 22, speed: 3.0, offset: 2, epoch: 120, actual: true },
    { id: 'fC', label: '斜移碎片 γ', code: 'DBR-C', diameter: 28, directionDeg: 27, speed: 3.0, offset: 4.5, epoch: 120 },
    { id: 'fD', label: '偏弦碎片 δ', code: 'DBR-D', diameter: 28, directionDeg: 17, speed: 3.0, offset: 2.5, epoch: 120 },
    { id: 'fE', label: '宽影碎片 ε', code: 'DBR-E', diameter: 32, directionDeg: 22, speed: 3.0, offset: -7, epoch: 120 },
    { id: 'fF', label: '急转碎片 ζ', code: 'DBR-F', diameter: 21, directionDeg: 40, speed: 3.7, offset: -3, epoch: 121 },
  ],
  truthId: 'fB',
};

export const MAX_STATIONS = 3;
/** 弦组聚类的横向弦偏容差（m）：弦偏相近的站视为同一条观测弦的重复信息。 */
export const CHORD_GROUP_TOL = 3.2;
/** 发射前候选可区分性的归一化距离阈值。 */
export const CANDIDATE_SEP_TOL = 2.6;
