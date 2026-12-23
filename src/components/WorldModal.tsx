import { useMemo, useRef, useState } from 'react';
import { useApp } from '../store/appStore';
import { COUNTRIES, getCountry } from '../data/countries';
import { fmtNumber } from '../sim/geo';
import { Btn, Field, Select, TextInput, Toggle, Note, Badge, KV } from './ui';
import type { CompanyType, WorldMode } from '../sim/types';

const COLORS = ['#22d3ee', '#34d399', '#a78bfa', '#f472b6', '#f59e0b', '#60a5fa', '#fb7185', '#e879f9', '#4ade80'];

export function NewWorldForm({ onDone }: { onDone?: () => void }) {
  const newWorld = useApp((s) => s.newWorld);
  const [name, setName] = useState('My Network Sandbox');
  const [countryCode, setCountryCode] = useState('SK');
  const [cityIdx, setCityIdx] = useState(0);
  const [companyName, setCompanyName] = useState('My Telecom');
  const [shortName, setShortName] = useState('MyTel');
  const [color, setColor] = useState(COLORS[0]);
  const [companyType, setCompanyType] = useState<CompanyType>('mno');
  const [mvnoModel, setMvnoModel] = useState<'light' | 'full'>('light');
  const [creative, setCreative] = useState(true);
  const [starter, setStarter] = useState(true);
  const [mode, setMode] = useState<WorldMode>('sandbox');
  const [busy, setBusy] = useState(false);
  const country = getCountry(countryCode);
  const city = country.cities[Math.min(cityIdx, country.cities.length - 1)] ?? country.cities[0];

  const chooseCountry = (code: string) => {
    setCountryCode(code);
    setCityIdx(0);
    const c = getCountry(code);
    if (c.operators[0] && companyName === 'My Telecom') {
      /* keep custom name */
    }
    setStarter(true);
  };

  const submit = async () => {
    if (!name.trim() || !companyName.trim()) return;
    setBusy(true);
    try {
      await newWorld({
        name: name.trim(),
        countryCode,
        companyName: companyName.trim(),
        shortName: (shortName.trim() || companyName.trim()).slice(0, 12),
        color,
        companyType,
        creativeMode: creative,
        start: [city.lng, city.lat],
        starterSpectrum: starter,
        mvnoModel: companyType === 'mvno' ? mvnoModel : undefined,
        mode,
      });
      onDone?.();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2.5">
      <div className="grid grid-cols-2 gap-2">
        <Field label="World name"><TextInput value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="Country" hint={`${country.regulator} · population ${fmtNumber(country.population)}`}>
          <Select value={countryCode} onChange={(e) => chooseCountry(e.target.value)}>
            {COUNTRIES.map((c) => (
              <option key={c.code} value={c.code}>{c.flag} {c.name}</option>
            ))}
          </Select>
        </Field>
        <Field label="Starting city / area">
          <Select value={String(Math.min(cityIdx, country.cities.length - 1))} onChange={(e) => setCityIdx(Number(e.target.value))}>
            {country.cities.map((c, i) => (
              <option key={c.name} value={i}>{c.name} ({fmtNumber(c.population)})</option>
            ))}
          </Select>
        </Field>
        <Field label="Company type">
          <Select value={companyType} onChange={(e) => setCompanyType(e.target.value as CompanyType)}>
            <option value="mno">MNO — Mobile Network Operator</option>
            <option value="infra">Infrastructure Provider</option>
            <option value="mvno">MVNO — Mobile Virtual Operator</option>
          </Select>
        </Field>
        <Field label="Game mode" hint="Sandbox: free play. Turnaround: inherit a failing MNO with debt and legacy network. Career: structured 5-stage campaign with rewards.">
          <Select value={mode} onChange={(e) => setMode(e.target.value as WorldMode)}>
            <option value="sandbox">Sandbox — Free play, no objectives</option>
            <option value="turnaround">Failing MNO turnaround — Fix a distressed operator</option>
            <option value="career">Career campaign — Structured progression with rewards</option>
          </Select>
        </Field>
        <Field label="Company name"><TextInput value={companyName} onChange={(e) => setCompanyName(e.target.value)} placeholder="e.g. samtels" /></Field>
        <Field label="Short name / brand"><TextInput value={shortName} onChange={(e) => setShortName(e.target.value)} /></Field>
      </div>
      {companyType === 'mvno' && (
        <Field label="MVNO model" hint="Light: brand, tariffs and SIMs only, using the host core. Full: you can also deploy your own EPC/5G core and IMS for your subscribers.">
          <Select value={mvnoModel} onChange={(e) => setMvnoModel(e.target.value as 'light' | 'full')}>
            <option value="light">Light MVNO (reseller + host network)</option>
            <option value="full">Full MVNO (own core capability)</option>
          </Select>
        </Field>
      )}
      <div>
        <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">Brand colour</div>
        <div className="flex flex-wrap gap-1.5">
          {COLORS.map((c) => (
            <button key={c} onClick={() => setColor(c)} className={`h-6 w-6 rounded-full border-2 ${color === c ? 'border-white' : 'border-transparent'}`} style={{ background: c }} title={c} />
          ))}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-1">
        <Toggle
          checked={creative}
          onChange={mode === 'sandbox' ? setCreative : () => {}}
          label="Creative mode"
          hint={mode === 'sandbox' ? 'Unlimited funds; costs are still recorded.' : 'Fixed per mode (turnaround/career use real finances)'}
          
        />
        {companyType === 'mno' && mode === 'sandbox' && (
          <Toggle checked={starter} onChange={setStarter} label="Starter spectrum" hint="Small experimental allocations (e.g. LTE B3) to begin with." />
        )}
        {mode !== 'sandbox' && companyType === 'mno' && (
          <Toggle checked={false} onChange={() => {}} label="Starter spectrum" hint="Not available in this mode — you get a prebuilt network" />
        )}
      </div>
      <Note tone="info">
        {mode === 'turnaround' && 'Turnaround: you inherit a failing MNO with a legacy 2G/3G/4G network, significant debt, low satisfaction and falling subscribers. No creative mode — you must fix the business and hit restructuring targets to earn the bonus.'}
        {mode === 'career' && 'Career: structured 5-stage campaign. Complete objectives (coverage, subscribers, profit, 5G, market share) to claim cash rewards and advance. Real finances — no creative mode.'}
        {mode === 'sandbox' && companyType === 'mno' && 'You start with a small core configuration depending on the starter spectrum, a headquarters core PoP and a cash balance (unlimited in creative mode). Build sites, buy spectrum, deploy cells.'}
        {mode === 'sandbox' && companyType === 'infra' && 'You build and own towers, rooftops, backhaul links and shared sites. You earn lease income from operators; you do not operate a public radio network.'}
        {mode === 'sandbox' && companyType === 'mvno' && 'You sell tariffs under your brand using a host MNO\u2019s radio network. Sign an MVNO wholesale agreement in the Operators panel. You do not own radio sites.'}
      </Note>
      <Btn tone="primary" className="w-full" disabled={busy || !name.trim() || !companyName.trim()} onClick={() => void submit()}>
        {busy ? 'Creating world…' : `Create world in ${country.name}`}
      </Btn>
    </div>
  );
}

export default function WorldModal() {
  const worlds = useApp((s) => s.worlds);
  const world = useApp((s) => s.world);
  const openModal = useApp((s) => s.openModal);
  const loadWorld = useApp((s) => s.loadWorld);
  const deleteWorld = useApp((s) => s.deleteWorld);
  const renameWorld = useApp((s) => s.renameWorld);
  const exportWorld = useApp((s) => s.exportWorld);
  const importWorld = useApp((s) => s.importWorld);
  const closeWorld = useApp((s) => s.closeWorld);
  const saveNow = useApp((s) => s.saveNow);
  const [tab, setTab] = useState<'new' | 'saved'>('new');
  const [importMsg, setImportMsg] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const sorted = useMemo(() => [...worlds].sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0)), [worlds]);

  const onFile = async (f: File | null) => {
    if (!f) return;
    setImportMsg(null);
    try {
      const text = await f.text();
      const res = await importWorld(text);
      setImportMsg(res.ok ? 'Import successful.' : res.error ?? 'Import failed');
    } catch (e) {
      setImportMsg(`Could not read file: ${e instanceof Error ? e.message : String(e)}`);
    }
    if (fileRef.current) fileRef.current.value = '';
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm" onClick={() => openModal('none')}>
      <div className="cn-scroll max-h-[88vh] w-full max-w-[620px] overflow-y-auto rounded-xl border border-slate-700 bg-[#0b1524] p-4 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-100">Worlds</h2>
          <Btn tone="ghost" onClick={() => openModal('none')}>✕ Close</Btn>
        </div>
        <div className="mb-3 flex gap-1.5">
          <Btn tone={tab === 'new' ? 'primary' : 'default'} onClick={() => setTab('new')}>✚ New world</Btn>
          <Btn tone={tab === 'saved' ? 'primary' : 'default'} onClick={() => setTab('saved')}>Saved worlds ({worlds.length})</Btn>
        </div>

        {tab === 'new' ? (
          <NewWorldForm onDone={() => openModal('none')} />
        ) : (
          <div className="space-y-2">
            {world && (
              <div className="flex flex-wrap gap-1.5">
                <Btn tone="primary" onClick={() => void saveNow()}>Save current world</Btn>
                <Btn onClick={() => exportWorld()}>Export current world (JSON)</Btn>
                <Btn tone="danger" onClick={() => { if (confirm('Close the current world? Autosave keeps it in saved worlds.')) closeWorld(); }}>Close current world</Btn>
              </div>
            )}
            <div className="flex items-center gap-2">
              <input ref={fileRef} type="file" accept=".json,application/json" className="hidden" onChange={(e) => void onFile(e.target.files?.[0] ?? null)} />
              <Btn onClick={() => fileRef.current?.click()}>Import world from JSON…</Btn>
              {importMsg && <span className={`text-[11px] ${importMsg === 'Import successful.' ? 'text-emerald-300' : 'text-red-300'}`}>{importMsg}</span>}
            </div>
            {sorted.length === 0 ? (
              <Note tone="info">No saved worlds yet. Create one in the “New world” tab.</Note>
            ) : (
              <div className="space-y-1.5">
                {sorted.map((w) => {
                  const isCur = world?.id === w.id;
                  const c = getCountry(w.countryCode);
                  return (
                    <div key={w.id} className={`rounded-lg border px-2.5 py-2 ${isCur ? 'border-cyan-600/60 bg-cyan-500/5' : 'border-slate-800 bg-slate-950/40'}`}>
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-xs font-medium text-slate-100">{w.name}</span>
                            {isCur && <Badge tone="accent">loaded</Badge>}
                          </div>
                          <div className="mt-0.5 text-[10px] text-slate-500 cn-num">
                            {c.flag} {c.name} · {w.companyName ?? '—'} · updated {new Date(w.updatedAt ?? Date.now()).toLocaleString()}
                          </div>
                        </div>
                        <div className="flex shrink-0 flex-wrap justify-end gap-1">
                          {!isCur && <Btn tone="primary" onClick={() => void loadWorld(w.id)}>Load</Btn>}
                          <Btn
                            onClick={() => {
                              const nn = prompt('Rename world', w.name);
                              if (nn && nn.trim()) void renameWorld(w.id, nn.trim());
                            }}
                          >
                            Rename
                          </Btn>
                          <Btn tone="danger" onClick={() => { if (confirm(`Delete world "${w.name}" and its stored buildings? This cannot be undone.`)) void deleteWorld(w.id); }}>
                            Delete
                          </Btn>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            <Note tone="info">
              Worlds are stored locally in IndexedDB, including sites, cells, spectrum, backhaul, agreements, operators, history, settings and the persistent building store (footprints + heights + manual overrides). JSON export contains the same data and is validated on import.
            </Note>
            <KV k="Storage" v="IndexedDB: cellnet-sandbox (worlds, buildings)" />
          </div>
        )}
      </div>
    </div>
  );
}
