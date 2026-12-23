import { useMemo, useState } from 'react';
import { useApp } from '../../store/appStore';
import { getCountry } from '../../data/countries';
import { BAND_DB, SIMULATED_BAND_COUNT, isPrimaryCapable, bandsForTech, getBand, type Tech } from '../../data/bands';
import { sellPoolBandwidthOptions } from '../../sim/spectrum';
import { fmtMoney, fmtNumber } from '../../sim/geo';
import { Panel, Card, Btn, Field, Select, Note, Badge, Empty, KV } from '../ui';

export default function SpectrumPanel() {
  const world = useApp((s) => s.world);
  const revision = useApp((s) => s.revision);
  const buy = useApp((s) => s.buySpectrumAction);
  const grant = useApp((s) => s.grantExperimentalAction);
  const setPanel = useApp((s) => s.setPanel);
  const [bwChoice, setBwChoice] = useState<Record<string, number>>({});
  const [expTech, setExpTech] = useState<Tech>('lte');
  const [expBand, setExpBand] = useState('LTE-B3');
  const [expBw, setExpBw] = useState(20);

  const expBands = useMemo(() => bandsForTech(expTech).filter(isPrimaryCapable), [expTech]);
  if (!world) return null;
  const country = getCountry(world.countryCode);
  const player = world.operators.find((o) => o.id === world.companyId)!;
  const myLicenses = world.licenses.filter((l) => l.operatorId === player.id);
  const isInfra = player.type === 'infra';
  const activeAuctions = world.auctions.filter((a) => a.status !== 'ended');
  const bandName = (id: string) => getBand(id)?.name ?? id;
  const techBadge = (tech: string) => (tech === 'gsm' ? '2G' : tech === 'umts' ? '3G' : tech === 'lte' ? '4G' : '5G');

  const acquire = (poolId: string, defaultBw: number) => {
    const bw = bwChoice[poolId] ?? defaultBw;
    buy(poolId, bw);
  };

  const chooseExpTech = (t: Tech) => {
    setExpTech(t);
    const b = bandsForTech(t).filter(isPrimaryCapable)[0];
    if (b) {
      setExpBand(b.id);
      setExpBw(Math.min(20, Math.max(...b.channelBandwidthsMHz.filter((x) => x <= 20))) || Math.min(...b.channelBandwidthsMHz));
    }
  };

  const expBandObj = getBand(expBand);

  return (
    <Panel title="Spectrum" subtitle="Standardized 3GPP band definitions are separate from national licenses. Buy spectrum from the country pool or grant experimental sandbox spectrum.">
      <Note tone="warn">
        <strong>Reference data notice:</strong> license assignments and auction availability here are indicative simulation data based on public information (as of {country.pool[0]?.asOf ?? '2025'}), simplified for gameplay — not legal spectrum records. Authoritative source for {country.name}: {country.regulator}.
      </Note>

      <Note tone="info">
        <strong>Auction pool vs. auctions:</strong> spectrum bought directly here comes from the same country pool the regulator uses for auctions.{' '}
        {activeAuctions.length > 0
          ? `${activeAuctions.length} auction(s) are announced or running — bid there for exclusive 20-year licenses.`
          : 'No auction is active right now — the regulator announces the next one from this pool.'}{' '}
        <button className="underline hover:text-cyan-100" onClick={() => setPanel('auctions')}>Open Auctions →</button>
      </Note>

      <Card title={`Your licenses (${myLicenses.length})`}>
        {myLicenses.length === 0 ? (
          <Empty>No spectrum licenses yet.{player.type === 'mno' ? ' Acquire spectrum from the pool below, or grant an experimental license.' : ''}</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[11px]">
              <thead className="text-[10px] uppercase tracking-wider text-slate-500">
                <tr><th className="py-1">Band</th><th>Tech</th><th>BW</th><th>DL range (MHz)</th><th>Source</th></tr>
              </thead>
              <tbody>
                {myLicenses.map((l) => (
                  <tr key={l.id} className="border-t border-slate-800/70">
                    <td className="py-1 text-slate-200">{bandName(l.bandId)}</td>
                    <td><Badge tone="accent">{techBadge(l.tech)}</Badge></td>
                    <td className="cn-num text-slate-300">{l.bandwidthMHz} MHz</td>
                    <td className="cn-num text-slate-400">{l.dlLowMHz.toFixed(1)}–{l.dlHighMHz.toFixed(1)}</td>
                    <td className="max-w-[140px] truncate text-slate-500" title={`${l.source}${l.expiresAt ? ' · expires ' + new Date(l.expiresAt).toISOString().slice(0, 10) : ''}`}>
                      {l.experimental ? 'Experimental' : fmtMoney(l.acquisitionCost) + ' · ' + l.source.split('(')[0]}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-1.5 text-[10px] leading-snug text-slate-500">
          Licenses are technology-neutral: a license whose frequency range covers a candidate channel can be refarmed to another technology on the same frequencies (e.g. LTE 1800 → GSM 1800, LTE B1 ↔ UMTS B1).
        </p>
      </Card>

      <Card title={`${country.name} auction pool (${world.pool.length} entries)`}>
        {isInfra ? (
          <Note tone="warn">Infrastructure providers do not hold mobile spectrum licenses in this simulation.</Note>
        ) : world.pool.length === 0 ? (
          <Empty>No pool entries for this country.</Empty>
        ) : (
          <div className="space-y-1.5">
            {world.pool.map((p) => {
              const band = getBand(p.bandId);
              if (!band) return null;
              const opts = sellPoolBandwidthOptions(world, p.id);
              const defBw = opts.length ? Math.max(...opts.filter((x) => x <= 20)) || Math.max(...opts) : 0;
              const bw = bwChoice[p.id] ?? defBw;
              const cost = Math.round(p.pricePerMHz * bw);
              const soldOut = p.availableMHz <= 0.01;
              return (
                <div key={p.id} className="rounded-md border border-slate-800 bg-slate-950/40 p-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <Badge tone="accent">{techBadge(p.tech)}</Badge>
                        <span className="truncate text-xs font-medium text-slate-100">{band.name}</span>
                      </div>
                      <div className="mt-0.5 text-[10px] leading-snug text-slate-500">{p.note}</div>
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="cn-num text-[11px] text-slate-300">{p.availableMHz} MHz left</div>
                      <div className="cn-num text-[10px] text-slate-500">€{fmtNumber(p.pricePerMHz)} / MHz</div>
                    </div>
                  </div>
                  {!soldOut && opts.length > 0 && (
                    <div className="mt-1.5 flex items-center gap-1.5">
                      <select
                        className="rounded border border-slate-700 bg-slate-900 px-1.5 py-1 text-[11px] text-slate-200"
                        value={bw}
                        onChange={(e) => setBwChoice({ ...bwChoice, [p.id]: Number(e.target.value) })}
                      >
                        {opts.map((o) => (
                          <option key={o} value={o}>{o} MHz — {fmtMoney(Math.round(p.pricePerMHz * o))}</option>
                        ))}
                      </select>
                      <Btn tone="primary" onClick={() => acquire(p.id, defBw)} title="Buy this block from the auction pool">
                        Acquire
                      </Btn>
                      <span className="ml-auto cn-num text-[11px] text-slate-400">{fmtMoney(cost)}</span>
                    </div>
                  )}
                  {soldOut && <div className="mt-1 text-[10px] text-slate-500">Sold out</div>}
                  <div className="mt-1 text-[9px] text-slate-600">{p.source} · as of {p.asOf}</div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {!isInfra && (
        <Card title="Experimental sandbox license">
          <p className="mb-2 text-[11px] leading-snug text-slate-400">
            Grant a non-exclusive experimental license for any standardized band. It may overlap incumbent assignments and is flagged “experimental”. Free of charge — for sandbox experiments (e.g. mmWave, CBRS, unusual bands).
          </p>
          <div className="grid grid-cols-3 gap-1.5">
            <Field label="Technology">
              <Select value={expTech} onChange={(e) => chooseExpTech(e.target.value as Tech)}>
                <option value="gsm">2G GSM</option>
                <option value="umts">3G UMTS</option>
                <option value="lte">4G LTE</option>
                <option value="nr">5G NR</option>
              </Select>
            </Field>
            <Field label="Band">
              <Select
                value={expBand}
                onChange={(e) => {
                  const b = getBand(e.target.value);
                  setExpBand(e.target.value);
                  if (b) setExpBw(Math.max(...b.channelBandwidthsMHz.filter((x) => x <= 20)) || Math.min(...b.channelBandwidthsMHz));
                }}
              >
                {expBands.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </Select>
            </Field>
            <Field label="Bandwidth">
              <Select value={expBw} onChange={(e) => setExpBw(Number(e.target.value))}>
                {(expBandObj?.channelBandwidthsMHz ?? [5, 10, 20]).map((b) => (
                  <option key={b} value={b}>{b} MHz</option>
                ))}
              </Select>
            </Field>
          </div>
          {expBandObj && (
            <div className="mt-1 text-[10px] leading-snug text-slate-500">
              {expBandObj.ref} · {expBandObj.duplex} {expBandObj.fr ? `· ${expBandObj.fr}` : ''} · {expBandObj.dlLowMHz}–{expBandObj.dlHighMHz} MHz
              {expBandObj.note ? ` · ${expBandObj.note}` : ''}
            </div>
          )}
          <Btn tone="primary" className="mt-2 w-full" onClick={() => grant(expBand, expBw)}>
            Grant experimental license: {expBw} MHz {expBandObj?.name ?? ''}
          </Btn>
        </Card>
      )}

      <Card title="Market spectrum ownership">
        <div className="space-y-1">
          {world.operators.filter((o) => o.type !== 'infra').map((o) => {
            const ls = world.licenses.filter((l) => l.operatorId === o.id && (l.expiresAt === null || l.expiresAt > world.date));
            const total = ls.reduce((s, l) => s + l.bandwidthMHz, 0);
            return (
              <div key={o.id} className="flex items-start gap-2 border-b border-slate-800/60 py-1 text-[11px] last:border-b-0">
                <span className="mt-1 inline-block h-2 w-2 shrink-0 rounded-full" style={{ background: o.color }} />
                <span className="w-24 shrink-0 truncate text-slate-200">{o.shortName}{o.isPlayer ? ' (you)' : ''}</span>
                <span className="cn-num w-16 shrink-0 text-slate-400">{total.toFixed(0)} MHz</span>
                <span className="min-w-0 flex-1 text-[10px] leading-snug text-slate-500">
                  {ls.map((l) => `${l.bandId.replace(/^[A-Z]+-/, '')}:${l.bandwidthMHz}`).join(' · ') || 'no spectrum'}
                </span>
              </div>
            );
          })}
        </div>
      </Card>

      <Note tone="info">
        Band database: {BAND_DB.length} bands from 3GPP TS 45.005 (GSM), TS 25.101 (UMTS), TS 36.101 (LTE), TS 38.101-1/2 (5G NR FR1/FR2), plus {SIMULATED_BAND_COUNT} simulated exotic sandbox bands (VHF, microwave, radar and sub-THz) that are not 3GPP.
        Channel bandwidth lists are representative subsets of the specification tables.
      </Note>
      <KV k="Country spectrum note" v="" />
      <div className="text-[10px] leading-snug text-slate-500">{country.spectrumNote}</div>
      <div className="hidden">{revision}</div>
    </Panel>
  );
}
