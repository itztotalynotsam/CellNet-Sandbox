import { useMemo, useState } from 'react';
import { useApp } from '../../store/appStore';
import { getCountry } from '../../data/countries';
import { fmtMoney, fmtNumber } from '../../sim/geo';
import {
  ROAMING_PARTNERS, ZONE_WHOLESALE_CAP_PER_GB, ZONE_TRAVEL_SHARE, activePartnerDeals, getRoamingPartner,
  homeCountryInZone, roamingEligibleSubscribers, zoneJoiningFee, zoneMembers, isZoneMember,
} from '../../sim/roaming';
import { Panel, Card, Stat, Field, Select, NumInput, Btn, Badge, Note, KV, Empty } from '../ui';
import { formatSimDate } from '../TopBar';

export default function RoamingPanel() {
  const world = useApp((s) => s.world);
  const revision = useApp((s) => s.revision);
  const joinZone = useApp((s) => s.joinRoamingZoneAction);
  const leaveZone = useApp((s) => s.leaveRoamingZoneAction);
  const signPartner = useApp((s) => s.signRoamingPartnerAction);
  const signInbound = useApp((s) => s.signInboundRoamingAction);
  const terminatePartner = useApp((s) => s.terminateRoamingPartnerAction);
  const setPanel = useApp((s) => s.setPanel);

  const [partnerId, setPartnerId] = useState<string>(ROAMING_PARTNERS[0]?.id ?? 'us-tmobile');
  const selectedPartner = useMemo(() => getRoamingPartner(partnerId) ?? ROAMING_PARTNERS[0], [partnerId]);
  const [outRate, setOutRate] = useState<number>(() => selectedPartner?.floorWholesalePerGb ?? 2.2);
  const [inRate, setInRate] = useState<number>(() => selectedPartner?.maxInboundPerGb ?? 1.2);
  const [months, setMonths] = useState<number>(12);
  const [inboundOnly, setInboundOnly] = useState<boolean>(false);
  const [formFeedback, setFormFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  void revision;

  if (!world) return null;
  const country = getCountry(world.countryCode);
  const player = world.operators.find((o) => o.id === world.companyId)!;
  const inZoneCountry = homeCountryInZone(world);
  const member = isZoneMember(world, player.id);
  const members = zoneMembers(world);
  const deals = activePartnerDeals(world, player.id);
  const allDeals = (world.roaming?.partnerDeals ?? []).filter((d) => d.operatorId === player.id);
  const settlement = world.roaming?.lastSettlement?.[player.id];
  const eligSubs = roamingEligibleSubscribers(player);
  const mobileT = player.tariffs.filter((t) => t.active && (t.serviceType ?? 'mobile') === 'mobile');
  const roamingT = mobileT.filter((t) => t.roaming);
  const fee = zoneJoiningFee(player);
  const freeJoin = world.settings.creativeMode && player.isPlayer;
  const lastReport = player.lastReport;

  const pickPartner = (id: string) => {
    setPartnerId(id);
    const p = getRoamingPartner(id);
    if (p) {
      setOutRate(p.floorWholesalePerGb);
      setInRate(p.maxInboundPerGb);
      setMonths(Math.max(12, p.minDurationMonths));
    }
    setFormFeedback(null);
  };

  // Live proposal assessment derived from the same acceptance rules the simulation applies.
  const p = selectedPartner;
  const outOk = !!p && outRate >= (p?.floorWholesalePerGb ?? 0) - 1e-9;
  const inOk = !!p && inRate <= (p?.maxInboundPerGb ?? 0) + 1e-9;
  const durOk = !!p && Math.round(months) >= (p?.minDurationMonths ?? 1) && Math.round(months) <= 120;
  const inPositive = inRate > 0;
  const alreadyBilateral = deals.some((d) => d.partnerId === partnerId && d.mode !== 'inbound');
  const alreadyInbound = deals.some((d) => d.partnerId === partnerId && d.mode === 'inbound');
  const alreadyActive = inboundOnly ? alreadyInbound : alreadyBilateral;
  const acceptable = inboundOnly
    ? (inOk && inPositive && durOk && !alreadyInbound)
    : (outOk && inOk && durOk && !alreadyBilateral);

  // Indicative monthly traffic (same formulas as settleRoaming, shown for transparency).
  const estOutGb = p ? eligSubs * p.outboundShare * 4.2 : 0;
  const reach = Math.max(0, Math.min(1, (world.coveragePct[player.id] ?? 0) / 100)) * Math.max(0.45, Math.min(1, 0.45 + (player.satisfaction ?? 50) / 180));
  const marketFactor = Math.max(0.25, Math.min(4, country.population / 5_000_000));
  const estInGb = p ? p.homeSubscribers * p.inboundShare * 4.2 * marketFactor * reach : 0;
  const estCost = inboundOnly ? 0 : estOutGb * outRate;
  const estIncome = estInGb * inRate;

  const submit = () => {
    if (!p) return;
    const res = inboundOnly
      ? signInbound({ partnerId: p.id, inboundPerGb: inRate, durationMonths: Math.round(months) })
      : signPartner({ partnerId: p.id, wholesalePerGb: outRate, inboundPerGb: inRate, durationMonths: Math.round(months) });
    setFormFeedback(res.ok ? { ok: true, text: res.message ?? 'Roaming agreement signed' } : { ok: false, text: res.error ?? 'Roaming partner rejected the offer' });
  };

  return (
    <Panel title="International roaming" subtitle={`${country.flag} ${country.name} — EU Roam Like at Home zone and worldwide partner roaming agreements`}>
      <div className="grid grid-cols-2 gap-2">
        <Stat label="Zone status" value={inZoneCountry ? (member ? 'Member' : 'Not joined') : 'Outside EU/EEA'}
          sub={inZoneCountry ? (member ? 'RLAH benefits active' : `Join fee ${freeJoin ? 'waived (creative)' : fmtMoney(fee)}`) : 'Domestic operators outside the zone cannot join RLAH'}
          tone={member ? 'good' : inZoneCountry ? 'warn' : 'default'} />
        <Stat label="Partner agreements" value={deals.length} sub={`${allDeals.length - deals.length} terminated/expired`} tone={deals.length > 0 ? 'good' : 'default'} />
        <Stat label="Roaming-enabled subscribers" value={fmtNumber(eligSubs)} sub={`${roamingT.length}/${mobileT.length} mobile plans include roaming`} />
        <Stat label="Last roaming flows" value={lastReport ? fmtMoney(lastReport.revenueBreakdown.roamingIncome) : '—'} sub={lastReport ? `cost ${fmtMoney(lastReport.opexBreakdown.roamingCost)}/mo` : 'settles each month close'} />
      </div>

      <Card title="European Roam Like at Home zone" right={<Badge tone={member ? 'good' : inZoneCountry ? 'warn' : 'default'}>{inZoneCountry ? (member ? 'Partner' : 'Eligible') : 'Not eligible'}</Badge>}>
        <p className="mb-2 text-[11px] leading-snug text-slate-400">
          The zone covers EU member states and EEA countries. Members settle outbound and inbound zone traffic with each other at the regulated wholesale cap of {fmtMoney(ZONE_WHOLESALE_CAP_PER_GB)}/GB.
          Subscribers on mobile plans with <strong>Roaming</strong> enabled get RLAH benefits (a real +12% roaming utility bonus in customer choice) and the zone membership gives the strongest roaming attractiveness score (1.0).
        </p>
        <KV k="Home market" v={`${country.flag} ${country.name} — ${inZoneCountry ? 'inside the EU/EEA zone' : 'outside the zone'}`} tone={inZoneCountry ? 'good' : 'default'} />
        <KV k="Your membership" v={member ? 'Roam Like at Home zone partner' : (inZoneCountry ? 'Not a member yet' : 'Not eligible')} tone={member ? 'good' : 'warn'} />
        {member && world.roaming?.zoneMembers?.[player.id] && (
          <KV k="Joined" v={formatSimDate(world.roaming.zoneMembers[player.id].joinedAt)} />
        )}
        <KV k="Joining fee" v={player.type === 'mvno' ? `${fmtMoney(fee)} (MVNO compliance)` : `${fmtMoney(fee)} (MNO interconnection testing)`} />
        {player.type === 'mvno' && !member && (
          <KV k="MVNO prerequisite" v={world.agreements.some((a) => a.type === 'mvno_wholesale' && a.active && a.status === 'active' && a.tenantId === player.id) ? 'Active MVNO wholesale agreement' : 'Needs an active MVNO wholesale agreement'} tone={world.agreements.some((a) => a.type === 'mvno_wholesale' && a.active && a.status === 'active' && a.tenantId === player.id) ? 'good' : 'warn'} />
        )}
        <div className="mt-2 flex flex-wrap gap-1.5">
          {!member && inZoneCountry && (
            <Btn tone="primary" onClick={() => joinZone()}>Join RLAH zone{freeJoin ? ' (free)' : ` · ${fmtMoney(fee)}`}</Btn>
          )}
          {member && (
            <Btn tone="danger" onClick={() => leaveZone()}>Leave RLAH zone</Btn>
          )}
          {!inZoneCountry && (
            <Note tone="info">Your home market is outside the EU/EEA, so you cannot join the RLAH zone. Sign bilateral roaming agreements with partners below instead.</Note>
          )}
        </div>
        {roamingT.length === 0 && (
          <Note tone="warn">
            None of your active mobile plans include roaming, so zone membership and partner deals currently bring no subscriber benefit or roaming traffic.
            <button className="ml-1 underline" onClick={() => setPanel('subscribers')}>Add a roaming-enabled mobile plan →</button>
          </Note>
        )}
        <div className="mt-2">
          <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">Zone partners in this market ({members.length})</div>
          {members.length === 0 ? (
            <div className="text-[11px] text-slate-500">No members yet.</div>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {members.map((o) => (
                <span key={o.id} className="inline-flex items-center gap-1 rounded border border-slate-800 bg-slate-950/50 px-1.5 py-0.5 text-[10px] text-slate-300">
                  <span className="inline-block h-1.5 w-1.5 rounded-full" style={{ background: o.color }} />
                  {o.shortName}{o.isPlayer ? ' (you)' : ''}{o.type === 'mvno' ? ' · MVNO' : ''}
                </span>
              ))}
            </div>
          )}
        </div>
        <p className="mt-2 text-[10px] leading-snug text-slate-500">
          Estimated zone traffic scales with roaming-enabled subscribers × 4.2 GB × {Math.round(ZONE_TRAVEL_SHARE * 1000) / 10}% travel share. Inbound zone traffic is distributed across members by coverage and reputation, so stronger networks earn more inbound settlement.
        </p>
      </Card>

      <Card title="Roaming partner agreements (outside the zone)">
        <p className="mb-2 text-[11px] leading-snug text-slate-400">
          Sign bilateral roaming agreements with operators outside the zone. You pay the partner for your subscribers roaming on their network (outbound) and earn what the partner pays for its subscribers roaming on yours (inbound).
          You can also sign an <strong>inbound-only</strong> agreement: you only receive the partner's visitors and earn income. Inbound-only deals never charge you outbound fees, but they do not add roaming attractiveness for your own subscribers either.
          Each partner accepts or rejects your offer based on its minimum outbound rate, maximum inbound rate and minimum term. Each active bilateral deal adds +0.25 roaming attractiveness (max +0.75 without zone membership).
        </p>

        {allDeals.length === 0 ? (
          <Empty>No partner agreements yet. Sign your first agreement below.</Empty>
        ) : (
          <div className="space-y-1.5">
            {allDeals.map((deal) => {
              const active = deal.active && deal.status === 'active';
              const endDate = deal.startDate + deal.durationMonths * 30.44 * 86400000;
              const def = getRoamingPartner(deal.partnerId);
              return (
                <div key={deal.id} className={`rounded border px-2 py-1.5 ${active ? 'border-slate-800 bg-slate-950/40' : 'border-slate-800/60 bg-slate-950/20 opacity-70'}`}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="inline-block h-2 w-2 rounded-full" style={{ background: deal.partnerColor ?? '#38bdf8' }} />
                        <span className="truncate text-[12px] font-medium text-slate-100">{deal.partnerName}</span>
                        <Badge>{deal.partnerCountryName}</Badge>
                        <Badge tone="accent">{deal.mode === 'inbound' ? 'inbound only' : 'bilateral'}</Badge>
                        <Badge tone={active ? 'good' : 'default'}>{deal.status}</Badge>
                      </div>
                      <div className="mt-0.5 text-[10px] leading-snug text-slate-400">
                        {deal.mode === 'inbound'
                          ? <>Inbound only <span className="cn-num text-slate-200">€{deal.inboundPerGb.toFixed(2)}/GB</span> · no outbound traffic · {deal.durationMonths} months · started {formatSimDate(deal.startDate)} · ends {formatSimDate(endDate)}</>
                          : <>Outbound <span className="cn-num text-slate-200">€{deal.wholesalePerGb.toFixed(2)}/GB</span> · Inbound <span className="cn-num text-slate-200">€{deal.inboundPerGb.toFixed(2)}/GB</span> · {deal.durationMonths} months · started {formatSimDate(deal.startDate)} · ends {formatSimDate(endDate)}</>}
                      </div>
                      {active && def && (
                        <div className="text-[10px] leading-snug text-slate-500">
                          Partner floor €{def.floorWholesalePerGb.toFixed(2)}/GB · partner max inbound €{def.maxInboundPerGb.toFixed(2)}/GB · {def.homeSubscribers.toLocaleString()} home subscribers
                        </div>
                      )}
                    </div>
                    {active && (
                      <Btn tone="danger" onClick={() => terminatePartner(deal.id)}>Terminate</Btn>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div className="mt-3 border-t border-slate-800 pt-3">
          <h4 className="mb-2 text-sm font-semibold text-slate-100">Sign a roaming agreement</h4>
          <label className="mb-2 flex items-start gap-2 text-[11px] text-slate-300">
            <input type="checkbox" className="mt-0.5 accent-cyan-500" checked={inboundOnly} onChange={(e) => { setInboundOnly(e.target.checked); setFormFeedback(null); }} />
            <span>
              <strong>Inbound only</strong> — their subscribers roam on your network and the partner pays you. You do not pay for outbound traffic and your subscribers get no roaming perk from this deal.
            </span>
          </label>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Partner (non-player operator)">
              <Select value={partnerId} onChange={(e) => pickPartner(e.target.value)}>
                {ROAMING_PARTNERS.map((x) => (
                  <option key={x.id} value={x.id}>{x.name} · {x.countryName}{deals.some((d) => d.partnerId === x.id) ? ' ✓' : ''}</option>
                ))}
              </Select>
            </Field>
            <Field label="Agreement term (months)" hint={`Partner minimum: ${p?.minDurationMonths ?? '—'} months · max 120`}>
              <NumInput value={months} min={1} max={120} step={1} onChange={setMonths} />
            </Field>
            <Field label="Outbound rate €/GB (you pay)" hint={inboundOnly ? 'Not used in an inbound-only deal' : `Partner requires at least €${p?.floorWholesalePerGb.toFixed(2)}/GB`}>
              <NumInput value={outRate} min={0} max={50} step={0.05} onChange={setOutRate} disabled={inboundOnly} />
            </Field>
            <Field label="Inbound rate €/GB (partner pays)" hint={`Partner pays at most €${p?.maxInboundPerGb.toFixed(2)}/GB`}>
              <NumInput value={inRate} min={0} max={50} step={0.05} onChange={setInRate} />
            </Field>
          </div>

          {p && (
            <div className="mt-2 rounded border border-slate-800 bg-slate-950/40 p-2">
              <div className="mb-1 flex flex-wrap items-center gap-1.5">
                <span className="inline-block h-2 w-2 rounded-full" style={{ background: p.color }} />
                <span className="text-[12px] font-semibold text-slate-100">{p.name}</span>
                <Badge>{p.countryName}</Badge>
                {alreadyActive && <Badge tone="good">Active agreement</Badge>}
              </div>
              <p className="mb-1 text-[10px] leading-snug text-slate-400">{p.note}</p>
              <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-[10px]">
                <div className="flex justify-between gap-2"><span className="text-slate-500">Partner floor (outbound)</span><span className={`cn-num ${inboundOnly ? 'text-slate-500' : outOk ? 'text-emerald-300' : 'text-red-300'}`}>€{p.floorWholesalePerGb.toFixed(2)}/GB {inboundOnly ? '—' : (outOk ? '✓' : '✕')}</span></div>
                <div className="flex justify-between gap-2"><span className="text-slate-500">Partner max (inbound)</span><span className={`cn-num ${inOk ? 'text-emerald-300' : 'text-red-300'}`}>€{p.maxInboundPerGb.toFixed(2)}/GB {inOk ? '✓' : '✕'}</span></div>
                <div className="flex justify-between gap-2"><span className="text-slate-500">Minimum term</span><span className={`cn-num ${durOk ? 'text-emerald-300' : 'text-red-300'}`}>{p.minDurationMonths} months {durOk ? '✓' : '✕'}</span></div>
                <div className="flex justify-between gap-2"><span className="text-slate-500">Partner home subscribers</span><span className="cn-num text-slate-300">{fmtNumber(p.homeSubscribers)}</span></div>
              </div>
              <div className="mt-1.5 border-t border-slate-800 pt-1.5 text-[10px] leading-snug text-slate-400">
                Indicative monthly flows at these rates: {inboundOnly ? 'no outbound traffic' : <>outbound {estOutGb.toFixed(1)} GB → cost <span className="cn-num text-amber-300">{fmtMoney(estCost)}</span></>} · inbound {estInGb.toFixed(1)} GB → income <span className="cn-num text-emerald-300">{fmtMoney(estIncome)}</span> · net <span className={`cn-num ${estIncome - estCost >= 0 ? 'text-emerald-300' : 'text-red-300'}`}>{fmtMoney(estIncome - estCost)}</span>
              </div>
              <div className="mt-1 text-[10px] text-slate-500">Traffic depends on your roaming-enabled subscribers, your coverage/reputation (inbound) and your home market size.</div>
            </div>
          )}

          {formFeedback && (
            <div className={`mt-2 rounded border px-2 py-1 text-[11px] leading-snug ${formFeedback.ok ? 'border-emerald-800/70 bg-emerald-950/30 text-emerald-200' : 'border-red-800/70 bg-red-950/30 text-red-200'}`}>
              {formFeedback.text}
            </div>
          )}

          <Btn tone="primary" className="mt-2 w-full" disabled={!acceptable} onClick={submit}>
            {alreadyActive
              ? (inboundOnly ? 'Inbound-only agreement already active' : 'Bilateral agreement already active')
              : acceptable
                ? (inboundOnly ? `Sign inbound-only agreement with ${p?.shortName}` : `Sign bilateral roaming agreement with ${p?.shortName}`)
                : 'Offer does not meet partner requirements'}
          </Btn>
          {!acceptable && !alreadyActive && (
            <p className="mt-1 text-[10px] leading-snug text-amber-300/80">
              Adjust the rates or term to meet the partner's minimum outbound rate, maximum inbound rate and minimum term.
            </p>
          )}
        </div>
      </Card>

      <Card title="Latest roaming settlement" right={settlement ? <Badge>Month {settlement.month}</Badge> : undefined}>
        {!settlement ? (
          <Empty>No roaming settlement yet. It is calculated at each monthly close once you are a zone member or have an active/expired partner deal.</Empty>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-x-3">
              <div>
                <div className="mb-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">RLAH zone</div>
                <KV k="Outbound traffic" v={`${settlement.outboundZoneGb.toFixed(1)} GB`} />
                <KV k="Inbound traffic" v={`${settlement.inboundZoneGb.toFixed(1)} GB`} />
                <KV k="Zone cost" v={fmtMoney(settlement.zoneCost)} tone="warn" />
                <KV k="Zone income" v={fmtMoney(settlement.zoneIncome)} tone="good" />
              </div>
              <div>
                <div className="mb-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">Bilateral partners</div>
                <KV k="Outbound traffic" v={`${settlement.partnerOutboundGb.toFixed(1)} GB`} />
                <KV k="Inbound traffic" v={`${settlement.partnerInboundGb.toFixed(1)} GB`} />
                <KV k="Partner cost" v={fmtMoney(settlement.partnerCost)} tone="warn" />
                <KV k="Partner income" v={fmtMoney(settlement.partnerIncome)} tone="good" />
              </div>
            </div>
            <div className="mt-1.5 flex items-center justify-between rounded border border-slate-800 bg-slate-950/50 px-2 py-1 text-[11px]">
              <span className="text-slate-400">Net roaming cash flow</span>
              <span className={`cn-num font-semibold ${settlement.zoneIncome + settlement.partnerIncome - settlement.zoneCost - settlement.partnerCost >= 0 ? 'text-emerald-300' : 'text-red-300'}`}>
                {fmtMoney(settlement.zoneIncome + settlement.partnerIncome - settlement.zoneCost - settlement.partnerCost)}
              </span>
            </div>
            <p className="mt-1.5 text-[10px] leading-snug text-slate-500">
              Zone income and partner income are booked as <strong>Roaming income</strong> revenue; zone cost and partner cost are booked as <strong>Roaming cost</strong> opex in the Economy monthly report.
            </p>
          </>
        )}
      </Card>

      <Note tone="info">
        <strong>How roaming helps:</strong> zone membership and bilateral partner deals make roaming-inclusive mobile plans more attractive to customers (higher utility and satisfaction), and both inbound/outbound traffic settle real monthly income and cost. Outbound traffic needs roaming-enabled active mobile plans; inbound-only deals need no roaming plan and no roaming-enabled subscribers. Inbound traffic depends on your coverage and satisfaction, so a good network earns more from visitors.
      </Note>
    </Panel>
  );
}
