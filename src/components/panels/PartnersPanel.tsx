import { useApp } from '../../store/appStore';
import {
  SECTOR_META, activeContractMonthlyRevenue, ensurePartners, hasCityPresence,
} from '../../sim/partners';
import { fmtMoney } from '../../sim/geo';
import { Panel, Card, Stat, Btn, Badge, Note, Empty } from '../ui';

export default function PartnersPanel() {
  const world = useApp((s) => s.world);
  const revision = useApp((s) => s.revision);
  const sign = useApp((s) => s.signContractAction);
  const cancel = useApp((s) => s.cancelContractAction);
  const setPanel = useApp((s) => s.setPanel);
  void revision;
  if (!world) return null;
  const player = world.operators.find((o) => o.id === world.companyId);
  if (!player) return null;

  const ps = ensurePartners(world);
  const openOffers = ps.offers.filter((o) => !o.signed && world.date < o.expiresAt).sort((a, b) => b.monthlyFee - a.monthlyFee);
  const active = ps.contracts.filter((c) => c.operatorId === player.id && c.status === 'active');
  const history = ps.contracts.filter((c) => c.operatorId === player.id && c.status !== 'active').slice(0, 8);
  const monthly = activeContractMonthlyRevenue(world, player.id);
  const lastRevenue = player.lastReport?.revenueBreakdown?.contracts ?? 0;
  const canSell = player.type !== 'infra';

  return (
    <Panel
      title="Partners & contracts"
      subtitle="Business-to-business connectivity contracts: rail, airports, venues, enterprises, transport and municipalities pay a monthly fee for service on your network."
    >
      <div className="grid grid-cols-2 gap-2">
        <Stat label="Active contracts" value={active.length} sub="recurring monthly revenue" tone={active.length ? 'good' : 'default'} />
        <Stat label="Contracted revenue" value={`${fmtMoney(monthly)}/mo`} sub="sum of active monthly fees" tone={monthly > 0 ? 'good' : 'default'} />
        <Stat label="Contract revenue (last month)" value={fmtMoney(lastRevenue)} sub="booked under revenue → contracts" />
        <Stat label="Open offers" value={openOffers.length} sub="refreshed automatically" />
      </div>

      {!canSell && <Note tone="warn">Infrastructure providers build and lease infrastructure. They cannot sell retail connectivity contracts.</Note>}

      <Card title={`Active contracts (${active.length})`}>
        {active.length === 0 ? (
          <Empty>No active contracts yet. Sign an offer below to add recurring revenue.</Empty>
        ) : (
          <div className="space-y-1.5">
            {active.map((c) => {
              const meta = SECTOR_META[c.sector];
              return (
                <div key={c.id} className="rounded-lg border border-emerald-900/50 bg-emerald-950/15 p-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span>{meta.glyph}</span>
                        <span className="text-[11px] font-medium text-slate-100">{c.clientName}</span>
                        <Badge tone="good">Active</Badge>
                      </div>
                      <div className="mt-1 text-[10px] text-slate-400">
                        <span className="cn-num text-emerald-300">{fmtMoney(c.monthlyFee)}/mo</span> · {c.monthsLeft}/{c.monthsTotal} months left · service cost {Math.round(c.serviceCostPct * 100)}%
                      </div>
                    </div>
                    <Btn tone="danger" onClick={() => cancel(c.id)} title="Cancel this contract (one month fee termination penalty)">Cancel</Btn>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      <Card title={`Contract offers (${openOffers.length})`}>
        {openOffers.length === 0 ? (
          <Empty>No open offers right now. New offers arrive each month.</Empty>
        ) : (
          <div className="space-y-2">
            {openOffers.map((o) => {
              const meta = SECTOR_META[o.sector];
              const present = hasCityPresence(world, player.id, o.lat, o.lng);
              const canSign = canSell && present;
              return (
                <div key={o.id} className="rounded-lg border border-slate-800 bg-slate-950/40 p-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span>{meta.glyph}</span>
                        <span className="text-[11px] font-medium text-slate-100">{o.clientName}</span>
                        <Badge tone="accent">{meta.label}</Badge>
                      </div>
                      <div className="mt-1 grid grid-cols-2 gap-x-3 gap-y-0.5 text-[10px] text-slate-400">
                        <span>Fee <span className="cn-num text-emerald-300">{fmtMoney(o.monthlyFee)}/mo</span></span>
                        <span>Setup <span className="cn-num text-slate-200">{fmtMoney(o.setupCost)}</span></span>
                        <span>Term <span className="cn-num text-slate-200">{o.durationMonths} months</span></span>
                        <span>Service cost <span className="cn-num text-slate-200">{Math.round(o.serviceCostPct * 100)}%</span></span>
                      </div>
                      <div className="mt-1 text-[10px] text-slate-500">
                        Requirement: <span className={present ? 'text-emerald-300' : 'text-amber-300'}>{o.requirement} {present ? '✓ covered' : '✗ no active cell within 35 km'}</span>
                      </div>
                    </div>
                    <Btn
                      tone={canSign ? 'primary' : 'ghost'}
                      disabled={!canSign}
                      onClick={() => sign(o.id)}
                      title={!canSell ? 'Infrastructure providers cannot sell contracts' : !present ? `Build an active cell within 35 km of ${o.cityName} first` : `Sign for ${fmtMoney(o.setupCost)} setup and ${fmtMoney(o.monthlyFee)}/month`}
                    >
                      Sign
                    </Btn>
                  </div>
                </div>
              );
            })}
          </div>
        )}
        <p className="mt-1.5 text-[10px] leading-snug text-slate-500">
          Each monthly close books the monthly fee as revenue and {`fee × service cost %`} as variable operations cost. Completed contracts pay out for their full term.
        </p>
      </Card>

      {history.length > 0 && (
        <Card title="Past contracts">
          <div className="space-y-1">
            {history.map((c) => (
              <div key={c.id} className="flex items-center justify-between gap-2 rounded border border-slate-800 bg-slate-950/30 px-2 py-1 text-[10px]">
                <span className="min-w-0 truncate text-slate-300">{SECTOR_META[c.sector].glyph} {c.clientName}</span>
                <Badge tone={c.status === 'completed' ? 'good' : 'muted'}>{c.status}</Badge>
              </div>
            ))}
          </div>
        </Card>
      )}

      <Note tone="info">
        Rail operators use trackside and onboard 5G/Wi-Fi service. Airports, arenas and industrial parks need high capacity; buses and municipalities need wide coverage. New offers refresh every month, and your AI competitors earn contract revenue too.
      </Note>
      <div className="grid grid-cols-2 gap-1.5">
        <Btn tone="primary" onClick={() => setPanel('construction')}>✚ Build coverage</Btn>
        <Btn onClick={() => setPanel('customers')}>◍ Find demand</Btn>
      </div>
    </Panel>
  );
}
