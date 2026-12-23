import { useState } from 'react';
import { useApp } from '../../store/appStore';
import { getCountry } from '../../data/countries';
import { fmtMoney, fmtNumber } from '../../sim/geo';
import { scoreFixedPlan } from '../../sim/fixed';
import { Panel, Card, Stat, Btn, Field, Select, NumInput, TextInput, Toggle, Note, Badge, Empty, KV } from '../ui';
import type { Tariff, TariffInput } from '../../sim/types';

type ServiceKind = 'mobile' | 'fwa' | 'ftth';

function MobileTariffRow({ tariff, onUpdate, onRemove }: { tariff: Tariff; onUpdate: (patch: Partial<TariffInput>) => void; onRemove: () => void }) {
  const [name, setName] = useState(tariff.name);
  return (
    <div className={`rounded-md border px-2 py-1.5 ${tariff.active ? 'border-slate-800 bg-slate-950/40' : 'border-slate-800/60 bg-slate-950/20 opacity-70'}`}>
      <div className="flex items-center gap-1.5">
        <TextInput value={name} onChange={(e) => setName(e.target.value)} onBlur={() => onUpdate({ name: name.trim() || tariff.name })} className="flex-1" />
        <Badge tone={tariff.type === 'postpaid' ? 'accent' : 'default'}>{tariff.type}</Badge>
        <Badge tone="default">Mobile</Badge>
        <button className="rounded border border-red-800/70 bg-red-950/30 px-1.5 py-0.5 text-[10px] text-red-300 hover:bg-red-900/40" onClick={onRemove}>✕</button>
      </div>
      <div className="mt-1.5 grid grid-cols-2 sm:grid-cols-4 gap-1.5">
        <Field label="€ / month"><NumInput value={tariff.monthlyFee} min={0} step={1} onChange={(v) => onUpdate({ monthlyFee: Math.max(0, v) })} /></Field>
        <Field label="Data GB"><NumInput value={tariff.dataGb} min={0} step={1} onChange={(v) => onUpdate({ dataGb: Math.max(0, v) })} /></Field>
        <Field label="Voice min"><NumInput value={tariff.voiceMinutes} min={0} step={100} onChange={(v) => onUpdate({ voiceMinutes: Math.max(0, v) })} /></Field>
        <Field label="SMS"><NumInput value={tariff.sms} min={0} step={50} onChange={(v) => onUpdate({ sms: Math.max(0, v) })} /></Field>
        <Field label="Contract months"><NumInput value={tariff.contractMonths ?? 0} min={0} max={60} step={1} onChange={(v) => onUpdate({ contractMonths: v })} /></Field>
        <Field label="Promo discount %"><NumInput value={tariff.promoDiscountPct ?? 0} min={0} max={90} step={1} onChange={(v) => onUpdate({ promoDiscountPct: v })} /></Field>
        <Field label="Speed cap Mbps (0=none)"><NumInput value={tariff.speedCapMbps ?? 0} min={0} step={5} onChange={(v) => onUpdate({ speedCapMbps: v })} /></Field>
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-3">
        <Toggle checked={tariff.roaming} onChange={(v) => onUpdate({ roaming: v })} label="Roaming" />
        <Toggle checked={tariff.active} onChange={(v) => onUpdate({ active: v })} label="Active" />
        <Toggle checked={tariff.unlimitedData ?? tariff.unlimited ?? false} onChange={(v) => onUpdate({ unlimitedData: v })} label="Unlimited data" />
        <Toggle checked={tariff.unlimitedVoice ?? false} onChange={(v) => onUpdate({ unlimitedVoice: v })} label="Unlimited voice" />
        <Toggle checked={tariff.unlimitedSms ?? false} onChange={(v) => onUpdate({ unlimitedSms: v })} label="Unlimited SMS" />
        <Toggle checked={tariff.fiveG !== false} onChange={(v) => onUpdate({ fiveG: v })} label="5G access" />
      </div>
      <div className="mt-1 text-[10px] text-slate-500">
        {(tariff.serviceType ?? 'mobile') === 'mobile' ? 'Cellular plan' : 'Fixed plan'}
        {(tariff.promoDiscountPct ?? 0) > 0 ? ` · promo -${tariff.promoDiscountPct}%` : ''}
        {(tariff.speedCapMbps ?? 0) > 0 ? ` · capped at ${tariff.speedCapMbps} Mbps` : ''}
        {(tariff.contractMonths ?? 0) > 0 ? ` · ${tariff.contractMonths}-month contract` : ''}
        {tariff.roaming ? ' · includes roaming' : ' · no roaming'}
      </div>
    </div>
  );
}

function BroadbandTariffRow({ tariff, onUpdate, onRemove }: { tariff: Tariff; onUpdate: (patch: Partial<TariffInput>) => void; onRemove: () => void }) {
  const [name, setName] = useState(tariff.name);
  const kind: 'fwa' | 'ftth' = tariff.serviceType === 'ftth' ? 'ftth' : 'fwa';
  const score = scoreFixedPlan(tariff, kind);
  return (
    <div className={`rounded-md border px-2 py-1.5 ${tariff.active ? 'border-slate-800 bg-slate-950/40' : 'border-slate-800/60 bg-slate-950/20 opacity-70'}`}>
      <div className="flex items-center gap-1.5">
        <TextInput value={name} onChange={(e) => setName(e.target.value)} onBlur={() => onUpdate({ name: name.trim() || tariff.name })} className="flex-1" />
        <Badge tone={kind === 'ftth' ? 'good' : 'accent'}>{kind === 'ftth' ? 'FTTH' : 'FWA'}</Badge>
        <Badge tone={score >= 1 ? 'good' : score >= 0.8 ? 'default' : 'warn'}>appeal ×{score.toFixed(2)}</Badge>
        <button className="rounded border border-red-800/70 bg-red-950/30 px-1.5 py-0.5 text-[10px] text-red-300 hover:bg-red-900/40" onClick={onRemove}>✕</button>
      </div>
      <div className="mt-1.5 grid grid-cols-2 sm:grid-cols-4 gap-1.5">
        <Field label="€ / month"><NumInput value={tariff.monthlyFee} min={0} step={1} onChange={(v) => onUpdate({ monthlyFee: Math.max(0, v) })} /></Field>
        <Field label="↓ Download Mbps"><NumInput value={tariff.downloadMbps ?? (kind === 'ftth' ? 1000 : 50)} min={1} step={kind === 'ftth' ? 100 : 10} onChange={(v) => onUpdate({ downloadMbps: Math.max(1, v) })} /></Field>
        <Field label="↑ Upload Mbps"><NumInput value={tariff.uploadMbps ?? (kind === 'ftth' ? 500 : 20)} min={1} step={kind === 'ftth' ? 100 : 5} onChange={(v) => onUpdate({ uploadMbps: Math.max(1, v) })} /></Field>
        <Field label="Setup fee €"><NumInput value={tariff.setupFee ?? 0} min={0} step={10} onChange={(v) => onUpdate({ setupFee: Math.max(0, v) })} /></Field>
        <Field label="Data cap GB (0=∞)"><NumInput value={tariff.dataCapGb ?? 0} min={0} step={50} onChange={(v) => onUpdate({ dataCapGb: Math.max(0, v) })} /></Field>
        <Field label="Fair-use GB (0=none)"><NumInput value={tariff.fairUseThresholdGb ?? 0} min={0} step={50} onChange={(v) => onUpdate({ fairUseThresholdGb: Math.max(0, v) })} /></Field>
        <Field label="Router deposit €"><NumInput value={tariff.routerDeposit ?? 0} min={0} step={10} onChange={(v) => onUpdate({ routerDeposit: Math.max(0, v) })} /></Field>
        <Field label="Latency tier">
          <Select value={tariff.latencyTier ?? 'standard'} onChange={(e) => onUpdate({ latencyTier: e.target.value as 'standard' | 'low' | 'gaming' })}>
            <option value="standard">Standard</option>
            <option value="low">Low latency</option>
            <option value="gaming">Gaming</option>
          </Select>
        </Field>
        <Field label="Contract months"><NumInput value={tariff.contractMonths ?? 0} min={0} max={60} step={1} onChange={(v) => onUpdate({ contractMonths: v })} /></Field>
        <Field label="Promo discount %"><NumInput value={tariff.promoDiscountPct ?? 0} min={0} max={90} step={1} onChange={(v) => onUpdate({ promoDiscountPct: v })} /></Field>
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-3">
        <Toggle checked={tariff.active} onChange={(v) => onUpdate({ active: v })} label="Active" />
        <Toggle checked={tariff.routerIncluded ?? false} onChange={(v) => onUpdate({ routerIncluded: v })} label="Router included" />
        <Toggle checked={tariff.staticIp ?? false} onChange={(v) => onUpdate({ staticIp: v })} label="Static IP" />
        <Toggle checked={tariff.prioritySupport ?? false} onChange={(v) => onUpdate({ prioritySupport: v })} label="Priority support" />
        <Toggle checked={tariff.symmetricSpeed ?? false} onChange={(v) => onUpdate({ symmetricSpeed: v })} label="Symmetric speed" />
        <Toggle checked={tariff.unlimitedData ?? tariff.unlimited ?? true} onChange={(v) => onUpdate({ unlimitedData: v })} label="Unlimited data" />
      </div>
      <div className="mt-1 text-[10px] text-slate-500">
        {kind === 'ftth' ? '🌐 FTTH' : '📡 FWA'} · {tariff.downloadMbps ?? 0}↓/{tariff.uploadMbps ?? 0}↑ Mbps
        {tariff.symmetricSpeed ? ' · symmetric' : ''}
        {tariff.latencyTier && tariff.latencyTier !== 'standard' ? ` · ${tariff.latencyTier} latency` : ''}
        {tariff.routerIncluded ? ' · router included' : ' · router not included'}
        {(tariff.dataCapGb ?? 0) > 0 ? ` · ${tariff.dataCapGb} GB cap` : ' · no data cap'}
      </div>
    </div>
  );
}

export default function SubscribersPanel() {
  const world = useApp((s) => s.world);
  void useApp((s) => s.revision);
  const addTariff = useApp((s) => s.addTariffAction);
  const updateTariff = useApp((s) => s.updateTariffAction);
  const removeTariff = useApp((s) => s.removeTariffAction);
  const setPanel = useApp((s) => s.setPanel);
  const [tab, setTab] = useState<'mobile' | 'broadband'>('mobile');

  // --- mobile add form ---
  const [mName, setMName] = useState('Mobile M');
  const [mType, setMType] = useState<'prepaid' | 'postpaid'>('postpaid');
  const [mFee, setMFee] = useState(15);
  const [mData, setMData] = useState(20);
  const [mVoice, setMVoice] = useState(3000);
  const [mSms, setMSms] = useState(500);
  const [mRoaming, setMRoaming] = useState(false);
  const [mUnlimitedData, setMUnlimitedData] = useState(false);
  const [mUnlimitedVoice, setMUnlimitedVoice] = useState(false);
  const [mUnlimitedSms, setMUnlimitedSms] = useState(false);
  const [mFiveG, setMFiveG] = useState(true);
  const [mSpeedCap, setMSpeedCap] = useState(0);
  const [mContract, setMContract] = useState(0);
  const [mPromo, setMPromo] = useState(0);

  // --- broadband add form ---
  const [bKind, setBKind] = useState<'fwa' | 'ftth'>('fwa');
  const [bName, setBName] = useState('FWA Home 50');
  const [bFee, setBFee] = useState(25);
  const [bDown, setBDown] = useState(50);
  const [bUp, setBUp] = useState(20);
  const [bCap, setBCap] = useState(0);
  const [bFairUse, setBFairUse] = useState(0);
  const [bSetup, setBSetup] = useState(0);
  const [bRouter, setBRouter] = useState(true);
  const [bDeposit, setBDeposit] = useState(0);
  const [bStaticIp, setBStaticIp] = useState(false);
  const [bPriority, setBPriority] = useState(false);
  const [bSymmetric, setBSymmetric] = useState(false);
  const [bLatency, setBLatency] = useState<'standard' | 'low' | 'gaming'>('standard');
  const [bContract, setBContract] = useState(0);
  const [bPromo, setBPromo] = useState(0);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  if (!world) return null;
  const country = getCountry(world.countryCode);
  const player = world.operators.find((o) => o.id === world.companyId)!;
  const addressable = country.population * 0.88;
  const last = player.lastReport;
  const wholesale = world.agreements.find((a) => a.type === 'mvno_wholesale' && a.tenantId === player.id && a.active && a.status === 'active');

  if (player.type === 'infra') {
    return (
      <Panel title="Subscribers & plans" subtitle="Subscriber management applies to MNOs and MVNOs">
        <Note tone="info">
          Your company is an <strong>infrastructure provider</strong>. You do not sell retail mobile or broadband plans directly; your income comes from site leases (passive sharing), backhaul leases, fixed wholesale agreements and shared-site fees agreed in the Operators and Fixed BB panels.
        </Note>
        <Card title="Current lease & backhaul income">
          <KV k="Active agreements" v={world.agreements.filter((a) => a.active && a.hostId === player.id).length} />
          <KV k="Lease revenue (last month)" v={last ? fmtMoney(last.revenueBreakdown.leases) : '—'} />
          <KV k="Backhaul lease revenue (last month)" v={last ? fmtMoney(last.revenueBreakdown.backhaulLeases) : '—'} />
          <KV k="Fixed wholesale revenue (last month)" v={last ? fmtMoney(last.revenueBreakdown.wholesale) : '—'} />
        </Card>
        <Btn tone="primary" className="w-full" onClick={() => setPanel('operators')}>Open Operators → lease your sites</Btn>
      </Panel>
    );
  }

  const mobileTariffs = player.tariffs.filter((t) => (t.serviceType ?? 'mobile') === 'mobile');
  const broadbandTariffs = player.tariffs.filter((t) => t.serviceType === 'fwa' || t.serviceType === 'ftth');
  const mobileActive = mobileTariffs.filter((t) => t.active).length;
  const broadbandActive = broadbandTariffs.filter((t) => t.active).length;

  const submitMobile = () => {
    const payload: TariffInput = {
      name: mName.trim() || 'Unnamed plan', type: mType, serviceType: 'mobile',
      monthlyFee: mFee, dataGb: mData, voiceMinutes: mVoice, sms: mSms, roaming: mRoaming, active: true,
      unlimitedData: mUnlimitedData, unlimitedVoice: mUnlimitedVoice, unlimitedSms: mUnlimitedSms,
      fiveG: mFiveG, speedCapMbps: mSpeedCap, contractMonths: mContract, promoDiscountPct: mPromo,
    };
    const res = addTariff(payload);
    if (res.ok) setMName('Mobile M');
    setFeedback(res.ok ? { ok: true, text: `Mobile plan added: ${payload.name}` } : { ok: false, text: res.error ?? 'Could not add plan' });
  };

  const pickBroadbandKind = (k: 'fwa' | 'ftth') => {
    setBKind(k);
    if (k === 'ftth') {
      setBName('Fiber 1 Gbps'); setBFee(45); setBDown(1000); setBUp(500); setBSymmetric(true);
    } else {
      setBName('FWA Home 50'); setBFee(25); setBDown(50); setBUp(20); setBSymmetric(false);
    }
  };

  const submitBroadband = () => {
    const payload: TariffInput = {
      name: bName.trim() || (bKind === 'ftth' ? 'Fiber plan' : 'FWA plan'), type: 'postpaid', serviceType: bKind,
      monthlyFee: bFee, active: true,
      downloadMbps: bDown, uploadMbps: bUp, dataCapGb: bCap, fairUseThresholdGb: bFairUse, setupFee: bSetup,
      routerIncluded: bRouter, routerDeposit: bDeposit, staticIp: bStaticIp, prioritySupport: bPriority,
      symmetricSpeed: bKind === 'ftth' ? bSymmetric : false, latencyTier: bLatency,
      unlimitedData: bCap === 0, contractMonths: bContract, promoDiscountPct: bPromo, roaming: false,
    };
    const res = addTariff(payload);
    if (res.ok) setBName(bKind === 'ftth' ? 'Fiber 1 Gbps' : 'FWA Home 50');
    setFeedback(res.ok ? { ok: true, text: `${bKind === 'ftth' ? 'FTTH' : 'FWA'} broadband plan added: ${payload.name}` } : { ok: false, text: res.error ?? 'Could not add plan' });
  };

  return (
    <Panel title="Subscribers & plans" subtitle="Cellular and fixed-broadband plans are managed separately. Tariffs, allowances and customer satisfaction drive subscriber acquisition and churn.">
      <div className="grid grid-cols-2 gap-2">
        <Stat label="Mobile subscribers" value={fmtNumber(player.subscribers)} sub={`${((player.subscribers / addressable) * 100).toFixed(2)}% of addressable market`} />
        <Stat label="Fixed broadband subscribers" value={fmtNumber(player.fixedSubscribers ?? 0)} sub={`Revenue ${fmtMoney(player.fixedRevenue ?? 0)}/mo · ${fmtNumber(player.fixedWholesaleSubs ?? 0)} via wholesale`} tone={(player.fixedSubscribers ?? 0) > 0 ? 'good' : 'default'} />
        <Stat label="Satisfaction" value={`${player.satisfaction}%`} sub="driven by coverage, speed, congestion, price, roaming" tone={player.satisfaction >= 65 ? 'good' : player.satisfaction >= 45 ? 'warn' : 'bad'} />
        <Stat label="Monthly churn (model)" value={last ? `${last.churnPct.toFixed(2)}%` : '—'} sub={last ? `net ${last.profit >= 0 ? 'profit' : 'loss'} ${fmtMoney(last.profit)}` : 'first report after one month'} tone={last && last.churnPct > 3 ? 'bad' : 'default'} />
      </div>

      <div className="flex gap-1 rounded-lg border border-slate-800 bg-slate-950/50 p-1">
        <button
          className={`flex-1 rounded-md px-2 py-1.5 text-xs font-semibold transition ${tab === 'mobile' ? 'bg-cyan-500/20 text-cyan-100' : 'text-slate-400 hover:text-slate-200'}`}
          onClick={() => { setTab('mobile'); setFeedback(null); }}
        >
          📶 Cellular plans ({mobileTariffs.length})
        </button>
        <button
          className={`flex-1 rounded-md px-2 py-1.5 text-xs font-semibold transition ${tab === 'broadband' ? 'bg-cyan-500/20 text-cyan-100' : 'text-slate-400 hover:text-slate-200'}`}
          onClick={() => { setTab('broadband'); setFeedback(null); }}
        >
          🏠 Broadband plans ({broadbandTariffs.length})
        </button>
      </div>

      {tab === 'mobile' ? (
        <>
          {last && (
            <Card title="Mobile subscriber economics (last month)">
              <KV k="Subscription revenue (all mobile)" v={fmtMoney(last.revenueBreakdown.subscriptions)} tone="good" />
              <KV k="Out-of-bundle data" v={fmtMoney(last.revenueBreakdown.dataOverage)} tone="good" />
              {last.revenueBreakdown.fixedBroadband !== undefined && <KV k="Fixed broadband revenue" v={fmtMoney(last.revenueBreakdown.fixedBroadband)} tone="good" />}
              {(last.revenueBreakdown.contracts ?? 0) > 0 && <KV k="B2B contract revenue" v={fmtMoney(last.revenueBreakdown.contracts ?? 0)} tone="good" />}
              {last.revenueBreakdown.roamingIncome > 0 && <KV k="Roaming income" v={fmtMoney(last.revenueBreakdown.roamingIncome)} tone="good" />}
              {player.type === 'mvno' && <KV k="Wholesale cost paid to host" v={fmtMoney(last.opexBreakdown.wholesaleCost)} tone="warn" />}
              {last.opexBreakdown.roamingCost > 0 && <KV k="Roaming cost paid to partners" v={fmtMoney(last.opexBreakdown.roamingCost)} tone="warn" />}
              <KV k="Average revenue / subscriber" v={player.subscribers > 0 ? fmtMoney((last.revenueBreakdown.subscriptions + last.revenueBreakdown.dataOverage) / player.subscribers) : '—'} />
            </Card>
          )}

          {player.type === 'mvno' && (
            <Card title="Wholesale access (MVNO)">
              {wholesale ? (
                <>
                  <KV k="Host MNO" v={world.operators.find((o) => o.id === wholesale.hostId)?.name ?? '—'} />
                  <KV k="Per subscriber" v={`€${wholesale.perSubMonthly}/month`} />
                  <KV k="Per GB" v={`€${wholesale.wholesalePerGb}/GB`} />
                  <KV k="Data allowance used for cost" v={`${wholesale.dataAllowanceGb} GB/sub/month`} />
                  <KV k="Fixed fee" v={`€${wholesale.fixedMonthly}/month`} />
                  <p className="mt-1 text-[10px] leading-snug text-slate-500">
                    Keep mobile tariffs above the wholesale cost: each subscriber costs €{wholesale.perSubMonthly} + €{wholesale.wholesalePerGb}/GB × usage. Your subscribers can only connect where the host MNO has coverage (plus any other active agreements).
                  </p>
                </>
              ) : (
                <Note tone="warn">No active MVNO wholesale agreement. Sign one in the Operators panel to give your subscribers network access.</Note>
              )}
            </Card>
          )}

          <Card title={`Cellular plans (${mobileTariffs.length} · ${mobileActive} active)`} right={<button className="text-[10px] text-cyan-300 hover:text-cyan-200" onClick={() => setPanel('roaming')}>Roaming benefits →</button>}>
            {mobileTariffs.length === 0 ? (
              <Empty>No cellular plans yet — add one below to attract subscribers. Mobile plans are the only plans that enter customer choice and earn mobile subscriptions.</Empty>
            ) : (
              <div className="space-y-1.5">
                {mobileTariffs.map((t) => (
                  <MobileTariffRow key={t.id} tariff={t} onUpdate={(patch) => updateTariff(t.id, patch)} onRemove={() => removeTariff(t.id)} />
                ))}
              </div>
            )}
          </Card>

          <Card title="Add cellular plan">
            <div className="grid grid-cols-2 gap-1.5">
              <Field label="Plan name"><TextInput value={mName} onChange={(e) => setMName(e.target.value)} /></Field>
              <Field label="Billing type">
                <Select value={mType} onChange={(e) => setMType(e.target.value as 'prepaid' | 'postpaid')}>
                  <option value="postpaid">Postpaid</option>
                  <option value="prepaid">Prepaid</option>
                </Select>
              </Field>
              <Field label="Monthly fee €"><NumInput value={mFee} min={0} step={1} onChange={setMFee} /></Field>
              <Field label="Data allowance GB"><NumInput value={mData} min={0} step={1} onChange={setMData} /></Field>
              <Field label="Voice minutes"><NumInput value={mVoice} min={0} step={100} onChange={setMVoice} /></Field>
              <Field label="SMS"><NumInput value={mSms} min={0} step={50} onChange={setMSms} /></Field>
              <Field label="Contract months (0=none)"><NumInput value={mContract} min={0} max={60} step={1} onChange={setMContract} /></Field>
              <Field label="Promo discount %"><NumInput value={mPromo} min={0} max={90} step={1} onChange={setMPromo} /></Field>
              <Field label="Speed cap Mbps (0=none)"><NumInput value={mSpeedCap} min={0} step={5} onChange={setMSpeedCap} /></Field>
            </div>
            <div className="mt-1.5 grid grid-cols-2 sm:grid-cols-3 gap-1.5">
              <Toggle checked={mRoaming} onChange={setMRoaming} label="Includes roaming" />
              <Toggle checked={mFiveG} onChange={setMFiveG} label="5G access" />
              <Toggle checked={mUnlimitedData} onChange={setMUnlimitedData} label="Unlimited data" />
              <Toggle checked={mUnlimitedVoice} onChange={setMUnlimitedVoice} label="Unlimited voice" />
              <Toggle checked={mUnlimitedSms} onChange={setMUnlimitedSms} label="Unlimited SMS" />
            </div>
            {feedback && (
              <div className={`mt-1.5 rounded border px-2 py-1 text-[11px] ${feedback.ok ? 'border-emerald-800/70 bg-emerald-950/30 text-emerald-200' : 'border-red-800/70 bg-red-950/30 text-red-200'}`}>{feedback.text}</div>
            )}
            <Btn tone="primary" className="mt-1.5 w-full" onClick={submitMobile}>Add cellular plan</Btn>
            <p className="mt-1 text-[10px] leading-snug text-slate-500">
              Lower fees and larger data allowances make your brand more attractive; network coverage, speed and low congestion keep satisfaction high. Roaming-enabled plans benefit from <button className="underline" onClick={() => setPanel('roaming')}>roaming agreements</button>. Broadband plans are managed in the separate tab and only sell fixed internet.
            </p>
          </Card>
        </>
      ) : (
        <>
          <Card title="Fixed broadband overview">
            <div className="grid grid-cols-2 gap-2">
              <Stat label="Fixed subscribers" value={fmtNumber(player.fixedSubscribers ?? 0)} sub="FWA + FTTH + wholesale resale" />
              <Stat label="Fixed revenue / month" value={fmtMoney(player.fixedRevenue ?? 0)} sub="retail broadband income" tone="good" />
              <Stat label="Wholesale resale subs" value={fmtNumber(player.fixedWholesaleSubs ?? 0)} sub={`Income ${fmtMoney(player.fixedWholesaleRevenue ?? 0)}/mo (you are tenant)`} />
              <Stat label="Deployed cities" value={Object.keys(player.fixedDeployments ?? {}).length} sub="Own FWA / FTTH footprint" />
            </div>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              <Btn tone="primary" onClick={() => setPanel('fixedbroadband')}>Open Fixed Broadband → deploy & wholesale</Btn>
            </div>
            <p className="mt-1.5 text-[10px] leading-snug text-slate-500">
              Broadband plans only earn money when you have deployment capacity in a city (FWA where you have mobile coverage, FTTH where you built fiber) or a fixed wholesale resale agreement. Deployments do not earn without an active matching broadband plan. Each month the fixed broadband engine picks your highest-scoring active plan for each technology.
            </p>
          </Card>

          <Card title={`Broadband plans (${broadbandTariffs.length} · ${broadbandActive} active)`}>
            {broadbandTariffs.length === 0 ? (
              <Empty>No broadband plans yet. Deploying FWA/FTTH automatically adds a default plan, or add one below. Broadband plans never appear in mobile customer choice.</Empty>
            ) : (
              <div className="space-y-1.5">
                {broadbandTariffs.map((t) => (
                  <BroadbandTariffRow key={t.id} tariff={t} onUpdate={(patch) => updateTariff(t.id, patch)} onRemove={() => removeTariff(t.id)} />
                ))}
              </div>
            )}
          </Card>

          <Card title="Add broadband plan">
            <div className="mb-1.5 grid grid-cols-2 gap-1.5">
              <Field label="Access technology">
                <Select value={bKind} onChange={(e) => pickBroadbandKind(e.target.value as 'fwa' | 'ftth')}>
                  <option value="fwa">FWA (Fixed Wireless Access)</option>
                  <option value="ftth">FTTH (Fiber to the Home)</option>
                </Select>
              </Field>
              <Field label="Plan name"><TextInput value={bName} onChange={(e) => setBName(e.target.value)} /></Field>
              <Field label="Monthly fee €"><NumInput value={bFee} min={0} step={1} onChange={setBFee} /></Field>
              <Field label="Setup fee €"><NumInput value={bSetup} min={0} step={10} onChange={setBSetup} /></Field>
              <Field label="↓ Download Mbps"><NumInput value={bDown} min={1} step={bKind === 'ftth' ? 100 : 10} onChange={setBDown} /></Field>
              <Field label="↑ Upload Mbps"><NumInput value={bUp} min={1} step={bKind === 'ftth' ? 100 : 5} onChange={setBUp} /></Field>
              <Field label="Data cap GB (0=unlimited)"><NumInput value={bCap} min={0} step={50} onChange={setBCap} /></Field>
              <Field label="Fair-use threshold GB (0=none)"><NumInput value={bFairUse} min={0} step={50} onChange={setBFairUse} /></Field>
              <Field label="Router deposit €"><NumInput value={bDeposit} min={0} step={10} onChange={setBDeposit} /></Field>
              <Field label="Latency tier">
                <Select value={bLatency} onChange={(e) => setBLatency(e.target.value as 'standard' | 'low' | 'gaming')}>
                  <option value="standard">Standard</option>
                  <option value="low">Low latency</option>
                  <option value="gaming">Gaming</option>
                </Select>
              </Field>
              <Field label="Contract months (0=none)"><NumInput value={bContract} min={0} max={60} step={1} onChange={setBContract} /></Field>
              <Field label="Promo discount %"><NumInput value={bPromo} min={0} max={90} step={1} onChange={setBPromo} /></Field>
            </div>
            <div className="mt-1 grid grid-cols-2 sm:grid-cols-3 gap-1.5">
              <Toggle checked={bRouter} onChange={setBRouter} label="Router included" />
              <Toggle checked={bStaticIp} onChange={setBStaticIp} label="Static IP" />
              <Toggle checked={bPriority} onChange={setBPriority} label="Priority support" />
              <Toggle checked={bKind === 'ftth' ? bSymmetric : false} onChange={setBSymmetric} label={bKind === 'ftth' ? 'Symmetric speed' : 'Symmetric (FTTH only)'} />
            </div>
            {feedback && (
              <div className={`mt-1.5 rounded border px-2 py-1 text-[11px] ${feedback.ok ? 'border-emerald-800/70 bg-emerald-950/30 text-emerald-200' : 'border-red-800/70 bg-red-950/30 text-red-200'}`}>{feedback.text}</div>
            )}
            <Btn tone="primary" className="mt-1.5 w-full" onClick={submitBroadband}>Add broadband plan</Btn>
            <p className="mt-1 text-[10px] leading-snug text-slate-500">
              Plan appeal is scored from price vs. reference willingness-to-pay (€30 FWA / €45 FTTH), download speed, router inclusion, symmetric speed, priority support, static IP, latency tier, caps, fair-use thresholds and setup fees. Features add real demand; caps and fair-use reduce it.
            </p>
          </Card>
        </>
      )}
    </Panel>
  );
}
