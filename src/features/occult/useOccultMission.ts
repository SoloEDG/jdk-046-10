import { useEffect, useMemo, useRef, useState } from 'react';
import type { PortId } from '../../shared/document';
import { port, portState } from '../orbits';
import { MAX_STATIONS } from './model/commission';
import type { OccultRun } from './model/types';
import { analyzeSelection, bestCombo, simulateOccultRun } from './lib/analysis';
import type { Departure } from './lib/route';

export type OccultPhase = 'plan' | 'running' | 'review';

/** 回放速度：每真实毫秒推进的时钟单位（50 单位/秒）。 */
const PLAY_RATE = 0.05;
const INITIAL_SELECTION = ['p1', 'p2', 'p3'];

export function useOccultMission() {
  const [accepted, setAccepted] = useState(false);
  const [departure, setDeparture] = useState<Departure | null>(null);
  const [selection, setSelection] = useState<string[]>(INITIAL_SELECTION);
  const [phase, setPhase] = useState<OccultPhase>('plan');
  const [run, setRun] = useState<OccultRun | null>(null);
  const [clock, setClock] = useState(0);
  const [cursor, setCursor] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [runSeq, setRunSeq] = useState(0);
  const rafRef = useRef(0);

  const analysis = useMemo(
    () => (departure && selection.length > 0 ? analyzeSelection(selection, departure) : null),
    [selection, departure],
  );

  // 部署 + 遮光过程的实时动画时钟
  useEffect(() => {
    if (phase !== 'running' || !run) return;
    const start = performance.now();
    const base = run.timelineStart;
    const tick = (now: number) => {
      const time = Math.min(run.timelineEnd, base + (now - start) * PLAY_RATE);
      setClock(time);
      if (time < run.timelineEnd) {
        rafRef.current = requestAnimationFrame(tick);
      } else {
        setPhase('review');
        setCursor(run.timelineEnd);
        setPlaying(false);
      }
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafRef.current);
  }, [phase, run]);

  // 回放播放（按帧 dt 推进）
  useEffect(() => {
    if (!playing || phase !== 'review' || !run) return;
    let previous = performance.now();
    let animation = 0;
    const advance = (now: number) => {
      const elapsed = now - previous;
      previous = now;
      setCursor(value => {
        const next = Math.min(run.timelineEnd, (value ?? run.timelineStart) + elapsed * PLAY_RATE);
        if (next >= run.timelineEnd) setPlaying(false);
        return next;
      });
      animation = requestAnimationFrame(advance);
    };
    animation = requestAnimationFrame(advance);
    return () => cancelAnimationFrame(animation);
  }, [playing, phase, run]);

  useEffect(() => () => cancelAnimationFrame(rafRef.current), []);

  const viewTime = phase === 'running' ? clock : (cursor ?? run?.timelineEnd ?? departure?.time ?? 0);

  const accept = (time: number, portId: PortId) => {
    const item = port(portId);
    const state = portState(portId, time);
    setDeparture({ time, position: state.position, portName: item.name, portColor: item.color });
    setSelection(INITIAL_SELECTION.slice());
    setRun(null);
    setCursor(null);
    setPlaying(false);
    setClock(time);
    setRunSeq(0);
    setPhase('plan');
    setAccepted(true);
  };

  const resetAll = () => {
    setAccepted(false);
    setDeparture(null);
    setSelection(INITIAL_SELECTION.slice());
    setPhase('plan');
    setRun(null);
    setClock(0);
    setCursor(null);
    setPlaying(false);
    setRunSeq(0);
  };

  const editSelection = (next: string[]) => {
    if (phase === 'running') return;
    setPlaying(false);
    setCursor(null);
    setPhase('plan');
    setSelection(next.slice(0, MAX_STATIONS));
  };

  const toggleSite = (id: string) => {
    if (selection.includes(id)) editSelection(selection.filter(value => value !== id));
    else if (selection.length < MAX_STATIONS) editSelection([...selection, id]);
  };

  const applySwap = () => {
    if (!analysis?.recommendedSwap) return;
    const { removeId, addId } = analysis.recommendedSwap;
    editSelection(selection.filter(id => id !== removeId).concat(addId));
  };

  const recommend = () => {
    if (!departure) return;
    editSelection(bestCombo(departure));
  };

  const launch = () => {
    if (!departure || selection.length === 0 || phase === 'running') return;
    setPlaying(false);
    setCursor(null);
    const id = runSeq + 1;
    const nextRun = simulateOccultRun({ id, startedAt: departure.time, departure, selection });
    setRunSeq(id);
    setRun(nextRun);
    setClock(nextRun.timelineStart);
    setPhase('running');
  };

  const seek = (time: number) => {
    setPlaying(false);
    setCursor(time);
  };

  const togglePlay = () => {
    if (phase !== 'review' || !run) return;
    if (cursor === null || cursor >= run.timelineEnd) setCursor(run.timelineStart);
    setPlaying(value => !value);
  };

  const backToPlan = () => {
    setPlaying(false);
    setCursor(null);
    setPhase('plan');
  };

  return {
    accepted, departure, selection, phase, run, clock, cursor, playing, viewTime, analysis,
    accept, resetAll, toggleSite, editSelection, applySwap, recommend, launch, seek, togglePlay, backToPlan,
  };
}

export type OccultMission = ReturnType<typeof useOccultMission>;
