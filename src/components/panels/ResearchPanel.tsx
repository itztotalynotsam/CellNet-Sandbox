import { useApp } from '../../store/appStore';
import {
  RESEARCH_FIELDS, RESEARCH_PROJECTS, formatResearchEffects, getResearch, researchEffectsFor,
  researchProject, researchProjectStatus, type ResearchProjectStatus,
} from '../../sim/research';
import type { ResearchEffects } from '../../sim/types';
import { fmtMoney } from '../../sim/geo';
import { Panel, Card, KV, Btn, Note, Badge, Empty } from '../ui';

const STATUS_LABEL: Record<ResearchProjectStatus, string> = {
  completed: 'Researched',
  active: 'In progress',
  available: 'Available',
  locked: 'Locked',
  busy: 'Lab busy',
};

const STATUS_TONE: Record<ResearchProjectStatus, 'good' | 'warn' | 'accent' | 'muted' | 'default'> = {
  completed: 'good',
  active: 'warn',
  available: 'accent',
  locked: 'muted',
  busy: 'default',
};

function effectText(e: ResearchEffects): string[] {
  return formatResearchEffects(e);
}

export default function ResearchPanel() {
  const world = useApp((s) => s.world);
  const revision = useApp((s) => s.revision);
  const startResearchAction = useApp((s) => s.startResearchAction);
  const setPanel = useApp((s) => s.setPanel);
  if (!world) return null;
  const player = world.operators.find((o) => o.id === world.companyId);
  if (!player) return null;

  const rs = getResearch(world, player.id);
  const eff = researchEffectsFor(world, player.id);
  const effLines = formatResearchEffects(eff);
  const activeDef = researchProject(rs.activeId);
  const activeMonths = activeDef ? Math.min(rs.activeMonths, activeDef.months) : 0;
  const completedCount = rs.completed.length;
  const completedAtPct = RESEARCH_PROJECTS.length ? (completedCount / RESEARCH_PROJECTS.length) * 100 : 0;
  const totalCost = RESEARCH_PROJECTS.reduce((s, p) => s + p.cost, 0);
  const totalMonths = RESEARCH_PROJECTS.reduce((s, p) => s + p.months, 0);

  return (
    <Panel
      title="Research"
      subtitle="Technology research tree. Start one project at a time. A project costs money once, takes simulated months to finish, and gives a lasting bonus when complete."
    >
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-md border border-slate-800 bg-slate-950/50 px-2.5 py-2">
          <div className="text-[10px] font-medium uppercase tracking-wider text-slate-500">Researched</div>
          <div className="cn-num mt-0.5 text-sm font-semibold text-slate-100">{completedCount} / {RESEARCH_PROJECTS.length}</div>
          <div className="mt-1 h-1 w-full overflow-hidden rounded bg-slate-800">
            <div className="h-full bg-emerald-500" style={{ width: `${completedAtPct}%` }} />
          </div>
          <div className="mt-0.5 text-[10px] text-slate-500">spent {fmtMoney(rs.totalSpent)} of {fmtMoney(totalCost)}</div>
        </div>
        <div className="rounded-md border border-slate-800 bg-slate-950/50 px-2.5 py-2">
          <div className="text-[10px] font-medium uppercase tracking-wider text-slate-500">Lab status</div>
          {activeDef ? (
            <>
              <div className="mt-0.5 truncate text-xs font-semibold text-amber-200" title={activeDef.name}>{activeDef.name}</div>
              <div className="mt-1 h-1 w-full overflow-hidden rounded bg-slate-800">
                <div className="h-full bg-amber-400" style={{ width: `${activeDef.months ? (activeMonths / activeDef.months) * 100 : 0}%` }} />
              </div>
              <div className="cn-num mt-0.5 text-[10px] text-slate-400">{activeMonths} / {activeDef.months} month(s) done · {activeDef.months - activeMonths} left</div>
            </>
          ) : (
            <>
              <div className="mt-0.5 text-xs font-semibold text-slate-300">Idle</div>
              <div className="mt-0.5 text-[10px] leading-snug text-slate-500">Pick a project below. Research runs while the simulation runs.</div>
            </>
          )}
        </div>
      </div>

      <Card title="Current research bonuses" right={<Badge tone={effLines.length ? 'good' : 'muted'}>{effLines.length} active</Badge>}>
        {effLines.length === 0 ? (
          <Empty>No bonuses yet. Finish projects to activate their effects.</Empty>
        ) : (
          <div className="grid grid-cols-1 gap-1">
            <KV k="Downlink throughput" v={`+${eff.capacityPct}%`} tone={eff.capacityPct ? 'good' : 'default'} />
            <KV k="Receiver sensitivity (range)" v={`+${eff.sensitivityDb} dB`} tone={eff.sensitivityDb ? 'good' : 'default'} />
            <KV k="Network latency" v={`-${eff.latencyPct}%`} tone={eff.latencyPct ? 'good' : 'default'} />
            <KV k="Power operating cost" v={`-${eff.powerOpexPct}%`} tone={eff.powerOpexPct ? 'good' : 'default'} />
            <KV k="Staff operating cost" v={`-${eff.staffOpexPct}%`} tone={eff.staffOpexPct ? 'good' : 'default'} />
            <KV k="Variable operations cost" v={`-${eff.variableOpexPct}%`} tone={eff.variableOpexPct ? 'good' : 'default'} />
          </div>
        )}
        <p className="mt-1.5 text-[10px] leading-snug text-slate-500">
          Effects apply to your whole network and take effect at the monthly close when a project finishes. AI competitors research their own projects too.
        </p>
      </Card>

      {RESEARCH_FIELDS.map((field) => {
        const projects = RESEARCH_PROJECTS.filter((p) => p.field === field.id).sort((a, b) => a.tier - b.tier);
        const done = projects.filter((p) => rs.completed.includes(p.id)).length;
        return (
          <Card key={field.id} title={`${field.label} (${done}/${projects.length})`} right={<span className="text-[10px] text-slate-500">{field.description}</span>}>
            <div className="space-y-2">
              {projects.map((p) => {
                const status = researchProjectStatus(world, player.id, p);
                const busy = status === 'busy';
                const lockedBy = p.requires.filter((r) => !rs.completed.includes(r));
                const startDisabled = status !== 'available';
                const showBtn = status !== 'completed' && status !== 'active';
                return (
                  <div key={p.id} className={`rounded-md border p-2 ${status === 'completed' ? 'border-emerald-800/60 bg-emerald-950/20' : status === 'active' ? 'border-amber-700/60 bg-amber-950/20' : status === 'locked' ? 'border-slate-800 bg-slate-950/30' : 'border-slate-800 bg-slate-950/40'}`}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge tone="accent">T{p.tier}</Badge>
                          <span className={`text-[11px] font-medium ${status === 'locked' ? 'text-slate-400' : 'text-slate-100'}`}>{p.name}</span>
                          <Badge tone={STATUS_TONE[status]}>{STATUS_LABEL[status]}</Badge>
                        </div>
                        <div className="mt-1 text-[10px] leading-snug text-slate-400">{p.description}</div>
                        <div className="mt-1 flex flex-wrap gap-1">
                          {effectText(p.effects).map((t) => (
                            <span key={t} className="rounded border border-emerald-900/60 bg-emerald-950/30 px-1.5 py-0.5 text-[9px] text-emerald-300">{t}</span>
                          ))}
                        </div>
                        <div className="mt-1 text-[10px] text-slate-500">
                          Cost <span className="cn-num text-slate-300">{fmtMoney(p.cost)}</span> · Time <span className="cn-num text-slate-300">{p.months} month(s)</span>
                          {p.requires.length > 0 && (
                            <> · Requires <span className={lockedBy.length ? 'text-amber-300' : 'text-slate-400'}>{p.requires.map((r) => researchProject(r)?.name ?? r).join(', ')}</span></>
                          )}
                        </div>
                        {status === 'active' && (
                          <div className="mt-1.5">
                            <div className="h-1 w-full overflow-hidden rounded bg-slate-800">
                              <div className="h-full bg-amber-400" style={{ width: `${p.months ? (Math.min(rs.activeMonths, p.months) / p.months) * 100 : 0}%` }} />
                            </div>
                            <div className="cn-num mt-0.5 text-[10px] text-amber-200">{Math.min(rs.activeMonths, p.months)} / {p.months} month(s) done</div>
                          </div>
                        )}
                      </div>
                      {showBtn && (
                        <Btn
                          tone={startDisabled ? 'ghost' : 'primary'}
                          disabled={startDisabled}
                          onClick={() => startResearchAction(p.id)}
                          title={
                            lockedBy.length ? `Locked: research ${lockedBy.map((r) => researchProject(r)?.name ?? r).join(', ')} first`
                              : busy ? 'The research lab is busy with another project'
                                : `Start ${p.name} for ${fmtMoney(p.cost)} — takes ${p.months} simulated month(s)`
                          }
                        >
                          {lockedBy.length ? 'Locked' : busy ? 'Lab busy' : `Start ${fmtMoney(p.cost)}`}
                        </Btn>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>
        );
      })}

      <Note tone="info">
        Research time is simulation time: at 24x speed, one month is about 30 seconds. Total tree: {fmtMoney(totalCost)} and {totalMonths} months. You can copy your researched projects from the Stats panel.
      </Note>
      <div className="grid grid-cols-2 gap-1.5">
        <Btn onClick={() => setPanel('technologies')}>⌁ Network tech</Btn>
        <Btn onClick={() => setPanel('stats')}>⧉ Stats &amp; copy report</Btn>
      </div>
      <div className="hidden">{revision}</div>
    </Panel>
  );
}
