import { useApp, type PanelId } from '../store/appStore';

const ITEMS: { id: PanelId; label: string; glyph: string; hint: string; group: string }[] = [
  { id: 'overview', label: 'Overview', glyph: '◉', hint: 'World and network summary', group: 'Network' },
  { id: 'infrastructure', label: 'Infrastructure', glyph: '▲', hint: 'Sites and cells', group: 'Network' },
  { id: 'construction', label: 'Construction', glyph: '✚', hint: 'Build sites and deploy cells', group: 'Network' },
  { id: 'technologies', label: 'Network tech', glyph: '⌁', hint: '2G/3G/4G/5G cores and coverage', group: 'Network' },
  { id: 'research', label: 'Research', glyph: '🔬', hint: 'Technology research tree: radio, core and operations projects', group: 'Network' },
  { id: 'backhaul', label: 'Backhaul', glyph: '⇄', hint: 'Fibre, microwave, satellite', group: 'Network' },
  { id: 'spectrum', label: 'Spectrum', glyph: '≋', hint: 'Licenses and auction pool', group: 'Network' },
  { id: 'auctions', label: 'Auctions', glyph: '⚖', hint: 'Spectrum auctions and license ownership', group: 'Network' },
  { id: 'operators', label: 'Operators', glyph: '⚑', hint: 'Companies, AI strategies and sharing agreements', group: 'Market' },
  { id: 'partners', label: 'Contracts', glyph: '🤝', hint: 'B2B partnership contracts: rail, airports, venues, enterprises', group: 'Market' },
  { id: 'subscribers', label: 'Subscribers', glyph: '☺', hint: 'Tariffs and plans', group: 'Market' },
  { id: 'customers', label: 'Customers', glyph: '◍', hint: 'Population, segments, market share, churn, traffic and reactions', group: 'Market' },
  { id: 'branding', label: 'Branding', glyph: '🏷', hint: 'Marketing names for 3G, 4G, 5G NSA and 5G SA', group: 'Market' },
  { id: 'fixedbroadband', label: 'Fixed BB', glyph: '🏠', hint: 'Fixed wireless & fiber deployment', group: 'Market' },
  { id: 'mobileapp', label: 'Mobile App', glyph: '📱', hint: 'Build your operator mobile app', group: 'Market' },
  { id: 'advertising', label: 'Advertising', glyph: '📢', hint: 'Run marketing campaigns', group: 'Market' },
  { id: 'roaming', label: 'Roaming', glyph: '✈', hint: 'EU Roam Like at Home zone and worldwide partner deals', group: 'Market' },
  { id: 'economy', label: 'Economy', glyph: '€', hint: 'Profit and loss', group: 'Business' },
  { id: 'analytics', label: 'Analytics', glyph: '▥', hint: 'KPIs, charts, monitoring', group: 'Business' },
  { id: 'career', label: 'Career', glyph: '★', hint: 'Campaign progression and turnaround status', group: 'Business' },
  { id: 'stats', label: 'Stats', glyph: '⧉', hint: 'All statistics, tech and spectrum — copy to clipboard', group: 'Business' },
];

export default function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const active = useApp((s) => s.activePanel);
  const setPanel = useApp((s) => s.setPanel);
  const world = useApp((s) => s.world);
  const revision = useApp((s) => s.revision);
  const openModal = useApp((s) => s.openModal);
  void revision;
  const player = world?.operators.find((o) => o.id === world.companyId);
  const hasCareer = world?.mode === 'career' || world?.mode === 'turnaround';
  const careerCanClaim = world?.mode === 'career' ? (world.career?.stage ?? 0) < 5 : world?.mode === 'turnaround' ? !world.turnaround?.completed && (world.turnaround?.reward ?? 0) > 0 : false;
  const fixedBbCount = world?.operators.find((o) => o.id === world.companyId)?.fixedDeployments ? Object.keys(world.operators.find((o) => o.id === world.companyId)!.fixedDeployments!).length : 0;
  const hasMobileApp = !!player?.mobileApp;
  const researchActive = !!world?.research?.operators?.[world.companyId]?.activeId;
  const activeContracts = world?.partners?.contracts.filter((c) => c.operatorId === world.companyId && c.status === 'active').length ?? 0;
  const adCampaignCount = player?.adCampaigns?.filter((c: any) => c.active).length ?? 0;
  const badge: Partial<Record<PanelId, number | boolean>> = {
    infrastructure: world?.sites.filter((s) => s.ownerId === world.companyId).length ?? 0,
    spectrum: world?.licenses.filter((l) => l.operatorId === world.companyId).length ?? 0,
    backhaul: world?.backhaul.filter((l) => l.ownerId === world.companyId).length ?? 0,
    operators: world?.agreements.filter((a) => a.active && (a.hostId === world.companyId || a.tenantId === world.companyId)).length ?? 0,
    roaming: (world?.roaming?.partnerDeals.filter((d) => d.operatorId === world.companyId && d.active && d.status === 'active').length ?? 0) + (world?.roaming?.zoneMembers?.[world.companyId] ? 1 : 0),
    auctions: world?.auctions.filter((a) => a.status !== 'ended').length ?? 0,
    career: careerCanClaim ? 1 : 0,
    fixedbroadband: fixedBbCount > 0 ? fixedBbCount : 0,
    mobileapp: hasMobileApp ? 1 : 0,
    advertising: adCampaignCount > 0 ? adCampaignCount : 0,
    research: researchActive ? 1 : 0,
    partners: activeContracts > 0 ? activeContracts : 0,
  };
  let lastGroup = '';
  return (
    <nav className="flex w-[58px] shrink-0 flex-col border-r border-slate-800/70 bg-[#060b17]/90 backdrop-blur-xl lg:w-[208px]">
      <div className="hidden items-center gap-2 border-b border-slate-800/60 px-3.5 py-3 lg:flex">
        <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-cyan-400 to-indigo-500 text-sm font-black text-slate-950 shadow-[0_0_20px_rgba(34,211,238,0.35)]">C</span>
        <div className="min-w-0">
          <div className="truncate text-[12px] font-bold tracking-tight cn-title-gradient">CellNet Sandbox</div>
          <div className="text-[9px] uppercase tracking-[0.18em] text-slate-500">Network studio</div>
        </div>
      </div>
      <div className="cn-scroll flex-1 py-2">
        {ITEMS.map((it) => {
          const on = active === it.id;
          const showGroup = it.group !== lastGroup;
          lastGroup = it.group;
          return (
            <div key={it.id}>
              {showGroup && <div className="hidden px-4 pb-1 pt-2.5 text-[9px] font-semibold uppercase tracking-[0.16em] text-slate-600 lg:block">{it.group}</div>}
              <button
                onClick={() => { setPanel(it.id); onNavigate?.(); }}
                title={`${it.label} — ${it.hint}`}
                className={`group mx-1.5 mb-0.5 flex w-[calc(100%-12px)] items-center gap-2.5 rounded-lg px-1.5 py-1.5 text-left transition lg:px-2.5 ${
                  on ? 'cn-nav-active text-cyan-100' : 'text-slate-400 hover:bg-slate-800/40 hover:text-slate-100'
                }`}
              >
                <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[13px] transition ${on ? 'bg-cyan-500/20 text-cyan-200' : 'bg-slate-900/60 text-slate-500 group-hover:text-slate-200'}`}>{it.glyph}</span>
                <span className="hidden min-w-0 flex-1 truncate text-[12px] font-medium lg:inline">{it.label}</span>
                {badge[it.id] !== undefined && badge[it.id] && (
                  <span className={`hidden rounded-full px-1.5 py-0.5 text-[9px] font-semibold cn-num lg:inline ${on ? 'bg-cyan-500/25 text-cyan-100' : 'bg-slate-800/80 text-slate-400'}`}>
                    {typeof badge[it.id] === 'number' ? badge[it.id] : '★'}
                  </span>
                )}
              </button>
            </div>
          );
        })}
        {hasCareer && (
          <button
            onClick={() => { setPanel('career'); onNavigate?.(); }}
            className="mx-1.5 mt-1 hidden w-[calc(100%-12px)] rounded-lg border border-amber-700/50 bg-amber-500/10 px-2.5 py-1.5 text-left text-[11px] font-medium text-amber-200 hover:bg-amber-500/15 lg:block"
          >
            {world?.mode === 'turnaround' ? '⚠ Turnaround mode' : '★ Career campaign'}
          </button>
        )}
      </div>
      <div className="border-t border-slate-800/60 p-1.5">
        <button
          onClick={() => openModal('settings')}
          className="flex w-full items-center gap-2.5 rounded-lg px-1.5 py-1.5 text-left text-slate-400 transition hover:bg-slate-800/40 hover:text-slate-100 lg:px-2.5"
          title="Settings: graphics quality, advisor helper, sandbox modes"
        >
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-slate-900/60 text-[13px]">⚙</span>
          <span className="hidden text-[12px] font-medium lg:inline">Settings</span>
        </button>
        <div className="hidden px-2.5 pb-1 pt-1.5 lg:block">
          <div className="truncate text-[11px] font-semibold text-slate-200">{player?.name}</div>
          <div className="text-[9px] uppercase tracking-[0.14em] text-slate-500">
            {player?.type === 'mno' ? 'MNO' : player?.type === 'infra' ? 'Infra provider' : 'MVNO'} · {world?.countryCode}
          </div>
        </div>
      </div>
    </nav>
  );
}
