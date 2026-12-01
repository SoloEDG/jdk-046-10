import { ArrowRight, Telescope } from 'lucide-react';
import { OCCULT_COMMISSION } from '../model/commission';

interface Props {
  accepted: boolean;
  summary: string | null;
  disabled?: boolean;
  onAccept: () => void;
  onOpen: () => void;
}

export function OccultOrderCard({ accepted, summary, disabled, onAccept, onOpen }: Props) {
  const req = OCCULT_COMMISSION.requirement;
  return <div className={'order-card occ-order-entry ' + (accepted ? 'active-order' : '')}>
    <div className="order-title">
      <Telescope size={15} className="occ-entry-icon" />
      <strong>{OCCULT_COMMISSION.title}</strong>
      <span className="reward">+{OCCULT_COMMISSION.reward} CR</span>
    </div>
    <div className="route">
      <span>{OCCULT_COMMISSION.client}</span>
      <ArrowRight size={13} />
      <span>6 处备选港位 · 至多部署 3 探头</span>
    </div>
    <div className="order-summary occ-entry-constraints">
      <span className="occ-chip">直径 {req.diameterMin}–{req.diameterMax} m</span>
      <span className="occ-chip">方向 {req.directionMinDeg}–{req.directionMaxDeg}°</span>
      <span className="occ-chip">时钟 T+{OCCULT_COMMISSION.epoch} 到点</span>
    </div>
    <div className="order-foot">
      <span className="occ-entry-status">{accepted ? (summary ?? '任务台已打开 · 发射前推演中') : '专项测距委托 · 发射前需完成站位推演'}</span>
      {accepted
        ? <button onClick={onOpen}>进入任务台</button>
        : <button className="occ-accept-btn" disabled={disabled} onClick={onAccept}>承接委托</button>}
    </div>
  </div>;
}
