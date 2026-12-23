import { useApp } from '../../store/appStore';
import { buildProgression, claimProgression, type ProgressionView, type StageView, type ObjectiveView } from '../../sim/progression';
import { fmtMoney, fmtNumber } from '../../sim/geo';
import { Panel, Card, KV, Btn, Badge, Note, Stat } from '../ui';
import { useMemo } from 'react';

function ProgressBar({ progress, tone = 'default', height = 6 }: { progress: number; tone?: 'default' | 'good' | 'warn' | 'bad' | 'accent'; height?: number }) {
  const colors = {
    default: 'bg-cyan-500',
    good: 'bg-emerald-500',
    warn: 'bg-amber-500',
    bad: 'bg-red-500',
    accent: 'bg-cyan-500',
  };
  return (
    <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden" style={{ height }}>
      <div
        className={colors[tone]}
        style={{ width: `${Math.min(100, Math.max(0, progress * 100))}%`, height: '100%', transition: 'width 0.3s ease' }}
      />
    </div>
  );
}

function ObjectiveRow({ obj }: { obj: ObjectiveView }) {
  const tone = obj.done ? 'good' : obj.progress >= 0.75 ? 'warn' : 'default';
  return (
    <div key={obj.id} className="rounded border p-2.5 border-slate-800 bg-slate-900/40">
      <div className="flex items-center justify-between gap-2 mb-1">
        <span className="font-medium text-slate-100 flex-1 min-w-0 truncate">{obj.label}</span>
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-[11px] font-mono text-slate-300 w-24 text-right">{obj.currentText}</span>
          <span className="text-[11px] text-slate-500">/</span>
          <span className="text-[11px] text-slate-400 w-24">{obj.goalText}</span>
          {obj.done && <Badge tone="good" >Done</Badge>}
          {!obj.done && <Badge tone="warn" >{Math.round(obj.progress * 100)}%</Badge>}
        </div>
      </div>
      <ProgressBar progress={obj.progress} tone={tone} height={4} />
      {obj.hint && <p className="mt-1 text-[10px] text-slate-500">{obj.hint}</p>}
    </div>
  );
}

export default function CareerPanel() {
  const world = useApp((s) => s.world);
  const revision = useApp((s) => s.revision);
  const claimProgressionAction = useApp((s) => s.claimProgressionAction);
  const repayDebtAction = useApp((s) => s.repayDebtAction);
  const toast = useApp((s) => s.toast);
  void revision;
  if (!world) return null;

  const progression = useMemo(() => buildProgression(world), [world, revision]);

  if (progression.mode === 'sandbox') {
    return (
      <Panel title="Career & Turnaround" subtitle="Sandbox mode — no campaign objectives. Create a new world with Career or Failing MNO turnaround mode to enable structured progression.">
        <Card title="Available modes">
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded border border-slate-700 bg-slate-900/40 p-3 hover:border-cyan-500/50 transition-colors">
              <h4 className="font-semibold text-slate-100 mb-1 flex items-center gap-1">⚠ Failing MNO turnaround</h4>
              <p className="text-[11px] text-slate-400">Inherit a distressed operator with legacy 2G/3G/4G network, debt, falling subscribers and low satisfaction. Stabilise the business and hit restructuring targets to earn a cash bonus.</p>
            </div>
            <div className="rounded border border-slate-700 bg-slate-900/40 p-3 hover:border-cyan-500/50 transition-colors">
              <h4 className="font-semibold text-slate-100 mb-1 flex items-center gap-1">★ Career campaign</h4>
              <p className="text-[11px] text-slate-400">Progress through 5 stages from launch to national champion (MNO), leading MVNO, or national neutral host (Infra). Each stage has measurable objectives derived from live simulation data.</p>
            </div>
          </div>
        </Card>
      </Panel>
    );
  }

  const active = progression.activeStage;

  return (
    <Panel title={progression.title} subtitle={progression.subtitle}>
      {/* Mode header with key metrics */}
      <Card title="Status">
        <div className="grid grid-cols-3 gap-2 text-center">
          <Stat label="Stage" value={`${progression.currentStage + 1} / ${progression.totalStages}`} sub={progression.allComplete ? 'Complete' : progression.activeStage?.title ?? '—'} />
          <Stat label="Debt" value={fmtMoney(progression.debt)} sub={`Interest: ${progression.interestRatePct.toFixed(1)}% / yr`} />
          <Stat label="Cash" value={fmtMoney(progression.cash)} sub={progression.mode === 'turnaround' ? 'Repay debt to reduce interest' : 'Earned from operations'} />
        </div>

        {/* Overall progress bar for career */}
        {progression.mode === 'career' && !progression.allComplete && (
          <div className="mt-3">
            <div className="flex items-center justify-between text-[11px] mb-1">
              <span className="text-slate-400">Overall progress</span>
              <span className="font-medium text-cyan-300">{Math.round((progression.currentStage / progression.totalStages) * 100)}%</span>
            </div>
            <ProgressBar progress={progression.currentStage / progression.totalStages} tone="accent" height={8} />
          </div>
        )}

        {progression.mode === 'turnaround' && (
          <div className="mt-2 flex items-center gap-2 flex-wrap">
            <Badge tone={progression.allComplete ? 'good' : 'warn'}>
              {progression.allComplete ? 'Turnaround complete' : 'Turnaround in progress'}
            </Badge>
            {progression.canClaim && !progression.allComplete && (
              <Btn tone="good" onClick={() => handleClaim(progression.reward)} className="flex-1 sm:flex-none">
                Claim restructuring bonus: +{fmtMoney(progression.reward)}
              </Btn>
            )}
          </div>
        )}

        {progression.mode === 'career' && !progression.allComplete && (
          <div className="mt-2 flex items-center gap-2 flex-wrap">
            <Badge tone={progression.canClaim ? 'good' : 'accent'}>
              Stage {progression.currentStage + 1}: {progression.activeStage?.title}
            </Badge>
            {progression.canClaim && (
              <Btn tone="good" onClick={() => handleClaim(progression.reward)} className="flex-1 sm:flex-none">
                Claim promotion: +{fmtMoney(progression.reward)}
              </Btn>
            )}
          </div>
        )}
      </Card>

      {/* Career progression tracker */}
      {progression.mode === 'career' && (
        <Card title="Career progression">
          <div className="space-y-2">
            {progression.stages.map((stage) => (
              <div
                key={stage.index}
                className={`rounded border p-3 transition-all ${stage.active ? 'border-cyan-500/50 bg-cyan-500/5 shadow-lg shadow-cyan-500/10' : stage.claimed ? 'border-emerald-500/30 bg-emerald-500/5' : stage.locked ? 'border-slate-700 bg-slate-900/30 opacity-70' : 'border-slate-800 bg-slate-900/40'}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-medium text-slate-100">{stage.title}</span>
                      {stage.claimed && <Badge tone="good">Claimed</Badge>}
                      {stage.active && !stage.allDone && <Badge tone="accent">In progress</Badge>}
                      {stage.active && stage.allDone && !stage.claimed && <Badge tone="good">Ready to claim</Badge>}
                      {stage.locked && <Badge tone="muted">Locked</Badge>}
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-400">{stage.description}</p>
                    
                    {/* Stage progress bar */}
                    <div className="mt-2">
                      <div className="flex items-center justify-between text-[10px] mb-1">
                        <span className="text-slate-500">Objectives</span>
                        <span className="font-medium text-cyan-300">{stage.objectives.filter(o => o.done).length} / {stage.objectives.length}</span>
                      </div>
                      <ProgressBar progress={stage.objectives.filter(o => o.done).length / stage.objectives.length} tone={stage.allDone ? 'good' : 'accent'} height={6} />
                    </div>

                    {/* Objectives as compact badges */}
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {stage.objectives.map((obj) => (
                        <Badge key={obj.id} tone={obj.done ? 'good' : obj.current >= obj.target * 0.5 ? 'warn' : 'muted'} >
                          {obj.label}: {obj.currentText} / {obj.goalText} {obj.done ? '✓' : `(${Math.round(obj.progress * 100)}%)`}
                        </Badge>
                      ))}
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="text-sm font-semibold text-emerald-300">+{fmtMoney(stage.reward)}</div>
                    {stage.claimedAt && <div className="text-[10px] text-slate-500">Completed {new Date(stage.claimedAt).toLocaleDateString()}</div>}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Turnaround objectives */}
      {progression.mode === 'turnaround' && active && (
        <Card title="Restructuring objectives">
          <div className="space-y-2">
            {active.objectives.map((obj) => (
              <ObjectiveRow obj={obj} />
            ))}
          </div>
        </Card>
      )}

      {/* Debt repayment (turnaround) */}
      {progression.mode === 'turnaround' && progression.debt > 0 && (
        <Card title="Debt repayment">
          <div className="mb-3 p-3 rounded bg-slate-900/30 border border-slate-800">
            <div className="grid grid-cols-2 gap-2 text-sm">
              <div>
                <div className="text-slate-500">Current debt</div>
                <div className="font-semibold text-amber-300 text-lg">{fmtMoney(progression.debt)}</div>
              </div>
              <div>
                <div className="text-slate-500">Annual interest</div>
                <div className="font-semibold text-red-300 text-lg">{progression.interestRatePct.toFixed(1)}%</div>
              </div>
              <div>
                <div className="text-slate-500">Monthly interest</div>
                <div className="font-semibold text-red-300">{fmtMoney(Math.round(progression.debt * (progression.interestRatePct / 100) / 12))}</div>
              </div>
              <div>
                <div className="text-slate-500">Debt reduction target</div>
                <div className="font-semibold text-cyan-300">10%</div>
              </div>
            </div>
          </div>
          <p className="mb-3 text-[11px] text-slate-400">Reduce legacy debt to lower monthly interest and meet the turnaround debt-reduction target.</p>
          <div className="flex flex-wrap gap-2">
            <Btn tone="primary" onClick={() => handleRepay(Math.min(progression.debt, 1_000_000))} disabled={progression.cash < 1_000_000}>Repay €1M</Btn>
            <Btn tone="primary" onClick={() => handleRepay(Math.min(progression.debt, 5_000_000))} disabled={progression.cash < 5_000_000}>Repay €5M</Btn>
            <Btn onClick={() => handleRepay(progression.debt)} disabled={progression.cash < progression.debt || progression.debt === 0}>Repay all ({fmtMoney(progression.debt)})</Btn>
          </div>
        </Card>
      )}

      {/* Career completion history */}
      {progression.mode === 'career' && world.career?.completed.length && (
        <Card title="Career milestones">
          <div className="space-y-1.5">
            {world.career.completed.map((c) => (
              <div key={c.stage} className="flex items-center justify-between text-[12px] p-2 rounded bg-slate-900/30 border border-slate-800">
                <span className="text-slate-300">Stage {c.stage + 1} completed</span>
                <span className="text-emerald-300 font-medium">+{fmtMoney(c.reward)}</span>
              </div>
            ))}
            <div className="pt-2 border-t border-slate-800 flex justify-between text-sm">
              <span className="text-slate-400">Total career rewards</span>
              <span className="text-emerald-300 font-semibold text-lg">+{fmtMoney(world.career.totalReward)}</span>
            </div>
          </div>
        </Card>
      )}

      <Note tone="info">
        Objectives are evaluated live from real simulation state (sites, cells, subscribers, coverage, satisfaction, monthly P&amp;L, debt, agreements).
        Create a new world in the Worlds modal and select <strong>Failing MNO turnaround</strong> or <strong>Career mode</strong> to start a structured campaign.
      </Note>
    </Panel>
  );

  function handleClaim(reward: number) {
    const res = claimProgressionAction();
    if (res.ok) {
      toast(res.message, 'success');
    } else {
      toast(res.error ?? 'Could not claim', 'error');
    }
  }

  function handleRepay(amount: number) {
    const w = useApp.getState().world;
    if (!w) return;
    const player = w.operators.find((o) => o.id === w.companyId);
    if (!player) return;
    const actual = Math.min(amount, player.cash, player.debt ?? 0);
    if (actual <= 0) return;
    player.cash -= actual;
    player.debt = Math.max(0, (player.debt ?? 0) - actual);
    toast(`Repaid ${fmtMoney(actual)} of legacy debt`, 'success');
    useApp.getState().revision;
  }
}
