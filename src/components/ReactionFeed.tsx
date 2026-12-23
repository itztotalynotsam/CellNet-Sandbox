import { useApp } from '../store/appStore';
import { Card, Empty, Badge } from './ui';

const SENTIMENT: Record<string, { label: string; tone: 'good' | 'warn' | 'bad' | 'accent' | 'muted' | 'default'; glyph: string }> = {
  love: { label: 'Love', tone: 'good', glyph: '😍' },
  like: { label: 'Like', tone: 'accent', glyph: '🙂' },
  annoyed: { label: 'Annoyed', tone: 'warn', glyph: '😕' },
  angry: { label: 'Angry', tone: 'bad', glyph: '😠' },
};

/** Simulated customer reactions generated from each monthly close. */
export default function ReactionFeed({ limit = 5 }: { limit?: number }) {
  const world = useApp((s) => s.world);
  const revision = useApp((s) => s.revision);
  void revision;
  if (!world) return null;
  const list = (world.reactions ?? []).filter((r) => r.operatorId === world.companyId).slice(0, limit);
  return (
    <Card title="Customer reactions" right={<span className="text-[10px] text-slate-500">simulated feedback</span>}>
      {list.length === 0 ? (
        <Empty>No reactions yet. Run the simulation to a monthly close to see how customers react.</Empty>
      ) : (
        <div className="space-y-1.5">
          {list.map((r) => {
            const m = SENTIMENT[r.sentiment] ?? SENTIMENT.like;
            return (
              <div key={r.id} className="rounded-lg border border-slate-800/80 bg-slate-950/40 p-2">
                <div className="flex items-center gap-1.5">
                  <span>{m.glyph}</span>
                  <Badge tone={m.tone}>{m.label}</Badge>
                  <span className="text-[10px] text-slate-500">{r.topic} · month {r.month}</span>
                </div>
                <div className="mt-1 text-[11px] leading-snug text-slate-300">{r.message}</div>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}
