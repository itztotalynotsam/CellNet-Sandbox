import { useApp, type PanelId } from '../store/appStore';
import { buildAdvisorTips } from '../sim/advisor';

/** Right-side helper that suggests what to do next. Can be turned off in Settings. */
export default function AdvisorDock() {
  const world = useApp((s) => s.world);
  const revision = useApp((s) => s.revision);
  const updateSettings = useApp((s) => s.updateSettings);
  const setPanel = useApp((s) => s.setPanel);
  void revision;
  if (!world || !world.settings.advisorEnabled) return null;
  const tips = buildAdvisorTips(world).slice(0, 3);
  return (
    <div className="shrink-0 border-b border-slate-800/80 bg-gradient-to-b from-cyan-950/20 to-transparent p-2.5">
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-cyan-300">
          <span>✦</span> Advisor
        </span>
        <button
          className="rounded px-1.5 py-0.5 text-[10px] text-slate-500 transition hover:bg-slate-800 hover:text-slate-200"
          onClick={() => updateSettings({ advisorEnabled: false })}
          title="Hide the advisor. Turn it back on in Settings."
        >
          Hide
        </button>
      </div>
      <div className="space-y-1.5">
        {tips.map((tip) => (
          <div
            key={tip.id}
            className={`rounded-lg border px-2 py-1.5 ${
              tip.urgency === 'urgent'
                ? 'border-amber-700/60 bg-amber-950/25'
                : tip.urgency === 'done'
                  ? 'border-emerald-800/60 bg-emerald-950/20'
                  : 'border-slate-800 bg-slate-950/50'
            }`}
          >
            <div className="text-[11px] leading-snug text-slate-200">{tip.text}</div>
            {tip.actionPanel && (
              <button
                className="mt-1 text-[10px] font-medium text-cyan-300 hover:text-cyan-100"
                onClick={() => setPanel(tip.actionPanel as PanelId)}
              >
                {tip.actionLabel ?? 'Open'} →
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
