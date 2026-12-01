import type { OccultRecord } from '../model/types';
import { formatTime } from '../../../shared/time';

interface Props {
  record: OccultRecord;
  time: number | null;
  width?: number;
  height?: number;
}

const W = 264;
const H = 64;
const PAD_L = 8;
const PAD_R = 8;
const PAD_T = 8;
const PAD_B = 14;
const FLUX_TOP = 1.02;
const FLUX_BOTTOM = 0.76;

export function LightCurve({ record, time }: Props) {
  if (record.status !== 'recorded' || !record.curve || record.curve.length < 2) {
    return <div className={'lightcurve lightcurve-miss ' + record.status}>
      <span className="lc-flat-line" />
      <span>{record.status === 'late' ? '探头迟到 · 无亮度记录' : '未遭遇遮光 · 无下降区间'}</span>
    </div>;
  }
  const start = record.curveStart!;
  const end = record.curveEnd!;
  const xOf = (t: number) => PAD_L + ((t - start) / (end - start)) * (W - PAD_L - PAD_R);
  const yOf = (flux: number) => PAD_T + ((FLUX_TOP - flux) / (FLUX_TOP - FLUX_BOTTOM)) * (H - PAD_T - PAD_B);

  const path = record.curve.map((p, i) => `${i === 0 ? 'M' : 'L'}${xOf(p.t).toFixed(1)},${yOf(p.flux).toFixed(1)}`).join(' ');
  const area = `${path} L${xOf(end).toFixed(1)},${H - PAD_B} L${xOf(start).toFixed(1)},${H - PAD_B} Z`;
  const tone = record.supportRole === 'primary' ? '#f2c887' : record.supportRole === 'corroborating' ? '#86d7ae' : '#7fb6c9';
  const cursorX = time === null ? null : xOf(Math.min(end, Math.max(start, time)));
  const inDip = time !== null && record.ingress !== undefined && record.egress !== undefined && time >= record.ingress && time <= record.egress;

  return <svg className="lightcurve" viewBox={`0 0 ${W} ${H}`} role="img"
    aria-label={`${record.siteName}亮度下降曲线，遮挡区间 ${formatTime(record.ingress!)} 至 ${formatTime(record.egress!)}`}>
    <rect x={PAD_L} y={PAD_T} width={W - PAD_L - PAD_R} height={H - PAD_T - PAD_B} fill="#0c1518" rx="3" />
    <line x1={PAD_L} y1={yOf(1)} x2={W - PAD_R} y2={yOf(1)} stroke="#2a3a37" strokeWidth="1" strokeDasharray="3 4" />
    {record.ingress !== undefined && record.egress !== undefined && <>
      <line x1={xOf(record.ingress)} y1={PAD_T} x2={xOf(record.ingress)} y2={H - PAD_B} stroke="#55736a" strokeWidth="1" strokeDasharray="2 3" />
      <line x1={xOf(record.egress)} y1={PAD_T} x2={xOf(record.egress)} y2={H - PAD_B} stroke="#55736a" strokeWidth="1" strokeDasharray="2 3" />
      <rect x={xOf(record.ingress)} y={PAD_T} width={Math.max(0, xOf(record.egress) - xOf(record.ingress))}
        height={H - PAD_T - PAD_B} fill={tone} opacity={inDip ? 0.22 : 0.1} />
    </>}
    <path d={area} fill={tone} opacity="0.12" />
    <path d={path} fill="none" stroke={tone} strokeWidth="1.6" strokeLinejoin="round" />
    {cursorX !== null && <line x1={cursorX} y1={PAD_T - 2} x2={cursorX} y2={H - PAD_B} stroke="#fff3d8" strokeWidth="1.2" />}
    <text x={PAD_L} y={H - 4} className="lc-axis">T+{start.toFixed(0)}</text>
    <text x={W - PAD_R} y={H - 4} textAnchor="end" className="lc-axis">T+{end.toFixed(0)}</text>
  </svg>;
}
