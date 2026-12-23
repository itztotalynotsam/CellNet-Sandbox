import { useApp } from '../../store/appStore';
import { TECH_MARKETING_META, TECH_NAME_OPTIONS, techMarketingName } from '../../sim/marketing';
import { Panel, Card, Field, Select, Note, KV, Badge } from '../ui';

export default function BrandingPanel() {
  const world = useApp((s) => s.world);
  const revision = useApp((s) => s.revision);
  const setMarketingName = useApp((s) => s.setMarketingNameAction);
  void revision;
  if (!world) return null;
  const player = world.operators.find((o) => o.id === world.companyId);
  if (!player) return null;
  const names = world.marketing ?? { umts: '3G', lte: '4G', nrNsa: '5G', nrSa: '5G' };
  const myCells = world.cells.filter((c) => c.operatorId === player.id);
  const count = (tech: string, mode?: 'sa' | 'nsa') => myCells.filter((c) => c.tech === tech && (mode ? (c.nrMode ?? 'nsa') === mode : true)).length;

  return (
    <Panel
      title="Branding & marketing names"
      subtitle="Choose how your network technologies are named for customers. For example, call 4G 'LTE' and 5G SA '5G+'."
    >
      <Card title="Your technology names">
        {TECH_MARKETING_META.map((meta) => (
          <div key={meta.key} className="mb-2.5 last:mb-0">
            <Field label={meta.label} hint={meta.description}>
              <Select value={names[meta.key]} onChange={(e) => setMarketingName(meta.key, e.target.value)}>
                {TECH_NAME_OPTIONS[meta.key].map((n) => (
                  <option key={n} value={n}>{n}</option>
                ))}
              </Select>
            </Field>
            <div className="mt-1 flex flex-wrap gap-1">
              {TECH_NAME_OPTIONS[meta.key].map((n) => (
                <button
                  key={n}
                  className={`rounded-full border px-2 py-0.5 text-[10px] transition ${names[meta.key] === n ? 'border-cyan-500/70 bg-cyan-500/15 text-cyan-200' : 'border-slate-700 bg-slate-900/60 text-slate-400 hover:border-slate-500 hover:text-slate-200'}`}
                  onClick={() => setMarketingName(meta.key, n)}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>
        ))}
        <Note tone="info">
          These names are branding only. Customers still judge your real coverage, speed, latency and prices. The names appear in the network technologies panel, coverage legend, stats report and cell labels.
        </Note>
      </Card>

      <Card title="Preview on your network">
        <KV k={`3G (UMTS/HSPA) — you call it`} v={<Badge tone="accent">{techMarketingName(world, 'umts')}</Badge>} />
        <KV k="4G (LTE) — you call it" v={<Badge tone="accent">{techMarketingName(world, 'lte')}</Badge>} />
        <KV k="5G NSA — you call it" v={<Badge tone="accent">{techMarketingName(world, 'nr', 'nsa')}</Badge>} />
        <KV k="5G SA — you call it" v={<Badge tone="accent">{techMarketingName(world, 'nr', 'sa')}</Badge>} />
        <div className="mt-2 border-t border-slate-800 pt-2">
          <KV k={`${names.umts} cells`} v={count('umts')} />
          <KV k={`${names.lte} cells`} v={count('lte')} />
          <KV k={`${names.nrNsa} (NSA) cells`} v={count('nr', 'nsa')} />
          <KV k={`${names.nrSa} (SA) cells`} v={count('nr', 'sa')} />
        </div>
      </Card>

      <Note tone="info">
        Example strategy: call 4G "4.5G" to look modern, and reserve "5G Ultra" for your 5G standalone network. Settings are saved with your world.
      </Note>
    </Panel>
  );
}
