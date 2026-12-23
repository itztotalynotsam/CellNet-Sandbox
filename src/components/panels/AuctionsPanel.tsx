import { useState } from 'react';
import { useApp } from '../../store/appStore';
import { getBand } from '../../data/bands';
import { fmtMoney, fmtNumber } from '../../sim/geo';
import { minNextBid, totalBandwidth, licenseMarketValue } from '../../sim/auctions';
import { licenseActive } from '../../sim/spectrum';
import { formatSimDate } from '../TopBar';
import { Panel, Card, Btn, Field, NumInput, Note, Badge, Empty, KV, Stat } from '../ui';
import type { Auction, AuctionLot } from '../../sim/types';

function techBadge(tech: string) {
  return tech === 'gsm' ? '2G' : tech === 'umts' ? '3G' : tech === 'lte' ? '4G' : '5G';
}

function LotRow({ auction, lot }: { auction: Auction; lot: AuctionLot }) {
  const world = useApp((s) => s.world)!;
  const bid = useApp((s) => s.bidAuctionAction);
  const [custom, setCustom] = useState('');
  const band = getBand(lot.bandId);
  const leader = lot.leaderId ? world.operators.find((o) => o.id === lot.leaderId) : null;
  const player = world.operators.find((o) => o.id === world.companyId);
  const isLeading = lot.leaderId === world.companyId;
  const next = minNextBid(lot);
  const running = auction.status === 'running' && lot.status === 'open';
  const canBid = running && !isLeading && player?.type === 'mno';
  const customNum = parseFloat(custom);
  const recent = lot.bids.slice(-4).reverse();
  return (
    <div className="rounded-md border border-slate-800 bg-slate-950/40 p-2">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <Badge tone="accent">{techBadge(lot.tech)}</Badge>
            <span className="truncate text-xs font-medium text-slate-100">{band?.name ?? lot.bandId}</span>
            <span className="cn-num text-[11px] text-slate-400">{lot.bandwidthMHz} MHz</span>
            {lot.frontier && <Badge tone="warn">non-standard band</Badge>}
          </div>
          <div className="mt-0.5 text-[10px] text-slate-500">
            {band?.ref} · {band?.duplex} {band?.fr ? `· ${band.fr}` : ''} · licence {lot.durationYears} years · {lot.region || 'nationwide'}
          </div>
          {lot.frontier && lot.frontierNote && (
            <div className="mt-0.5 text-[10px] leading-snug text-amber-300/80">{lot.frontierNote}</div>
          )}
        </div>
        <div className="shrink-0 text-right">
          <div className="text-[10px] uppercase tracking-wider text-slate-500">Reserve</div>
          <div className="cn-num text-[11px] text-slate-300">{fmtMoney(lot.reservePrice)}</div>
        </div>
      </div>
      <div className="mt-1.5 grid grid-cols-3 gap-1.5 text-[11px]">
        <div>
          <div className="text-[10px] uppercase tracking-wider text-slate-500">Current bid</div>
          <div className="cn-num text-slate-100">{lot.currentBid > 0 ? fmtMoney(lot.currentBid) : '—'}</div>
        </div>
        <div>
          <div className="text-[10px] uppercase tracking-wider text-slate-500">Leader</div>
          <div className="truncate">
            {leader ? (
              <span className="inline-flex items-center gap-1 text-slate-200">
                <span className="inline-block h-1.5 w-1.5 rounded-full" style={{ background: leader.color }} />
                {leader.shortName}{isLeading ? ' (you)' : ''}
              </span>
            ) : (
              <span className="text-slate-500">no bids</span>
            )}
          </div>
        </div>
        <div>
          <div className="text-[10px] uppercase tracking-wider text-slate-500">{lot.status === 'open' ? 'Min. next bid' : 'Result'}</div>
          <div className="cn-num text-slate-300">
            {lot.status === 'sold' ? <Badge tone="good">sold</Badge> : lot.status === 'unsold' ? <Badge tone="muted">unsold</Badge> : fmtMoney(next)}
          </div>
        </div>
      </div>
      {lot.status === 'open' && (
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          <Btn
            tone="primary"
            disabled={!canBid}
            onClick={() => bid(auction.id, lot.id)}
            title={isLeading ? 'You are already the highest bidder' : auction.status !== 'running' ? 'Auction is not running' : 'Bid the minimum next price'}
          >
            {isLeading ? 'You are leading' : `Bid ${fmtMoney(next)}`}
          </Btn>
          <div className="flex items-center gap-1">
            <div className="w-[110px]">
              <NumInput value={Number.isFinite(customNum) ? customNum : 0} min={next} step={100000} onChange={(v) => setCustom(String(v))} />
            </div>
            <Btn disabled={!canBid || !(customNum >= next)} onClick={() => { bid(auction.id, lot.id, customNum); setCustom(''); }}>
              Custom bid
            </Btn>
          </div>
        </div>
      )}
      {recent.length > 0 && (
        <div className="mt-1.5 space-y-0.5 border-t border-slate-800/70 pt-1 text-[10px] text-slate-500">
          {recent.map((b, i) => {
            const op = world.operators.find((o) => o.id === b.operatorId);
            return (
              <div key={i} className="flex items-center justify-between gap-2">
                <span className="truncate">R{b.round} · {op?.shortName ?? b.operatorId}{b.operatorId === world.companyId ? ' (you)' : ''}</span>
                <span className="cn-num shrink-0 text-slate-400">{fmtMoney(b.amount)}</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function AuctionCard({ auction }: { auction: Auction }) {
  const [openHistory, setOpenHistory] = useState(auction.status !== 'ended');
  const sold = auction.lots.filter((l) => l.status === 'sold');
  const total = sold.reduce((s, l) => s + l.currentBid, 0);
  return (
    <Card
      title={auction.title}
      right={
        <span className="flex items-center gap-1">
          <Badge tone={auction.format === 'clock' ? 'accent' : 'default'}>{auction.format === 'clock' ? 'ascending clock' : 'simultaneous multi-round'}</Badge>
          <Badge tone={auction.status === 'running' ? 'warn' : auction.status === 'upcoming' ? 'accent' : 'muted'}>{auction.status}</Badge>
        </span>
      }
    >
      <div className="grid grid-cols-2 gap-2 text-[11px]">
        <KV k="Rounds" v={auction.status === 'ended' ? `${auction.round} played` : auction.status === 'running' ? `round ${auction.round} / ${auction.maxRounds}` : `${auction.maxRounds} planned`} />
        <KV k="Round length" v={`${auction.roundHours} simulated hours`} />
        <KV k="Bidding starts" v={formatSimDate(auction.startAt)} />
        <KV k="Next round ends" v={auction.status === 'running' ? formatSimDate(auction.roundEndsAt) : auction.status === 'ended' && auction.endedAt ? formatSimDate(auction.endedAt) : '—'} />
        <KV k="Lots" v={`${auction.lots.length} (${sold.length} sold)`} />
        <KV k="Fees raised" v={fmtMoney(total)} tone="good" />
      </div>
      {auction.note && <div className="mt-1 text-[10px] leading-snug text-slate-500">{auction.note}</div>}
      {auction.status === 'upcoming' && (
        <div className="mt-1.5"><Note tone="info">This auction is announced but bidding has not started. Run or skip the clock until the start time. AI operators register automatically; you can bid when it is running.</Note></div>
      )}
      {auction.status === 'running' && (
        <div className="mt-1.5"><Note tone="warn">Bidding is live. Pause the simulation (⏸ in the top bar) to review lots calmly. AI operators bid at the end of each round.</Note></div>
      )}
      <div className="mt-2">
        <button className="text-[11px] text-slate-400 hover:text-slate-200" onClick={() => setOpenHistory((v) => !v)}>
          {openHistory ? '▾' : '▸'} Lots & bids ({auction.lots.length})
        </button>
      </div>
      {openHistory && (
        <div className="mt-1.5 space-y-1.5">
          {auction.lots.map((lot) => <LotRow key={lot.id} auction={auction} lot={lot} />)}
        </div>
      )}
    </Card>
  );
}

export default function AuctionsPanel() {
  const world = useApp((s) => s.world);
  const revision = useApp((s) => s.revision);
  const schedule = useApp((s) => s.scheduleAuctionAction);
  const showSpectrumMap = useApp((s) => s.showSpectrumMap);
  const setShowSpectrumMap = useApp((s) => s.setShowSpectrumMap);
  const sellLicense = useApp((s) => s.sellLicenseAction);
  if (!world) return null;
  const player = world.operators.find((o) => o.id === world.companyId)!;
  const active = world.auctions.filter((a) => a.status !== 'ended').sort((a, b) => a.startAt - b.startAt);
  const running = active.find((a) => a.status === 'running');
  const upcoming = active.filter((a) => a.status === 'upcoming');
  const history = world.auctions.filter((a) => a.status === 'ended').slice().reverse();
  const poolLeft = world.pool.reduce((s, p) => s + p.availableMHz, 0);
  const consumers = world.operators.filter((o) => o.type !== 'infra');
  const playerLicenses = world.licenses.filter((l) => l.operatorId === player.id);

  return (
    <Panel title="Spectrum auctions" subtitle="The national regulator (simulated) auctions spectrum lots from the country pool. You and AI operators compete for licenses. Licenses last 20 years and are required to deploy radio cells.">
      <Note tone="warn">
        <strong>Auction reference data:</strong> available spectrum, reserve prices and lot sizes are indicative simulation data derived from public information (e.g. Ofcom, FCC, OFCA Hong Kong, PTS Sweden, TRAI India), not legal allocation records. Rules are configurable for sandbox play. Spectrum left in the pool: <strong>{poolLeft.toFixed(1)} MHz</strong>.
        Frontier lots are simulated non-standard bands that are not normally sold in this country (450/600 MHz, L-band SDL, 4.5/6 GHz, 26/28/37/47 GHz mmWave, 60 GHz). They do not take pool spectrum. You can switch them on or off in Settings.
      </Note>

      <div className="grid grid-cols-2 gap-2">
        <Stat label="Running auction" value={running ? `Round ${running.round}` : 'none'} sub={running ? `${running.lots.length} lots · ${running.format === 'clock' ? 'clock' : 'simultaneous'}` : 'bidding is not live'} tone={running ? 'warn' : 'default'} />
        <Stat label="Upcoming" value={upcoming.length} sub="announced auctions" />
        <Stat label="Your spectrum" value={`${totalBandwidth(world, player.id)} MHz`} sub={`${playerLicenses.length} licence(s)`} />
        <Stat label="Completed auctions" value={history.length} sub={`${world.auctions.reduce((s, a) => s + a.lots.filter((l) => l.status === 'sold').length, 0)} lots awarded in total`} />
      </div>

      {player.type !== 'mno' && (
        <Note tone="info">Your company type ({player.type === 'infra' ? 'infrastructure provider' : 'MVNO'}) cannot hold mobile spectrum licenses in this simulation. Only MNOs bid. You can still watch the market here.</Note>
      )}

      {active.length === 0 && (
        <Card title="No active auction">
          <p className="mb-2 text-[11px] leading-snug text-slate-400">
            The regulator announces a new auction automatically after the previous one ends (when spectrum is left in the pool). You can also announce a sandbox auction now with 24 hours notice.
          </p>
          <div className="flex flex-wrap gap-1.5">
            <Btn tone="primary" onClick={() => schedule()} disabled={poolLeft < 2 && !world.settings.frontierSpectrum}>Announce auction now (starts in 24 h)</Btn>
            <Btn onClick={() => schedule(true)}>Announce frontier sandbox auction (non-standard bands only)</Btn>
          </div>
        </Card>
      )}

      {running && <AuctionCard auction={running} />}
      {upcoming.map((a) => <AuctionCard key={a.id} auction={a} />)}

      <Card title="License ownership (active licenses)">
        <div className="mb-1.5">
          <label className="flex items-center gap-2 text-[11px] text-slate-300">
            <input type="checkbox" className="accent-cyan-500" checked={showSpectrumMap} onChange={(e) => setShowSpectrumMap(e.target.checked)} />
            Show licensed spectrum by operator on the map (2D &amp; 3D: bubble size = total active MHz held, anchored at the operator HQ; click a bubble to inspect that operator’s HQ).
          </label>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[11px]">
            <thead className="text-[10px] uppercase tracking-wider text-slate-500">
              <tr><th className="py-1">Operator</th><th className="text-right">Total MHz</th><th>Bandwidth by band</th></tr>
            </thead>
            <tbody>
              {consumers.map((o) => {
                const ls = world.licenses.filter((l) => l.operatorId === o.id && (l.expiresAt === null || l.expiresAt > world.date));
                const total = ls.reduce((s, l) => s + l.bandwidthMHz, 0);
                return (
                  <tr key={o.id} className="border-t border-slate-800/70 align-top">
                    <td className="py-1">
                      <span className="inline-flex items-center gap-1 text-slate-200">
                        <span className="inline-block h-1.5 w-1.5 rounded-full" style={{ background: o.color }} />
                        {o.shortName}{o.isPlayer ? ' (you)' : ''}
                      </span>
                      {o.bankrupt && <Badge tone="bad">bankrupt</Badge>}
                    </td>
                    <td className="py-1 text-right cn-num text-slate-300">{total.toFixed(0)}</td>
                    <td className="py-1 text-[10px] leading-snug text-slate-500">
                      {ls.map((l) => `${l.bandId.replace(/^[A-Z]+-/, '')}:${l.bandwidthMHz}${l.experimental ? 'e' : ''}`).join(' · ') || 'no spectrum'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="mt-1 text-[10px] leading-snug text-slate-500">
          Legend: “e” = experimental sandbox license. Licenses expire after their term (expired licenses no longer allow radio deployment). License ownership is enforced by the deployment validator: you cannot deploy a band or channel that your licenses do not cover.
        </p>
      </Card>

      {player.type === 'mno' && (
        <Card title={`Secondary market · sell your licenses (${playerLicenses.filter((l) => licenseActive(world, l)).length})`}>
          {playerLicenses.filter((l) => licenseActive(world, l)).length === 0 ? (
            <Empty>You hold no active licenses. Win an auction or buy from the pool first.</Empty>
          ) : (
            <div className="space-y-1.5">
              {playerLicenses.filter((l) => licenseActive(world, l)).map((l) => (
                <div key={l.id} className="rounded border border-slate-800 bg-slate-900/40 p-2 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[11px] text-slate-200">
                      {l.bandwidthMHz} MHz · {getBand(l.bandId)?.name ?? l.bandId} · {techBadge(l.tech)}
                      {l.experimental && <Badge tone="warn">experimental</Badge>}
                    </div>
                    <div className="text-[10px] text-slate-500">
                      {l.experimental
                        ? 'Experimental licenses cannot be sold'
                        : `Estimated offer: ${fmtMoney(licenseMarketValue(world, l))} · acquired for ${fmtMoney(l.acquisitionCost)}`}
                    </div>
                  </div>
                  <Btn
                    tone="danger"
                    disabled={l.experimental}
                    onClick={() => sellLicense(l.id)}
                  >
                    Sell to highest bidder
                  </Btn>
                </div>
              ))}
            </div>
          )}
          <p className="mt-1.5 text-[10px] leading-snug text-slate-500">
            A sale transfers the license to the AI MNO that makes the highest fundable offer (up to 85% of the reference market value). Cells deployed on the sold band stop transmitting until you hold another matching license. Leasing is not implemented.
          </p>
        </Card>
      )}

      <Card title={`Auction history (${history.length})`}>
        {history.length === 0 ? (
          <Empty>No completed auctions yet. Run the simulation for a few days to see the first results.</Empty>
        ) : (
          <div className="space-y-2">
            {history.map((a) => {
              const sold = a.lots.filter((l) => l.status === 'sold');
              const total = sold.reduce((s, l) => s + l.currentBid, 0);
              return (
                <details key={a.id} className="rounded-md border border-slate-800 bg-slate-950/40 p-2" open={a === history[0]}>
                  <summary className="cursor-pointer text-[11px] text-slate-200">
                    {a.title} · {sold.length}/{a.lots.length} lots sold · {fmtMoney(total)} · {a.round} rounds · ended {a.endedAt ? new Date(a.endedAt).toISOString().slice(0, 10) : '—'}
                  </summary>
                  <div className="mt-1.5 space-y-1">
                    {a.lots.map((lot) => {
                      const w = lot.leaderId ? world.operators.find((o) => o.id === lot.leaderId) : null;
                      return (
                        <div key={lot.id} className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="min-w-0 truncate text-slate-300">
                            {techBadge(lot.tech)} · {getBand(lot.bandId)?.name ?? lot.bandId} {lot.bandwidthMHz} MHz
                          </span>
                          <span className="shrink-0 text-right">
                            {lot.status === 'sold' && w ? (
                              <span className="cn-num text-slate-200">{w.shortName} · {fmtMoney(lot.currentBid)}</span>
                            ) : (
                              <span className="text-slate-500">unsold</span>
                            )}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </details>
              );
            })}
          </div>
        )}
        <div className="mt-2 text-[10px] leading-snug text-slate-500">
          Unsold lots return to the country pool. AI bids come from the operator's valuation model (strategy, existing holdings, technology needs and available funds) — it never bids more than it can fund.
        </div>
      </Card>

      <KV k="Auction formats" v="simultaneous multi-round · ascending clock" />
      <div className="text-[10px] leading-snug text-slate-500">
        The auction engine is modular: rounds, increments, duration, format and lot sizes are fields of each auction, so more formats can be added later. Frontier lots with non-standard bands are supported (mmWave and 60 GHz lots are valued mainly by capacity/premium bidders). Secondary-market license sales to AI operators are implemented above; spectrum leasing is not implemented.
      </div>
      <div className="hidden">{revision}{fmtNumber(0)}</div>
    </Panel>
  );
}
