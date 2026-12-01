import { Award, BadgeCheck, CircleSlash, FileCheck2, ListVideo, Loader2, MousePointerClick } from 'lucide-react';
import { OCCULT_COMMISSION, occultSite } from '../model/commission';
import type { OccultRecord } from '../model/types';
import type { OccultMission } from '../useOccultMission';
import { formatTime } from '../../../shared/time';
import { LightCurve } from './LightCurve';

const VERDICT_TEXT = {
  certified: { title: '测距证书已签发', cls: 'cert-ok', icon: BadgeCheck },
  insufficient: { title: '证据不足 · 不予出证', cls: 'cert-no', icon: CircleSlash },
  outOfSpec: { title: '超出交付约束 · 不予出证', cls: 'cert-no', icon: CircleSlash },
} as const;

function roleBadge(record: OccultRecord, certified: boolean) {
  if (record.status !== 'recorded') return <span className="occ-role bad">漏测</span>;
  if (!certified) return <span className="occ-role muted">{record.groupLabel ?? '遮光记录'}</span>;
  if (record.supportRole === 'primary') return <span className="occ-role gold"><Award size={11} /> 证书共同支持</span>;
  if (record.supportRole === 'corroborating') return <span className="occ-role mint">同弦重复印证</span>;
  return <span className="occ-role muted">{record.groupLabel}</span>;
}

export function RecordLedger({ mission }: { mission: OccultMission }) {
  const { run, viewTime, seek, phase } = mission;
  if (!run) return null;
  const inf = run.inference;
  const verdict = VERDICT_TEXT[inf.verdict];
  const VerdictIcon = verdict.icon;
  const req = OCCULT_COMMISSION.requirement;

  const ordered = [...run.records].sort((a, b) => (a.midTime ?? a.arriveTime) - (b.midTime ?? b.arriveTime));
  const obsNo = new Map<string, string>();
  let obsIndex = 0;
  for (const r of ordered) if (r.status === 'recorded') { obsIndex += 1; obsNo.set(r.siteId, 'OBS-' + String(obsIndex).padStart(2, '0')); }
  const reviewing = phase === 'review';

  const seekRecord = (record: OccultRecord) => {
    if (phase === 'running') return;
    seek(record.measuredMid ?? record.midTime ?? run.timelineStart);
  };

  return <section className="panel occ-ledger" id="occ-certificate">
    <div className="panel-head"><h2><ListVideo size={16} /> 真实遮光回放 · 测距证书</h2>
      <span className="meta">任务 {run.id} · {reviewing
        ? (run.certified ? '已结算 +' + run.reward + ' CR' : '未出证 · 无酬金')
        : '部署与遮光回放中'}</span></div>
    <div className="panel-body">
      {reviewing ? <div className={'occ-cert-banner ' + verdict.cls}>
        <VerdictIcon size={22} />
        <div className="occ-cert-text">
          <strong>{verdict.title}{inf.certificateNo ? ` · ${inf.certificateNo}` : ''}</strong>
          <span>交付约束：直径 {req.diameterMin}–{req.diameterMax} m ｜ 漂移方向 {req.directionMinDeg}–{req.directionMaxDeg}°（{OCCULT_COMMISSION.client}）</span>
          {inf.interval && <span className="numeric">
            反演收敛：D {inf.interval.dMin.toFixed(1)}–{inf.interval.dMax.toFixed(1)} m ｜ θ {inf.interval.thMin.toFixed(1)}–{inf.interval.thMax.toFixed(1)}° ｜ 独立弦组 {inf.independentGroups}
          </span>}
        </div>
        {run.certified && <FileCheck2 size={26} className="occ-cert-stamp" />}
      </div> : <div className="occ-cert-banner occ-live-banner">
        <Loader2 size={20} className="occ-spin" />
        <div className="occ-cert-text">
          <strong>探头部署与遮光回放进行中</strong>
          <span>运输船正沿航线投放探头；时钟到点后各站亮度下降区间逐次记录，回放结束即给出直径 / 方向约束与证书结论。</span>
        </div>
      </div>}

      {reviewing && inf.compatibleCandidateIds.length > 0 && <div className="occ-compatible">
        <span>实测比对登记册后仍相容的候选：</span>
        {inf.compatibleCandidateIds.map(id => {
          const c = OCCULT_COMMISSION.candidates.find(item => item.id === id);
          return c ? <span key={id} className="occ-cand-chip match">{c.code} · {c.label}（D {c.diameter} m / θ {c.directionDeg}°）</span> : null;
        })}
      </div>}

      {reviewing && inf.supportingSiteIds.length > 0 && <div className="occ-support-line">
        <span>共同支持证书的真实遮光：</span>
        {inf.supportingSiteIds.map(id => {
          const record = run.records.find(r => r.siteId === id)!;
          return <button key={id} className="occ-support-chip" onClick={() => seekRecord(record)}>
            <Award size={12} /> {obsNo.get(id)} · {record.siteName}（{record.groupLabel}）
          </button>;
        })}
        {inf.corroboratingSiteIds.map(id => {
          const record = run.records.find(r => r.siteId === id)!;
          return <button key={id} className="occ-support-chip corroborate" onClick={() => seekRecord(record)}>
            {obsNo.get(id)} · {record.siteName}（同弦印证）
          </button>;
        })}
      </div>}

      <div className="occ-record-grid">
        {ordered.map(record => {
          const clickable = record.status === 'recorded';
          return <article key={record.siteId}
            className={'occ-record-card ' + record.status + ' role-' + record.supportRole}
            onClick={() => clickable && seekRecord(record)}
            title={clickable ? '点击回放该次遮光' : record.reason}>
            <div className="occ-record-head">
              <span className="occ-record-id">{obsNo.get(record.siteId) ?? 'MISS'}</span>
              <strong>{record.siteName}</strong>
              <small>{record.siteCode}</small>
              {roleBadge(record, reviewing && run.certified)}
            </div>
            <LightCurve record={record} time={viewTime} />
            <div className="occ-record-meta">
              {record.status === 'recorded' ? <>
                <span>下降区间 <strong>{formatTime(record.ingress!)}–{formatTime(record.egress!)}</strong></span>
                <span>时长 <strong>{record.duration!.toFixed(2)}</strong> 钟点</span>
                <span>中点 <strong>{formatTime(record.measuredMid!)}</strong></span>
              </> : <>
                <span className="bad-text">{record.reason}</span>
              </>}
            </div>
            {clickable && <div className="occ-record-seek"><MousePointerClick size={11} /> 点击定位回放</div>}
          </article>;
        })}
      </div>

      {reviewing && <>
        <ul className="occ-reasons">
          {inf.reasons.map((reason, i) => <li key={i}>{reason}</li>)}
        </ul>
        <div className="occ-ledger-actions">
          <button type="button" className="text-button" onClick={mission.backToPlan}>调整站位，重新规划</button>
        </div>
      </>}
    </div>
  </section>;
}
