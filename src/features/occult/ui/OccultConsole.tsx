import { useEffect, useRef } from 'react';
import { Pause, Play, Rewind, Telescope } from 'lucide-react';
import { OCCULT_COMMISSION } from '../model/commission';
import type { OccultMission } from '../useOccultMission';
import { formatTime } from '../../../shared/time';
import { OccultMapCanvas } from './OccultMapCanvas';
import { StationPicker } from './StationPicker';
import { PlanAnalysis } from './PlanAnalysis';
import { RecordLedger } from './RecordLedger';
import './occult.css';

export function OccultConsole({ mission, locked = false }: { mission: OccultMission; locked?: boolean }) {
  const { phase, run, viewTime, playing, cursor, seek, togglePlay, departure } = mission;
  const ledgerRef = useRef<HTMLDivElement>(null);
  const boundsStart = run?.timelineStart ?? departure?.time ?? 0;
  const boundsEnd = run?.timelineEnd ?? OCCULT_COMMISSION.epoch + 40;
  const sliderValue = phase === 'running' ? mission.clock : (cursor ?? viewTime);

  useEffect(() => {
    if (phase === 'review') {
      const node = document.getElementById('occ-certificate');
      node?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [phase, run?.id]);

  const modeLabel = phase === 'plan' ? '发射前规划' : phase === 'running' ? '部署与遮光回放中' : '回放 · 证书核验';

  return <section className="panel occult-console" id="occult-console">
    <div className="panel-head">
      <h2><Telescope size={17} /> 移动碎片掩星测距 · 专项委托</h2>
      <div className="occ-head-right">
        <span className="meta">{OCCULT_COMMISSION.client} · 酬金 {OCCULT_COMMISSION.reward} CR · 时钟到点 T+{OCCULT_COMMISSION.epoch}</span>
        <button className="text-button" onClick={mission.resetAll}>取消委托</button>
      </div>
    </div>
    <div className="panel-body">
      <div className="occ-grid">
        <div className="occ-left">
          <div className="occ-map-wrap">
            <OccultMapCanvas mission={mission} />
            <div className="occ-map-hud"><span>任务时钟 · {modeLabel}</span><strong>{formatTime(viewTime)}</strong></div>
          </div>
          <div className="occ-legend">
            <span><i style={{ background: '#e8be78' }} />背景光源 烛龙</span>
            <span><i style={{ background: '#e9b868' }} />标称漂移弦 / 碎片阴影</span>
            <span><i style={{ background: '#6dbad6' }} />运输船部署航线</span>
            <span><i className="occ-legend-diamond" />备选港位</span>
            <span><i style={{ background: '#86d7ae' }} />有效遮光</span>
            <span><i style={{ background: '#e06c75' }} />漏测</span>
          </div>
          <div className="occ-playback">
            <button title="跳至回放起点" aria-label="跳至回放起点" disabled={phase !== 'review'}
              onClick={() => seek(boundsStart)}><Rewind size={15} /></button>
            <button title={playing ? '暂停回放' : '播放回放'} aria-label={playing ? '暂停回放' : '播放回放'}
              disabled={phase !== 'review'} onClick={togglePlay}>
              {playing ? <Pause size={15} /> : <Play size={15} />}
            </button>
            <span className="numeric occ-clock-readout">{formatTime(sliderValue)}</span>
            <input type="range" min={boundsStart} max={boundsEnd} step="any" value={sliderValue}
              disabled={phase === 'plan' || phase === 'running'} aria-label="掩星任务回放进度"
              onChange={event => seek(event.currentTarget.valueAsNumber)} />
          </div>
          {run ? <div ref={ledgerRef}><RecordLedger mission={mission} /></div>
            : <div className="occ-prelaunch">
              <Telescope size={18} />
              <p>发射后，运输船按航线部署探头；时钟到点时各站记录亮度下降区间。这里将逐次回放<strong>哪几次真实遮光共同支持测距证书</strong>，并标出同弦重复与漏测。</p>
            </div>}
        </div>
        <aside className="occ-right">
          <StationPicker mission={mission} locked={locked} />
          <PlanAnalysis mission={mission} locked={locked} />
        </aside>
      </div>
    </div>
  </section>;
}
