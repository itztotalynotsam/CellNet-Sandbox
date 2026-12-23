import { useState } from 'react';
import { useApp } from '../store/appStore';
import { formatSimDate } from './TopBar';

const SEV_STYLE: Record<string, string> = {
  info: 'border-slate-600/60 bg-slate-800/80 text-slate-300',
  warning: 'border-amber-600/60 bg-amber-500/10 text-amber-300',
  alarm: 'border-red-600/60 bg-red-500/10 text-red-300',
};

export default function BottomPanel() {
  const world = useApp((s) => s.world);
  // revision bumps on every simulation tick / action; needed to refresh the live event feed.
  const revision = useApp((s) => s.revision);
  // On phones the feed starts collapsed to leave room for the map.
  const [open, setOpen] = useState(() => typeof window === 'undefined' || window.innerWidth >= 768);
  const [filter, setFilter] = useState<'all' | 'warning' | 'alarm' | 'info'>('all');
  const [cat, setCat] = useState('all');
  if (!world) return null;
  void revision;
  const cats = Array.from(new Set(world.events.map((e) => e.category)));
  const events = world.events.filter((e) => (filter === 'all' || e.severity === filter) && (cat === 'all' || e.category === cat));
  const alarms = world.events.filter((e) => e.severity === 'alarm').length;
  const warnings = world.events.filter((e) => e.severity === 'warning').length;

  return (
    <section className="shrink-0 border-t border-slate-800 bg-[#080f1c] pb-[env(safe-area-inset-bottom)]">
      <header className="flex h-8 items-center gap-2 px-3">
        <button className="shrink-0 text-[11px] text-slate-400 hover:text-slate-200" onClick={() => setOpen((v) => !v)} title="Toggle event panel">
          {open ? '▾' : '▸'} Network events
        </button>
        <span className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[10px] text-slate-400">{world.events.length}</span>
        {warnings > 0 && <span className="hidden rounded border border-amber-700/60 bg-amber-500/10 px-1.5 py-0.5 text-[10px] text-amber-300 sm:inline">{warnings} warnings</span>}
        {alarms > 0 && <span className="hidden rounded border border-red-700/60 bg-red-500/10 px-1.5 py-0.5 text-[10px] text-red-300 sm:inline">{alarms} alarms</span>}
        <div className="ml-auto hidden items-center gap-1.5 sm:flex">
          <select className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[10px] text-slate-300" value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)}>
            <option value="all">All severities</option>
            <option value="alarm">Alarms</option>
            <option value="warning">Warnings</option>
            <option value="info">Info</option>
          </select>
          <select className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[10px] text-slate-300" value={cat} onChange={(e) => setCat(e.target.value)}>
            <option value="all">All categories</option>
            {cats.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>
      </header>
      {open && (
        <div className="cn-scroll h-[118px] border-t border-slate-800/70 px-2 py-1">
          {events.length === 0 && <div className="px-2 py-3 text-[11px] text-slate-500">No events match the filter.</div>}
          {events.slice(0, 80).map((e) => {
            const op = e.operatorId ? world.operators.find((o) => o.id === e.operatorId) : null;
            return (
              <div key={e.id} className="flex items-start gap-2 border-b border-slate-900/80 px-1 py-1 text-[11px] last:border-b-0">
                <span className="cn-num hidden w-[128px] shrink-0 text-[10px] text-slate-500 md:inline">{formatSimDate(e.time).replace(' UTC', '')}</span>
                <span className={`shrink-0 rounded border px-1 py-0.5 text-[9px] uppercase leading-none ${SEV_STYLE[e.severity]}`}>{e.severity}</span>
                <span className="hidden w-[86px] shrink-0 truncate text-[10px] text-slate-500 md:inline">{e.category}</span>
                <span className="min-w-0 flex-1 text-slate-300">{e.message}</span>
                {op && (
                  <span className="hidden shrink-0 items-center gap-1 text-[10px] text-slate-500 md:flex">
                    <span className="inline-block h-1.5 w-1.5 rounded-full" style={{ background: op.color }} />
                    {op.shortName}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
