import { useApp } from '../../store/appStore';
import { coreSummary } from '../../sim/core';
import { cellTheoreticalPeakMbps } from '../../sim/radio';
import { fmtMbps } from '../../sim/geo';
import { RESEARCH_PROJECTS, formatResearchEffects, getResearch, researchEffectsFor } from '../../sim/research';
import { techMarketingName } from '../../sim/marketing';
import { Panel, Card, Btn, Note, Badge, KV, Stat } from '../ui';

const CORE_ITEMS: { field: 'gsm' | 'umts' | 'epc' | 'fiveGC' | 'ims'; title: string; sub: string; cost: number }[] = [
  { field: 'gsm', title: '2G core (CS + PS)', sub: 'Circuit-switched voice, SMS, GPRS/EDGE packet core.', cost: 4e6 },
  { field: 'umts', title: '3G core', sub: 'UMTS circuit + packet core, HSPA data.', cost: 6e6 },
  { field: 'epc', title: '4G EPC', sub: 'MME, SGW, PGW (conceptual). Needed for LTE and 5G NSA.', cost: 10e6 },
  { field: 'fiveGC', title: '5G Core', sub: 'AMF, SMF, UPF (conceptual). Needed for 5G SA and VoNR.', cost: 15e6 },
  { field: 'ims', title: 'IMS', sub: 'VoLTE and VoNR voice over IP. Without IMS, LTE uses CS fallback where 2G/3G exists.', cost: 7e6 },
];

const TECH_ROWS: { t: string; mkt?: 'umts' | 'lte' | 'nrNsa' | 'nrSa'; desc: string; req: string; caps: string }[] = [
  { t: '2G', desc: 'GSM, GPRS, EDGE', req: '2G core · GSM band license (0.2 MHz channel)', caps: 'Voice/SMS; GPRS/EDGE data up to a few hundred kbps.' },
  { t: '3G', mkt: 'umts', desc: 'UMTS / WCDMA, HSPA, HSPA+', req: '3G core · UMTS band license (5 MHz channel)', caps: 'CS voice; HSPA+ data with 64QAM and 2-layer MIMO.' },
  { t: '4G', mkt: 'lte', desc: 'LTE, LTE-Advanced, LTE-Advanced Pro', req: '4G EPC · LTE band license', caps: 'Up to 20 MHz per carrier, MIMO up to 8 layers, 256QAM, carrier aggregation.' },
  { t: '5G NSA', mkt: 'nrNsa', desc: '5G NR non-standalone', req: 'EPC · active LTE anchor cell at the same site · NR license', caps: 'NR carrier aggregated on an LTE anchor (EN-DC simplified).' },
  { t: '5G SA', mkt: 'nrSa', desc: '5G NR standalone', req: '5G Core · NR license', caps: 'NR primary carrier, 5G Core PDU session, VoNR with IMS, massive MIMO beamforming.' },
];

export default function TechPanel() {
  const world = useApp((s) => s.world);
  const revision = useApp((s) => s.revision);
  const deployCore = useApp((s) => s.deployCoreAction);
  const setPanel = useApp((s) => s.setPanel);
  if (!world) return null;
  const player = world.operators.find((o) => o.id === world.companyId)!;
  const myCells = world.cells.filter((c) => c.operatorId === player.id);
  const byTech = { gsm: 0, umts: 0, lte: 0, nr: 0 } as Record<string, number>;
  for (const c of myCells) byTech[c.tech]++;
  const canDeployCore = player.type === 'mno' || (player.type === 'mvno' && player.mvnoModel === 'full');
  const techPeak = myCells.length ? Math.max(...myCells.map(cellTheoreticalPeakMbps)) : 0;
  const rs = getResearch(world, player.id);
  const resEff = formatResearchEffects(researchEffectsFor(world, player.id));
  const marketingLabel = (r: (typeof TECH_ROWS)[number]) => {
    if (r.mkt === 'nrNsa') return techMarketingName(world, 'nr', 'nsa');
    if (r.mkt === 'nrSa') return techMarketingName(world, 'nr', 'sa');
    if (r.mkt) return techMarketingName(world, r.mkt);
    return r.t;
  };

  return (
    <Panel title="Network technologies" subtitle="Core functions and 2G/3G/4G/5G prerequisites. Radio configuration is done per cell in Construction.">
      <Card title="Your core network" right={<Badge tone="accent">{player.type === 'mno' ? 'MNO' : player.type === 'mvno' ? 'MVNO' : 'Infra'}</Badge>}>
        <KV k="Deployed" v={coreSummary(player.core)} />
        {player.type === 'mvno' && player.mvnoModel === 'light' && (
          <Note tone="info">Light MVNO: you rely fully on your host MNO’s core. Voice (VoLTE/VoNR) and data services follow the host network.</Note>
        )}
        {player.type === 'infra' && <Note tone="warn">Infrastructure providers do not operate a core network in this simulation.</Note>}
        {canDeployCore && (
          <div className="mt-2 space-y-1.5">
            {CORE_ITEMS.map((it) => {
              if (player.type === 'mvno' && (it.field === 'gsm' || it.field === 'umts')) return null;
              const owned = player.core[it.field];
              return (
                <div key={it.field} className="flex items-center gap-2 rounded-md border border-slate-800 bg-slate-950/40 px-2 py-1.5">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 text-xs text-slate-200">
                      <span>{it.title}</span>
                      {owned ? <Badge tone="good">Active</Badge> : <Badge tone="muted">Not deployed</Badge>}
                    </div>
                    <div className="text-[10px] leading-snug text-slate-500">{it.sub}</div>
                  </div>
                  <Btn
                    tone={owned ? 'ghost' : 'primary'}
                    disabled={owned}
                    onClick={() => deployCore(it.field)}
                    title={owned ? 'Already deployed' : `Deploy for ${world.settings.creativeMode ? 'free in creative mode' : '€' + it.cost.toLocaleString()}`}
                  >
                    {owned ? '—' : world.settings.creativeMode ? 'Deploy' : `Deploy €${(it.cost / 1e6).toFixed(0)}M`}
                  </Btn>
                </div>
              );
            })}
            <p className="text-[10px] leading-snug text-slate-500">EPC/5G Core are simplified gameplay models of MME/SGW/PGW and AMF/SMF/UPF — not deployable telecom software.</p>
          </div>
        )}
      </Card>

      <div className="grid grid-cols-2 gap-2">
        <Stat label="2G cells" value={byTech.gsm} sub="GSM / GPRS / EDGE" />
        <Stat label={`${techMarketingName(world, 'umts')} cells`} value={byTech.umts} sub="UMTS / HSPA+ (3G)" />
        <Stat label={`${techMarketingName(world, 'lte')} cells`} value={byTech.lte} sub="LTE / LTE-A Pro (4G)" />
        <Stat label={`${techMarketingName(world, 'nr', 'sa')} / ${techMarketingName(world, 'nr', 'nsa')} cells`} value={byTech.nr} sub={`${myCells.filter((c) => c.tech === 'nr' && c.nrMode === 'sa').length} SA · ${myCells.filter((c) => c.tech === 'nr' && c.nrMode !== 'sa').length} NSA`} />
      </div>
      <Card title="Your network capability">
        <KV k="Cells deployed" v={myCells.length} />
        <KV k="Best theoretical sector peak" v={myCells.length ? fmtMbps(techPeak) : '—'} tone="accent" />
        <KV k="5G SA ready" v={player.core.fiveGC ? 'yes (5G Core active)' : 'no — deploy 5G Core'} tone={player.core.fiveGC ? 'good' : 'warn'} />
        <KV k="VoLTE / VoNR ready" v={player.core.ims ? 'yes (IMS active)' : 'no — voice uses CS fallback / EPS fallback'} tone={player.core.ims ? 'good' : 'warn'} />
        <KV k="Research projects" v={`${rs.completed.length}/${RESEARCH_PROJECTS.length} done`} tone={rs.completed.length ? 'good' : 'default'} />
        <KV k="Research bonuses" v={resEff.length ? resEff.join(' · ') : 'none yet'} />
      </Card>

      <Card title="Technology reference (modeled behaviour)">
        <div className="space-y-2">
          {TECH_ROWS.map((r) => (
            <div key={r.t} className="rounded-xl border border-slate-800/80 bg-slate-950/40 p-2">
              <div className="flex items-center gap-1.5">
                <Badge tone="accent">{marketingLabel(r)}</Badge>
                {marketingLabel(r) !== r.t && <span className="text-[9px] text-slate-500">{r.t}</span>}
                <span className="text-[11px] font-medium text-slate-200">{r.desc}</span>
              </div>
              <div className="mt-1 text-[10px] leading-snug text-slate-400"><span className="text-slate-500">Requires:</span> {r.req}</div>
              <div className="mt-0.5 text-[10px] leading-snug text-slate-400"><span className="text-slate-500">Modeled:</span> {r.caps}</div>
            </div>
          ))}
        </div>
      </Card>

      <Note tone="info">
        5G NSA is modelled as an NR carrier aggregated on an LTE anchor cell (EPC). 5G SA uses the 5G Core. Voice: VoLTE/VoNR need IMS; otherwise LTE falls back to CS (2G/3G) or 5G SA falls back to EPS/LTE.
      </Note>
      <div className="grid grid-cols-2 gap-1.5">
        <Btn tone="primary" onClick={() => setPanel('construction')}>Go to Construction → deploy cells</Btn>
        <Btn onClick={() => setPanel('research')}>🔬 Open Research tree</Btn>
      </div>
      <div className="hidden">{revision}</div>
    </Panel>
  );
}
