import { useMemo, useState } from 'react';
import { useApp } from '../../store/appStore';
import { getCountry } from '../../data/countries';
import { AGREEMENT_LABELS, type NewAgreementInput } from '../../sim/sharing';
import { coreSummary } from '../../sim/core';
import { fmtMoney, fmtNumber } from '../../sim/geo';
import { AI_STRATEGY_DESCRIPTIONS, AI_STRATEGY_LABELS } from '../../sim/operatorAI';
import { totalBandwidth } from '../../sim/auctions';
import { Panel, Card, Btn, Field, Select, NumInput, Note, Badge, Empty, KV, TextInput, Toggle } from '../ui';
import { formatSimDate } from '../TopBar';
import type { AgreementType, AIStrategy, CellTech, Operator } from '../../sim/types';

const TECH_OPTS: { id: CellTech; label: string }[] = [
  { id: 'gsm', label: '2G' }, { id: 'umts', label: '3G' }, { id: 'lte', label: '4G' }, { id: 'nr', label: '5G' },
];

export default function OperatorsPanel() {
  const world = useApp((s) => s.world);
  const revision = useApp((s) => s.revision);
  const propose = useApp((s) => s.proposeAgreementAction);
  const terminate = useApp((s) => s.terminateAgreementAction);
  const updateAI = useApp((s) => s.updateAIAction);
  const [aiSel, setAiSel] = useState('');

  const [type, setType] = useState<AgreementType>('passive');
  const [asHost, setAsHost] = useState(false);
  const [counterparty, setCounterparty] = useState('');
  const [techs, setTechs] = useState<CellTech[]>(['gsm', 'umts', 'lte', 'nr']);
  const [perGb, setPerGb] = useState(0.8);
  const [fixedMonthly, setFixedMonthly] = useState(800);
  const [perSub, setPerSub] = useState(5);
  const [allowance, setAllowance] = useState(30);
  const [months, setMonths] = useState(24);
  const [pickSites, setPickSites] = useState<string[]>([]);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const country = world ? getCountry(world.countryCode) : null;
  const marketSize = country ? country.population * 0.88 : 1;
  const player = world?.operators.find((o) => o.id === world.companyId);
  const others = useMemo(() => world?.operators.filter((o) => o.id !== world.companyId) ?? [], [world, revision]);
  const counterpartyObj = others.find((o) => o.id === counterparty);

  if (!world || !player || !country) return null;
  const agreements = world.agreements;
  const hostSites = counterparty ? world.sites.filter((s) => s.ownerId === counterparty) : [];

  const validCounterparty = (o: typeof others[number]): boolean => {
    if (type === 'passive') return asHost ? o.type === 'mno' : o.type === 'mno' || o.type === 'infra';
    if (type === 'mvno_wholesale') return asHost ? o.type === 'mvno' : o.type === 'mno';
    return o.type === 'mno';
  };
  const options = others.filter(validCounterparty);

  const submit = () => {
    let target = counterparty;
    if (!target || !options.some((o) => o.id === target)) {
      target = options[0]?.id ?? '';
    }
    if (!target) {
      setFeedback({ ok: false, text: 'No valid counterparty for this agreement type' });
      return;
    }
    const hostId = asHost ? world.companyId : target;
    const tenantId = asHost ? target : world.companyId;
    const input: NewAgreementInput = {
      type, hostId, tenantId,
      siteIds: type === 'passive' && asHost ? pickSites : [],
      technologies: techs,
      wholesalePerGb: perGb, fixedMonthly, perSubMonthly: perSub, dataAllowanceGb: allowance, durationMonths: months,
    };
    const res = propose(input);
    setFeedback({ ok: res.ok, text: res.ok ? res.message : res.error ?? res.message });
  };

  const siteOf = (id: string) => world.sites.find((s) => s.id === id);

  const aiOps = world.operators.filter((o) => !!o.ai && !o.isPlayer);
  const aiOp: Operator | undefined = aiOps.find((o) => o.id === aiSel) ?? aiOps[0];
  const infraOnly: Operator[] = world.operators.filter((o) => o.type === 'infra');
  const statusTone = (o: Operator) => (o.bankrupt || o.ai?.bankrupt ? 'bad' : o.ai?.status === 'insolvent' ? 'bad' : o.ai?.status === 'stressed' ? 'warn' : 'good');
  const statusLabel = (o: Operator) => (o.bankrupt || o.ai?.bankrupt ? 'bankrupt' : o.ai?.status ?? 'healthy');

  return (
    <Panel title="Operators & agreements" subtitle="Reference operators are configurable simulation entities inspired by real companies; they do not represent the real companies' participation.">
      <Card title="Your company">
        <KV k="Name" v={<span className="inline-flex items-center gap-1"><span className="inline-block h-2 w-2 rounded-full" style={{ background: player.color }} />{player.name}</span>} />
        <KV k="Business model" v={player.type === 'mno' ? 'Mobile Network Operator (MNO)' : player.type === 'infra' ? 'Infrastructure Provider' : `MVNO (${player.mvnoModel ?? 'light'} model)`} />
        <KV k="Core" v={coreSummary(player.core)} />
        <KV k="MCC / MNC" v={`${player.mcc} / ${player.mnc}`} />
        <KV k="Headquarters (core PoP)" v={`${player.hq.lat.toFixed(4)}, ${player.hq.lng.toFixed(4)}`} />
        {player.type === 'mvno' && (
          <KV k="Wholesale host" v={player.hostOperatorId ? world.operators.find((o) => o.id === player.hostOperatorId)?.name ?? '—' : 'none — sign an MVNO wholesale agreement below'} tone={player.hostOperatorId ? 'good' : 'warn'} />
        )}
      </Card>

      <Card title="Market">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[11px]">
            <thead className="text-[10px] uppercase tracking-wider text-slate-500">
              <tr><th className="py-1">Operator</th><th>Type</th><th className="text-right">Subs</th><th className="text-right">Share</th><th className="text-right">Sat.</th><th className="text-right">Cov.</th><th className="text-right">Sites</th></tr>
            </thead>
            <tbody>
              {[...world.operators].sort((a, b) => b.subscribers - a.subscribers).map((o) => (
                <tr key={o.id} className="border-t border-slate-800/70">
                  <td className="py-1">
                    <span className="inline-flex items-center gap-1 text-slate-200">
                      <span className="inline-block h-1.5 w-1.5 rounded-full" style={{ background: o.color }} />
                      {o.shortName}{o.isPlayer ? ' (you)' : ''}
                    </span>
                  </td>
                  <td className="text-[10px] uppercase text-slate-500">{o.type === 'mno' ? 'MNO' : o.type === 'infra' ? 'Infra' : 'MVNO'}</td>
                  <td className="text-right cn-num text-slate-300">{fmtNumber(o.subscribers)}</td>
                  <td className="text-right cn-num text-slate-400">{((o.subscribers / marketSize) * 100).toFixed(1)}%</td>
                  <td className="text-right cn-num text-slate-400">{o.satisfaction}%</td>
                  <td className="text-right cn-num text-slate-400">{(world.coveragePct[o.id] ?? 0).toFixed(0)}%</td>
                  <td className="text-right cn-num text-slate-400">{world.sites.filter((s) => s.ownerId === o.id).length}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-1 text-[10px] text-slate-500">Subscriber shares update monthly from coverage, speed, price and satisfaction. Reference incumbents' demand is spread over a nationwide network (scaled) — only sample sites are rendered.</div>
      </Card>

      <Card title="Operator finances & AI strategies" right={<Badge tone="accent">{aiOps.length} AI operators</Badge>}>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[11px]">
            <thead className="text-[10px] uppercase tracking-wider text-slate-500">
              <tr><th className="py-1">Operator</th><th>Strategy</th><th className="text-right">Cash</th><th className="text-right">Last profit</th><th className="text-right">Subs</th></tr>
            </thead>
            <tbody>
              {[...world.operators].sort((a, b) => Number(!!b.ai) - Number(!!a.ai) || b.cash - a.cash).map((o) => {
                const selectable = !!o.ai && !o.isPlayer;
                const active = selectable && aiOp?.id === o.id;
                return (
                  <tr
                    key={o.id}
                    className={`border-t border-slate-800/70 ${selectable ? 'cursor-pointer hover:bg-slate-800/40' : ''} ${active ? 'bg-cyan-500/10' : ''}`}
                    onClick={() => { if (selectable) setAiSel(o.id); }}
                    title={selectable ? 'Click to view and configure this AI operator' : o.isPlayer ? 'Your company — you make its decisions' : 'Infrastructure provider'}
                  >
                    <td className="py-1">
                      <span className="inline-flex items-center gap-1 text-slate-200">
                        <span className="inline-block h-1.5 w-1.5 rounded-full" style={{ background: o.color }} />
                        {o.shortName}{o.isPlayer ? ' (you)' : ''}
                      </span>
                      {o.ai && <Badge tone={statusTone(o)}>{statusLabel(o)}</Badge>}
                    </td>
                    <td className="py-1 text-[10px] text-slate-400">{o.ai ? AI_STRATEGY_LABELS[o.ai.strategy] : o.isPlayer ? 'Player' : '—'}</td>
                    <td className="py-1 text-right cn-num text-slate-300">{o.isPlayer && world.settings.creativeMode ? '∞' : fmtMoney(o.cash)}</td>
                    <td className={`py-1 text-right cn-num ${(o.lastReport?.profit ?? 0) >= 0 ? 'text-emerald-300/80' : 'text-red-300/80'}`}>{o.lastReport ? fmtMoney(o.lastReport.profit) : '—'}</td>
                    <td className="py-1 text-right cn-num text-slate-400">{o.type === 'infra' ? '—' : fmtNumber(o.subscribers)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="mt-1 text-[10px] leading-snug text-slate-500">
          AI operators run on the same construction, spectrum and tariff systems as you do, and always pay their own costs. Click an AI operator row to edit its parameters below.
          {infraOnly.length > 0 && ` Infrastructure providers (${infraOnly.map((o) => o.shortName).join(', ')}) lease sites and backhaul; they do not sell tariffs.`}
        </p>
      </Card>

      {aiOp && aiOp.ai && (
        <Card
          title={`AI strategy — ${aiOp.name}`}
          right={<Badge tone={statusTone(aiOp)}>{statusLabel(aiOp)}</Badge>}
        >
          <div className="grid grid-cols-2 gap-1.5">
            <Field label="Strategic personality" hint={AI_STRATEGY_DESCRIPTIONS[aiOp.ai.strategy]}>
              <Select
                value={aiOp.ai.strategy}
                onChange={(e) => updateAI(aiOp.id, { strategy: e.target.value as AIStrategy })}
              >
                {(Object.keys(AI_STRATEGY_LABELS) as AIStrategy[]).map((st) => (
                  <option key={st} value={st}>{AI_STRATEGY_LABELS[st]}</option>
                ))}
              </Select>
            </Field>
            <Field label="Decision interval (days)" hint="Days between AI decisions for this operator (1–30).">
              <NumInput
                value={aiOp.ai.decisionIntervalDays}
                min={1}
                max={30}
                step={1}
                onChange={(v) => updateAI(aiOp.id, { decisionIntervalDays: Math.round(v) })}
              />
            </Field>
          </div>
          <div className="mt-1 grid grid-cols-3 gap-2">
            <label className="block">
              <span className="flex justify-between text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                <span>Aggression</span><span className="cn-num text-slate-300">{aiOp.ai.aggression.toFixed(2)}</span>
              </span>
              <input
                type="range" min={0.1} max={1} step={0.05} value={aiOp.ai.aggression}
                className="mt-1 w-full accent-cyan-500"
                onChange={(e) => updateAI(aiOp.id, { aggression: Number(e.target.value) })}
                title="Risk appetite: higher values mean more expansion, bigger bids and faster growth"
              />
            </label>
            <label className="block">
              <span className="flex justify-between text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                <span>Capex budget</span><span className="cn-num text-slate-300">{Math.round(aiOp.ai.capexBudgetPct * 100)}%</span>
              </span>
              <input
                type="range" min={0.05} max={0.8} step={0.01} value={aiOp.ai.capexBudgetPct}
                className="mt-1 w-full accent-cyan-500"
                onChange={(e) => updateAI(aiOp.id, { capexBudgetPct: Number(e.target.value) })}
                title="Share of cash the AI may spend on one investment decision"
              />
            </label>
            <label className="block">
              <span className="flex justify-between text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                <span>Price sensitivity</span><span className="cn-num text-slate-300">{aiOp.ai.priceSensitivity.toFixed(2)}</span>
              </span>
              <input
                type="range" min={0} max={1} step={0.05} value={aiOp.ai.priceSensitivity}
                className="mt-1 w-full accent-cyan-500"
                onChange={(e) => updateAI(aiOp.id, { priceSensitivity: Number(e.target.value) })}
                title="How strongly the AI pushes tariffs toward the low-price end"
              />
            </label>
          </div>
          <div className="mt-1">
            <Toggle
              checked={aiOp.ai.enabled}
              onChange={(v) => updateAI(aiOp.id, { enabled: v })}
              label="AI decision-making enabled"
              hint="When off, this operator stops expanding and changing tariffs, but keeps serving its network and earning revenue."
            />
          </div>
          <div className="mt-1 grid grid-cols-2 gap-x-3">
            <KV k="Cash" v={fmtMoney(aiOp.cash)} tone={aiOp.cash < 0 ? 'bad' : 'default'} />
            <KV k="Debt / credit line" v={`${fmtMoney(aiOp.ai.debt)} / ${fmtMoney(aiOp.ai.creditLimit)}`} tone={aiOp.ai.debt > aiOp.ai.creditLimit * 0.7 ? 'warn' : 'default'} />
            <KV k="Sites / cells" v={`${world.sites.filter((s) => s.ownerId === aiOp.id).length} / ${world.cells.filter((c) => c.operatorId === aiOp.id).length}`} />
            <KV k="Spectrum held" v={`${totalBandwidth(world, aiOp.id)} MHz`} />
            <KV k="Subscribers" v={fmtNumber(aiOp.subscribers)} />
            <KV k="Reputation" v={`${Math.round(aiOp.reputation ?? 50)}%`} />
            <KV k="Revenue (last month)" v={fmtMoney(aiOp.lastReport?.revenue ?? 0)} tone="good" />
            <KV k="Opex (last month)" v={fmtMoney(aiOp.lastReport?.opex ?? 0)} tone="warn" />
          </div>
          <div className="mt-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">Recent AI decisions ({aiOp.ai.decisions.length})</div>
          {aiOp.ai.decisions.length === 0 ? (
            <div className="mt-1 text-[11px] text-slate-500">No decisions yet. Run the simulation for a few simulated days.</div>
          ) : (
            <div className="cn-scroll mt-1 max-h-[170px] space-y-1 overflow-y-auto">
              {aiOp.ai.decisions.slice(0, 12).map((d, i) => (
                <div key={i} className="rounded border border-slate-800 bg-slate-950/40 px-2 py-1 text-[10px] leading-snug">
                  <div className="flex items-center justify-between gap-2 text-slate-500">
                    <span>{formatSimDate(d.date).replace(' UTC', '')}</span>
                    <Badge tone={d.action === 'bankruptcy' || d.action === 'finance' ? 'warn' : 'muted'}>{d.action}</Badge>
                  </div>
                  <div className="text-slate-300">{d.detail}</div>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      <Card title="New agreement">
        <div className="grid grid-cols-2 gap-1.5">
          <Field label="Agreement type">
            <Select value={type} onChange={(e) => { setType(e.target.value as AgreementType); setCounterparty(''); setPickSites([]); setFeedback(null); }}>
              {(Object.keys(AGREEMENT_LABELS) as AgreementType[]).map((t) => (
                <option key={t} value={t}>{AGREEMENT_LABELS[t]}</option>
              ))}
            </Select>
          </Field>
          <Field label="Your role">
            <Select value={asHost ? 'host' : 'tenant'} onChange={(e) => { setAsHost(e.target.value === 'host'); setCounterparty(''); setPickSites([]); setFeedback(null); }}>
              <option value="tenant">I am the tenant / buyer</option>
              <option value="host">I am the host / provider</option>
            </Select>
          </Field>
        </div>
        <Field label={asHost ? 'Counterparty (tenant)' : 'Counterparty (host)'}>
          <Select value={counterparty} onChange={(e) => { setCounterparty(e.target.value); setPickSites([]); }}>
            <option value="">— choose operator —</option>
            {options.map((o) => (
              <option key={o.id} value={o.id}>{o.name} ({o.type.toUpperCase()})</option>
            ))}
          </Select>
        </Field>
        {options.length === 0 && <div className="mt-1 text-[10px] text-amber-300">No operator of a suitable type is available for this arrangement.</div>}

        {type !== 'passive' && (
          <div className="mt-1.5">
            <div className="mb-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">Technologies</div>
            <div className="flex gap-1.5">
              {TECH_OPTS.map((t) => {
                const on = techs.includes(t.id);
                return (
                  <button
                    key={t.id}
                    className={`rounded border px-2 py-1 text-[11px] ${on ? 'border-cyan-500/70 bg-cyan-500/10 text-cyan-100' : 'border-slate-800 bg-slate-950/40 text-slate-400'}`}
                    onClick={() => setTechs(on ? techs.filter((x) => x !== t.id) : [...techs, t.id])}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {type === 'passive' && asHost && (
          <div className="mt-1.5">
            <div className="mb-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">Sites to share (none selected = all your sites)</div>
            {hostSites.length === 0 ? (
              <div className="text-[10px] text-slate-500">This operator owns no sites in the world.</div>
            ) : (
              <div className="max-h-24 space-y-0.5 overflow-y-auto rounded border border-slate-800 p-1">
                {hostSites.map((s) => (
                  <label key={s.id} className="flex items-center gap-1.5 text-[11px] text-slate-300">
                    <input
                      type="checkbox"
                      className="accent-cyan-500"
                      checked={pickSites.includes(s.id)}
                      onChange={(e) => setPickSites(e.target.checked ? [...pickSites, s.id] : pickSites.filter((x) => x !== s.id))}
                    />
                    {s.name} <span className="text-slate-500">({s.type})</span>
                  </label>
                ))}
              </div>
            )}
          </div>
        )}
        {type === 'passive' && asHost && counterpartyObj && (
          <div className="mt-1 text-[10px] leading-snug text-slate-500">
            Market lease rate ≈ €400 per site/month. NPC tenants accept fees from about 70% of market rate; simulated tenants install their own LTE radio on shared sites.
          </div>
        )}

        {type !== 'passive' && (
          <div className="mt-2 grid grid-cols-2 gap-2">
            <Field label="Wholesale € / GB" hint="Per GB of traffic carried on the host network">
              <NumInput value={perGb} min={0} step={0.1} onChange={setPerGb} />
            </Field>
            <Field label="Fixed monthly fee" hint="Agreement-level € / month">
              <NumInput value={fixedMonthly} min={0} step={100} onChange={setFixedMonthly} />
            </Field>
            {type === 'mvno_wholesale' && (
              <>
                <Field label="€ per subscriber / month"><NumInput value={perSub} min={0} step={0.5} onChange={setPerSub} /></Field>
                <Field label="Data allowance (GB / sub)"><NumInput value={allowance} min={1} step={5} onChange={setAllowance} /></Field>
              </>
            )}
          </div>
        )}
        {type === 'passive' && (
          <div className="mt-2">
            <Field label="Lease fee € / month" hint="Total monthly fee paid by the tenant to the host">
              <NumInput value={fixedMonthly} min={0} step={100} onChange={setFixedMonthly} />
            </Field>
          </div>
        )}
        <div className="mt-1.5 grid grid-cols-2 gap-2">
          <Field label="Duration (months)"><NumInput value={months} min={1} step={1} onChange={setMonths} /></Field>
          <div className="flex items-end">
            <Btn tone="primary" className="w-full" onClick={submit} disabled={!counterparty || options.length === 0}>Propose agreement</Btn>
          </div>
        </div>
        {feedback && (
          <div className={`mt-1.5 rounded border px-2 py-1 text-[11px] ${feedback.ok ? 'border-emerald-800/70 bg-emerald-950/30 text-emerald-200' : 'border-red-800/70 bg-red-950/30 text-red-200'}`}>
            {feedback.text}
          </div>
        )}
      </Card>

      <Card title={`Agreements (${agreements.length})`}>
        {agreements.length === 0 ? (
          <Empty>No agreements yet. Passive sharing lets you host cells on another operator’s sites; MORAN/MOCN/roaming gives access to another RAN; MVNO wholesale supplies airtime to a virtual operator.</Empty>
        ) : (
          <div className="space-y-1">
            {[...agreements].reverse().map((ag) => {
              const host = world.operators.find((o) => o.id === ag.hostId);
              const tenant = world.operators.find((o) => o.id === ag.tenantId);
              const involved = ag.hostId === world.companyId || ag.tenantId === world.companyId;
              const active = ag.active && ag.status === 'active';
              return (
                <div key={ag.id} className={`rounded border px-2 py-1.5 text-[11px] ${active ? 'border-slate-800 bg-slate-950/40' : 'border-slate-800/60 bg-slate-950/20 opacity-70'}`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="min-w-0 truncate text-slate-200">
                      <span className="inline-block h-1.5 w-1.5 rounded-full" style={{ background: tenant?.color }} /> {tenant?.shortName} ← <span className="inline-block h-1.5 w-1.5 rounded-full" style={{ background: host?.color }} /> {host?.shortName}
                    </span>
                    <Badge tone={active ? 'good' : 'muted'}>{active ? 'active' : ag.status}</Badge>
                  </div>
                  <div className="mt-0.5 text-[10px] text-slate-500">
                    {AGREEMENT_LABELS[ag.type]} · {ag.technologies.join('/').toUpperCase() || 'all'} ·{' '}
                    {ag.type === 'passive'
                      ? `€${ag.fixedMonthly || 400 * (ag.siteIds.length || world.sites.filter((s) => s.ownerId === ag.hostId).length)}/month`
                      : `€${ag.wholesalePerGb}/GB${ag.perSubMonthly ? ` + €${ag.perSubMonthly}/sub` : ''}${ag.fixedMonthly ? ` + €${ag.fixedMonthly}/mo` : ''}`}
                    {' '}· ends {new Date(ag.startDate + ag.durationMonths * 30.44 * 86400000).toISOString().slice(0, 10)}
                  </div>
                  {ag.type === 'passive' && ag.siteIds.length > 0 && (
                    <div className="mt-0.5 text-[10px] text-slate-500">Sites: {ag.siteIds.map((id) => siteOf(id)?.name ?? id).join(', ')}</div>
                  )}
                  {involved && active && (
                    <div className="mt-1">
                      <button className="rounded border border-red-800/70 bg-red-950/30 px-1.5 py-0.5 text-[10px] text-red-300 hover:bg-red-900/40" onClick={() => terminate(ag.id)}>
                        Terminate
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Card>

      <Note tone="info">
        <strong>How sharing is modeled:</strong> passive = tenant mounts its own cells on host sites and pays a lease fee; MORAN = tenant’s subscribers use the host RAN with the tenant’s own spectrum; MOCN = host RAN + host spectrum (tenant keeps its core, pays wholesale per GB); national roaming = subscribers use the partner network where needed; MVNO wholesale = fixed per-subscriber + per-GB fees. NPC counterparties accept or reject offers using the rate thresholds shown.
      </Note>
      <div className="hidden">{revision}{fmtMoney(0)}</div>
    </Panel>
  );
}
