import type { Vec } from '../../../shared/geometry';
import { OCCULT_COMMISSION, occultSite } from '../model/commission';
import type { RouteLeg, RoutePlan, RouteStop, SiteWindow } from '../model/types';
import { dist, predictChord } from './chord';

export interface Departure {
  time: number;
  position: Vec;
  portName: string;
  portColor: string;
}

function permutations<T>(items: readonly T[]): T[][] {
  if (items.length <= 1) return [items.slice()];
  const out: T[][] = [];
  items.forEach((item, i) => {
    const rest = items.filter((_, j) => j !== i);
    for (const tail of permutations(rest)) out.push([item, ...tail]);
  });
  return out;
}

/** 单站直达窗口（不考虑多站串联），用于站位卡片。 */
export function siteWindow(siteId: string, departure: Departure): SiteWindow {
  const site = occultSite(siteId);
  const commission = OCCULT_COMMISSION;
  const travel = dist(departure.position, site.position) / commission.cruiseSpeed;
  const arrive = departure.time + travel;
  const ready = arrive + commission.deployTicks;
  // 必须在标称星历下该站遮光开始前完成就位（含校准）
  const predicted = predictChord(site.position, commission.nominal);
  const deadline = predicted.hit ? predicted.ingress - commission.warmupTicks : commission.epoch + 30;
  const feasible = ready <= deadline;
  return {
    siteId, travel, arrive, ready, feasible,
    windowStart: arrive,
    windowEnd: deadline - commission.deployTicks,
  };
}

interface ScheduleResult {
  order: string[];
  legs: RouteLeg[];
  stops: RouteStop[];
  endTime: number;
  lateCount: number;
}

function evaluateOrder(order: readonly string[], departure: Departure): ScheduleResult {
  const commission = OCCULT_COMMISSION;
  const legs: RouteLeg[] = [];
  const stops: RouteStop[] = [];
  let t = departure.time;
  let pos = departure.position;
  let lateCount = 0;

  for (const siteId of order) {
    const site = occultSite(siteId);
    const travel = dist(pos, site.position) / commission.cruiseSpeed;
    const start = t;
    const arrive = t + travel;
    legs.push({ from: pos, to: site.position, start, end: arrive, siteId });
    const ready = arrive + commission.deployTicks;
    const predicted = predictChord(site.position, commission.nominal);
    const feasible = predicted.hit ? ready <= predicted.ingress - commission.warmupTicks : false;
    if (!feasible) lateCount += 1;
    stops.push({ siteId, arrive, ready, feasible });
    t = ready;
    pos = site.position;
  }
  return { order: order.slice(), legs, stops, endTime: t, lateCount };
}

/**
 * 枚举至多 3 站的全部访问顺序：优先让所有站在各自遮光开始前就位，
 * 其次迟到站最少，最后总耗时最短。
 */
export function planRoute(selection: readonly string[], departure: Departure): RoutePlan {
  const candidates = permutations(selection);
  let best: ScheduleResult | null = null;
  for (const order of candidates) {
    const result = evaluateOrder(order, departure);
    if (!best ||
      result.lateCount < best.lateCount ||
      (result.lateCount === best.lateCount && result.endTime < best.endTime)) {
      best = result;
    }
  }
  const chosen = best ?? evaluateOrder(selection, departure);
  return { order: chosen.order, legs: chosen.legs, stops: chosen.stops, endTime: chosen.endTime };
}

/** 回放/动画采样：运输船在航线某时刻的位置与当前所在航段。 */
export function sampleRoute(route: RoutePlan, time: number): { position: Vec; activeLeg: number; deployed: Set<string> } {
  const deployed = new Set<string>();
  for (const stop of route.stops) if (time >= stop.ready) deployed.add(stop.siteId);

  for (let i = 0; i < route.legs.length; i++) {
    const leg = route.legs[i];
    if (time <= leg.end || i === route.legs.length - 1) {
      const span = leg.end - leg.start;
      const fraction = span > 0 ? Math.min(1, Math.max(0, (time - leg.start) / span)) : 1;
      return {
        position: { x: leg.from.x + (leg.to.x - leg.from.x) * fraction, y: leg.from.y + (leg.to.y - leg.from.y) * fraction },
        activeLeg: i,
        deployed,
      };
    }
  }
  const last = route.legs.at(-1)!;
  return { position: last.to, activeLeg: route.legs.length - 1, deployed };
}
