import { Check, MapPin, TriangleAlert } from 'lucide-react';
import { MAX_STATIONS, OCCULT_SITES } from '../model/commission';
import type { OccultMission } from '../useOccultMission';
import { siteWindow } from '../lib/route';
import { formatTime } from '../../../shared/time';

export function StationPicker({ mission, locked }: { mission: OccultMission; locked?: boolean }) {
  const { selection, departure, phase, toggleSite } = mission;
  const isLocked = Boolean(locked) || phase === 'running' || !departure;
  const windows = new Map(OCCULT_SITES.map(site => [site.id, siteWindow(site.id, departure!)]));

  return <section className="panel occ-subpanel">
    <div className="panel-head"><h2><MapPin size={16} /> 备选港位 · 部署探头</h2>
      <span className="meta">{selection.length}/{MAX_STATIONS} 处</span></div>
    <div className="panel-body occ-site-list">
      {OCCULT_SITES.map(site => {
        const selected = selection.includes(site.id);
        const win = windows.get(site.id)!;
        const full = selection.length >= MAX_STATIONS && !selected;
        return <button key={site.id} type="button"
          className={'occ-site-row ' + (selected ? 'selected' : '') + (win.feasible ? '' : ' unreachable')}
          aria-pressed={selected} disabled={isLocked || full}
          onClick={() => toggleSite(site.id)} title={site.note}>
          <span className="occ-site-mark" style={{ background: site.color }}>
            {selected ? <Check size={13} color="#10231a" strokeWidth={3} /> : null}
          </span>
          <span className="occ-site-main">
            <span className="occ-site-name">{site.name}<small>{site.code}</small></span>
            <span className="occ-site-note">{site.note}</span>
            <span className="occ-site-window">
              {formatTime(win.arrive)} 抵达 · 部署就绪 {formatTime(win.ready)}
            </span>
          </span>
          <span className={'occ-site-badge ' + (win.feasible ? 'ok' : 'bad')}>
            {win.feasible ? '可赶到' : <><TriangleAlert size={11} />赶不上</>}
          </span>
        </button>;
      })}
      <p className="occ-hint">最多选三处；窗口按运输船当前港位与星系时钟实时推算，迟到站位在回放中记为漏测。</p>
    </div>
  </section>;
}
