import { ArrowLeftRight, CircleAlert, Crosshair, ListOrdered, Rocket, Sparkles } from 'lucide-react';
import { OCCULT_COMMISSION, occultSite } from '../model/commission';
import type { OccultMission } from '../useOccultMission';
import { formatTime } from '../../../shared/time';

export function PlanAnalysis({ mission, locked }: { mission: OccultMission; locked?: boolean }) {
  const { analysis, phase, selection, applySwap, recommend, launch, editSelection } = mission;
  if (!analysis) return null;
  const isLocked = Boolean(locked) || phase === 'running';
  const hasLateStop = analysis.route.stops.some(stop => !stop.feasible);
  const swap = analysis.recommendedSwap;
  const swapAdd = swap ? occultSite(swap.addId) : null;
  const swapRemove = swap ? occultSite(swap.removeId) : null;
  const sameCombo = (ids: readonly string[]) => ids.length === selection.length && ids.every(id => selection.includes(id));

  return <section className="panel occ-subpanel">
    <div className="panel-head"><h2><Crosshair size={16} /> 组合推演 · 发射前</h2>
      <span className={'meta ' + (analysis.collinear ? 'warn-text' : 'ok-text')}>
        {analysis.independentGroups} 条独立弦
      </span></div>
    <div className="panel-body occ-plan-body">
      <div className="occ-route-table">
        <div className="occ-route-row occ-route-head"><span>部署顺序</span><span>抵达</span><span>探头就绪</span><span>时段</span></div>
        {analysis.route.stops.map((stop, i) => {
          const site = occultSite(stop.siteId);
          return <div key={stop.siteId} className="occ-route-row">
            <span><i style={{ background: site.color }} />{i + 1}. {site.name}</span>
            <span className="numeric">{formatTime(stop.arrive)}</span>
            <span className="numeric">{formatTime(stop.ready)}</span>
            <span className={'occ-route-status ' + (stop.feasible ? 'ok-text' : 'bad-text')}>
              {stop.feasible ? '可就位' : '赶不上'}
            </span>
          </div>;
        })}
      </div>

      <div className="occ-rank">
        <div className="occ-subhead"><span><ListOrdered size={13} /> 站位组合（按出证把握）</span><span className="meta">点击采用</span></div>
        <div className="occ-rank-list">
          {analysis.ranked.slice(0, 5).map((combo, index) => <button key={combo.ids.join('+')} type="button"
            className={'occ-rank-row ' + (sameCombo(combo.ids) ? 'current' : '')}
            disabled={isLocked} onClick={() => editSelection(combo.ids)}>
            <span className="occ-rank-no">{index + 1}</span>
            <span className="occ-rank-label">{combo.label}</span>
            <span className="occ-rank-tags">
              <em>{combo.groups} 弦组</em>
              <em className={combo.feasible ? 'ok-text' : 'bad-text'}>{combo.feasible ? '时段可达' : '含赶不上'}</em>
              <em className={combo.ready ? 'rank-ready' : 'rank-weak'}>{combo.ready ? '可约束 D/θ' : '需实测'}</em>
            </span>
          </button>)}
        </div>
      </div>

      <div className={'occ-geo-note ' + (analysis.collinear ? 'warn' : 'good')}>
        {analysis.collinear
          ? <>三站共线偏差仅 {analysis.chordSpread.toFixed(1)} m，几乎排在同一条观测弦上；全部收到信号也只是同一弦位的重复数据，直径与漂移方向仍有多组候选。</>
          : <>站位横向弦偏分散（共线偏差 {analysis.chordSpread.toFixed(1)} m），构成 {analysis.independentGroups} 条独立观测弦，可交叉约束直径与方向。</>}
      </div>

      <div className="occ-candidates">
        <div className="occ-subhead">仍不能区分的候选
          <span className="meta">{analysis.ambiguousCount > 0 ? analysis.ambiguousCount + ' 个登记碎片同簇' : '全部可区分'}</span>
        </div>
        <div className="occ-cluster-list">
          {analysis.clusters.map(cluster => {
            const members = OCCULT_COMMISSION.candidates.filter(c => cluster.candidateIds.includes(c.id));
            return <div key={cluster.key} className={'occ-cluster ' + (cluster.distinguishable ? 'single' : 'ambiguous')}>
              <div className="occ-cluster-codes">
                {members.map(c => <span key={c.id} className="occ-cand-chip" title={`${c.label} · D=${c.diameter}m · θ=${c.directionDeg}°`}>
                  {c.code}<small>D{c.diameter} · θ{c.directionDeg}°</small>
                </span>)}
              </div>
              <span className="occ-cluster-tag">{cluster.distinguishable ? '可分辨' : '同簇难分'}</span>
            </div>;
          })}
        </div>
      </div>

      {swap && swapAdd && swapRemove && phase === 'plan' && <button type="button" className="occ-swap-btn" disabled={isLocked} onClick={applySwap}>
        <ArrowLeftRight size={15} />
        <span>用较晚但角度不同的「{swapAdd.name}」替换重复弦位「{swapRemove.name}」</span>
      </button>}
      <p className="occ-swap-reason">{swap?.reason ?? '当前组合已具备异角弦位，无需替换。'}</p>

      <div className="occ-actions">
        <button type="button" className="occ-recommend-btn" disabled={isLocked} onClick={recommend}>
          <Sparkles size={14} /> 采用最优组合
        </button>
        <button type="button" className="primary occ-launch-btn" disabled={isLocked || selection.length === 0} onClick={launch}>
          <Rocket size={16} /> {phase === 'running' ? '部署与遮光回放中…' : '发射 · 部署探头'}
        </button>
      </div>
      {hasLateStop && <p className="occ-warning"><CircleAlert size={13} /> 组合中存在赶不上的站位：该站将记为漏测，且不能由同弦后续站的重复数据补齐。</p>}
    </div>
  </section>;
}
