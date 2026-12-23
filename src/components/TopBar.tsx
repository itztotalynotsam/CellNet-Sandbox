import { useApp } from '../store/appStore';
import { getCountry } from '../data/countries';
import { fmtMoney, fmtNumber } from '../sim/geo';

export const SPEEDS = [0, 1, 4, 12, 60, 240];

export function formatSimDate(ms: number): string {
  const d = new Date(ms);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getUTCDate())} ${months[d.getUTCMonth()]} ${d.getUTCFullYear()}, ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())} UTC`;
}

export function speedLabel(speed: number): string {
  if (speed <= 0) return 'Paused';
  return `${speed}× · ${speed} sim h / real s`;
}

export default function TopBar({ onOpenInspector }: { onOpenInspector?: () => void }) {
  const world = useApp((s) => s.world);
  const revision = useApp((s) => s.revision);
  const dirty = useApp((s) => s.dirty);
  const savedAt = useApp((s) => s.savedAt);
  const setSpeed = useApp((s) => s.setSpeed);
  const saveNow = useApp((s) => s.saveNow);
  const openModal = useApp((s) => s.openModal);
  const setPanel = useApp((s) => s.setPanel);
  if (!world) return null;
  void revision;
  const country = getCountry(world.countryCode);
  const player = world.operators.find((o) => o.id === world.companyId);
  const creative = world.settings.creativeMode;
  const speedIdx = SPEEDS.indexOf(world.speed) >= 0 ? SPEEDS.indexOf(world.speed) : 1;
  const paused = world.speed <= 0;
  const prevSpeedIdx = Math.max(1, speedIdx - 1);
  const nextSpeedIdx = Math.min(SPEEDS.length - 1, (paused ? 1 : speedIdx) + 1);
  const isPlayer = player && player.isPlayer;

  return (
    <header className="flex h-[calc(56px+env(safe-area-inset-top))] shrink-0 items-center gap-2 border-b border-slate-800/70 bg-[#060b17]/85 px-3 pt-[env(safe-area-inset-top)] backdrop-blur-xl">
      <div className="flex min-w-0 items-center gap-2.5">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="truncate text-[13px] font-bold tracking-tight text-slate-50">{world.name}</span>
            <span className="hidden rounded-full border border-slate-700/70 bg-slate-900/60 px-2 py-0.5 text-[10px] text-slate-400 md:inline">
              {country.flag} {country.name}
            </span>
          </div>
          <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
            <span className="inline-block h-1.5 w-1.5 rounded-full" style={{ background: player?.color ?? '#22d3ee' }} />
            <span className="truncate">{player?.name}</span>
            <span className="text-slate-600">·</span>
            <span className="uppercase tracking-wide text-slate-500">
              {player?.type === 'mno' ? 'MNO' : player?.type === 'infra' ? 'Infra' : 'MVNO'}
            </span>
            {creative && isPlayer && <span className="rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-emerald-300">creative</span>}
            {world.mode && world.mode !== 'sandbox' && (
              <span className="rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-amber-300">
                {world.mode === 'turnaround' ? '⚠ Turnaround' : '★ Career'}
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="ml-auto flex items-center gap-1.5">
        {/* simulation clock */}
        <div className="hidden items-center gap-1 rounded-xl border border-slate-800/70 bg-slate-950/50 px-2 py-1 md:flex">
          <button
            className="rounded-lg px-1.5 py-1 text-xs text-slate-300 transition hover:bg-slate-800"
            title={paused ? 'Resume simulation' : 'Pause simulation'}
            onClick={() => setSpeed(paused ? SPEEDS[1] : 0)}
          >
            {paused ? '▶' : '⏸'}
          </button>
          <button
            className="rounded-lg px-1.5 py-1 text-xs text-slate-300 transition hover:bg-slate-800 disabled:opacity-30"
            title="Slower simulation"
            disabled={!paused && speedIdx <= 1}
            onClick={() => setSpeed(SPEEDS[prevSpeedIdx])}
          >
            «
          </button>
          <button
            className="rounded-lg px-1.5 py-1 text-xs text-slate-300 transition hover:bg-slate-800 disabled:opacity-30"
            title="Faster simulation"
            disabled={speedIdx >= SPEEDS.length - 1}
            onClick={() => setSpeed(SPEEDS[nextSpeedIdx])}
          >
            »
          </button>
          <div className="px-1.5">
            <div className="cn-num text-[11px] font-semibold text-slate-100">{formatSimDate(world.date)}</div>
            <div className="text-[10px] text-slate-500">{speedLabel(world.speed)} · month {world.monthIndex}</div>
          </div>
        </div>

        {/* balance */}
        <div className="hidden rounded-xl border border-emerald-800/40 bg-gradient-to-br from-emerald-950/40 to-slate-950/50 px-3 py-1 text-right sm:block">
          <div className="text-[9px] font-semibold uppercase tracking-[0.14em] text-emerald-500/80">Balance</div>
          <div className="cn-num text-[12px] font-semibold text-emerald-200">
            {creative && isPlayer ? '∞ (creative)' : fmtMoney(player?.cash ?? 0)}
          </div>
        </div>

        <div className="hidden rounded-xl border border-slate-800/70 bg-slate-950/50 px-3 py-1 text-right xl:block">
          <div className="text-[9px] font-semibold uppercase tracking-[0.14em] text-slate-500">Subscribers</div>
          <div className="cn-num text-[12px] font-semibold text-slate-100">{fmtNumber(player?.subscribers ?? 0)}</div>
        </div>

        {/* compact mobile simulation clock: pause/play + speed cycle */}
        <div className="flex items-center gap-1 md:hidden">
          <button
            className="rounded-lg border border-slate-700/70 bg-slate-800/50 px-2 py-1.5 text-[11px] text-slate-200"
            title={paused ? 'Resume simulation' : 'Pause simulation'}
            onClick={() => setSpeed(paused ? SPEEDS[1] : 0)}
          >
            {paused ? '▶' : '⏸'}
          </button>
          <button
            className="cn-num rounded-lg border border-slate-700/70 bg-slate-800/50 px-2 py-1.5 text-[10px] font-semibold text-slate-300"
            title={`Simulation speed — ${speedLabel(world.speed)}. Tap to change.`}
            onClick={() => setSpeed(paused || speedIdx >= SPEEDS.length - 1 ? SPEEDS[1] : SPEEDS[speedIdx + 1])}
          >
            {paused ? '1×' : `${world.speed}×`}
          </button>
        </div>

        <button
          className="rounded-lg border border-slate-700/70 bg-slate-800/50 px-2.5 py-1.5 text-[11px] font-medium text-slate-300 transition hover:bg-slate-800 lg:hidden"
          onClick={onOpenInspector}
          title="Open inspector (location, site, cell, building)"
        >
          🔍
        </button>

        <button
          className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition ${
            dirty ? 'border-amber-500/60 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20' : 'border-slate-700/70 bg-slate-800/50 text-slate-300 hover:bg-slate-800'
          }`}
          onClick={() => void saveNow()}
          title={savedAt ? `Last saved ${new Date(savedAt).toLocaleTimeString()}` : 'Save world to local storage'}
        >
          {dirty ? 'Save ●' : 'Saved'}
        </button>
        <button
          className="rounded-lg border border-slate-700/70 bg-slate-800/50 px-2.5 py-1.5 text-[11px] font-medium text-slate-300 transition hover:bg-slate-800"
          onClick={() => openModal('world')}
          title="New world, load, import or export"
        >
          Worlds
        </button>
        <button
          className="rounded-lg border border-slate-700/70 bg-slate-800/50 px-2.5 py-1.5 text-[11px] font-medium text-slate-300 transition hover:bg-slate-800"
          onClick={() => openModal('settings')}
          title="Settings: graphics quality, advisor helper, sandbox modes"
        >
          ⚙ <span className="hidden sm:inline">Settings</span>
        </button>
        <button
          className="hidden rounded-lg border border-slate-700/70 bg-slate-800/50 px-2.5 py-1.5 text-[11px] font-medium text-slate-300 transition hover:bg-slate-800 sm:block"
          onClick={() => openModal('help')}
          title="Help, controls and data sources"
        >
          ?
        </button>
        {(world.mode === 'turnaround' || world.mode === 'career') && (
          <button
            className="rounded-lg border border-cyan-500/50 bg-cyan-500/15 px-2.5 py-1.5 text-[11px] font-medium text-cyan-200 transition hover:bg-cyan-500/25"
            onClick={() => setPanel('career')}
            title={world.mode === 'turnaround' ? 'Open Turnaround panel' : 'Open Career panel'}
          >
            {world.mode === 'turnaround' ? '⚠ Turnaround' : '★ Career'}
          </button>
        )}
      </div>
    </header>
  );
}
