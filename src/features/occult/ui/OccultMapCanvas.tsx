import { useEffect, useRef } from 'react';
import type { OccultMission } from '../useOccultMission';
import { FIELD_HEIGHT, FIELD_WIDTH, stars } from '../../orbits/lib/field';
import { OCCULT_SITES } from '../model/commission';
import type { RoutePlan } from '../model/types';
import { trackFrame } from '../lib/chord';
import { sampleRoute } from '../lib/route';

interface Props {
  mission: OccultMission;
}

export function OccultMapCanvas({ mission }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { viewTime, departure, selection, phase, run, analysis } = mission;
  const route: RoutePlan | null = run?.route ?? analysis?.route ?? null;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !departure) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    ctx.fillStyle = '#0b1317';
    ctx.fillRect(0, 0, FIELD_WIDTH, FIELD_HEIGHT);
    for (const star of stars) {
      ctx.fillStyle = 'rgba(183,210,220,' + star.alpha + ')';
      ctx.fillRect(star.x, star.y, star.size, star.size);
    }

    ctx.save();
    ctx.translate(FIELD_WIDTH / 2, FIELD_HEIGHT / 2);

    // 测绘网格
    ctx.strokeStyle = 'rgba(48,64,61,0.5)';
    ctx.lineWidth = 1;
    for (let gx = -300; gx <= 300; gx += 50) {
      ctx.beginPath(); ctx.moveTo(gx, -220); ctx.lineTo(gx, 220); ctx.stroke();
    }
    for (let gy = -200; gy <= 200; gy += 50) {
      ctx.beginPath(); ctx.moveTo(-335, gy); ctx.lineTo(335, gy); ctx.stroke();
    }

    // 标称漂移弦
    const nominal = run?.truth ?? { directionDeg: 22, offset: 2 };
    const frame = trackFrame(nominal.directionDeg);
    const lineOrigin = { x: frame.n.x * nominal.offset, y: frame.n.y * nominal.offset };
    ctx.strokeStyle = 'rgba(233,184,104,0.55)';
    ctx.setLineDash([7, 7]);
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(lineOrigin.x - frame.u.x * 330, lineOrigin.y - frame.u.y * 330);
    ctx.lineTo(lineOrigin.x + frame.u.x * 330, lineOrigin.y + frame.u.y * 330);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(233,184,104,0.85)';
    ctx.font = '600 11px system-ui';
    const labelPos = { x: lineOrigin.x + frame.u.x * 218 + frame.n.x * 16, y: lineOrigin.y + frame.u.y * 218 + frame.n.y * 16 };
    ctx.fillText('标称漂移弦 θ=' + nominal.directionDeg + '°', labelPos.x, labelPos.y);

    // 背景光源「烛龙」
    ctx.fillStyle = '#e8be78';
    ctx.shadowColor = '#e8be78';
    ctx.shadowBlur = 20;
    ctx.beginPath(); ctx.arc(0, 0, 7, 0, 2 * Math.PI); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.font = '600 11px system-ui';
    ctx.fillStyle = '#edc476';
    ctx.fillText('烛龙 · 背景光源', 12, -10);

    // 部署航线
    if (route && route.legs.length) {
      ctx.strokeStyle = 'rgba(109,186,214,0.75)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(departure.position.x, departure.position.y);
      for (const leg of route.legs) ctx.lineTo(leg.to.x, leg.to.y);
      ctx.stroke();
      for (const stop of route.stops) {
        const site = OCCULT_SITES.find(s => s.id === stop.siteId)!;
        ctx.fillStyle = 'rgba(109,186,214,0.9)';
        ctx.beginPath(); ctx.arc(site.position.x, site.position.y, 2.6, 0, 2 * Math.PI); ctx.fill();
      }
    }

    // 回放中的碎片阴影
    if (run) {
      const truth = run.truth;
      const f = trackFrame(truth.directionDeg);
      const center = {
        x: f.n.x * truth.offset + f.u.x * truth.speed * (viewTime - truth.epoch),
        y: f.n.y * truth.offset + f.u.y * truth.speed * (viewTime - truth.epoch),
      };
      const radius = truth.diameter / 2;
      ctx.fillStyle = 'rgba(233,184,104,0.16)';
      ctx.strokeStyle = 'rgba(233,184,104,0.9)';
      ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.arc(center.x, center.y, radius, 0, 2 * Math.PI); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#f6d9a0';
      ctx.beginPath(); ctx.arc(center.x, center.y, 2.6, 0, 2 * Math.PI); ctx.fill();
    }

    const recordBySite = new Map((run?.records ?? []).map(r => [r.siteId, r]));
    const selectedSet = new Set(selection);

    // 备选港位 / 探头
    for (const site of OCCULT_SITES) {
      const selected = selectedSet.has(site.id);
      const record = recordBySite.get(site.id);
      const { x, y } = site.position;
      let markerColor = site.color;
      if (record?.status === 'recorded') markerColor = '#86d7ae';
      if (record?.status === 'late') markerColor = '#e06c75';
      if (record?.status === 'shadowMiss') markerColor = '#6f827d';
      const deployed = record ? viewTime >= record.readyTime + 0.01 : selected && phase === 'plan';

      if (selected) {
        ctx.strokeStyle = markerColor;
        ctx.globalAlpha = 0.9;
        ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.arc(x, y, 9, 0, 2 * Math.PI); ctx.stroke();
        ctx.globalAlpha = 1;
      }
      if (deployed && record) {
        ctx.strokeStyle = markerColor;
        ctx.globalAlpha = 0.35 + 0.25 * Math.sin(viewTime * 2);
        ctx.beginPath(); ctx.arc(x, y, 13, 0, 2 * Math.PI); ctx.stroke();
        ctx.globalAlpha = 1;
      }
      // 遮光进行中的高亮环
      if (record?.status === 'recorded' && record.ingress !== undefined && record.egress !== undefined &&
        viewTime >= record.ingress && viewTime <= record.egress) {
        ctx.strokeStyle = '#fff3d8';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(x, y, 12, 0, 2 * Math.PI); ctx.stroke();
        ctx.lineWidth = 1;
      }
      // 菱形探头
      ctx.fillStyle = markerColor;
      ctx.globalAlpha = selected || record ? 1 : 0.5;
      ctx.beginPath();
      ctx.moveTo(x, y - 5); ctx.lineTo(x + 5, y); ctx.lineTo(x, y + 5); ctx.lineTo(x - 5, y);
      ctx.closePath(); ctx.fill();
      ctx.globalAlpha = 1;

      ctx.font = (selected ? '700 12px' : '500 11px') + ' system-ui';
      ctx.fillStyle = selected || record ? '#e6f0ee' : 'rgba(200,218,214,0.62)';
      ctx.fillText(site.name, x + 10, y - 9);
      ctx.font = '500 9px ui-monospace, monospace';
      ctx.fillStyle = markerColor;
      ctx.fillText(site.code + (record?.status === 'late' ? ' · 漏测' : record?.status === 'recorded' ? ' · 已遮光' : ''), x + 10, y + 4);
    }

    // 出发港
    ctx.fillStyle = departure.portColor;
    ctx.strokeStyle = departure.portColor;
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(departure.position.x, departure.position.y, 5, 0, 2 * Math.PI); ctx.stroke();
    ctx.font = '600 11px system-ui';
    ctx.fillStyle = departure.portColor;
    ctx.fillText('出发 · ' + departure.portName, departure.position.x - 8, departure.position.y + 20);

    // 运输船
    if (route) {
      const sampled = sampleRoute(route, viewTime);
      const leg = route.legs[sampled.activeLeg];
      const heading = leg ? Math.atan2(leg.to.y - leg.from.y, leg.to.x - leg.from.x) : 0;
      ctx.save();
      ctx.translate(sampled.position.x, sampled.position.y);
      ctx.rotate(heading);
      ctx.fillStyle = '#fff3d8';
      ctx.shadowColor = '#fff3d8';
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.moveTo(9, 0); ctx.lineTo(-6, 4.5); ctx.lineTo(-3, 0); ctx.lineTo(-6, -4.5);
      ctx.closePath(); ctx.fill();
      ctx.shadowBlur = 0;
      ctx.restore();
    }
    ctx.restore();
  }, [viewTime, departure, selection, route, run, phase, analysis]);

  return <canvas ref={canvasRef} width={FIELD_WIDTH * 2} height={FIELD_HEIGHT * 2}
    className="occ-map-canvas" role="img" aria-label="掩星站位、部署航线与碎片阴影航图" />;
}
