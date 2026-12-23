// Small shared UI primitives (dark network-operations styling).

import type { ReactNode, InputHTMLAttributes, SelectHTMLAttributes, ButtonHTMLAttributes } from 'react';

export function Panel({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <div className="cn-scroll h-full space-y-3 p-3.5">
      <div className="border-b border-slate-800/50 pb-2">
        <h2 className="text-[17px] font-bold tracking-tight cn-title-gradient">{title}</h2>
        {subtitle && <p className="mt-1 text-[11px] leading-snug text-slate-400">{subtitle}</p>}
      </div>
      {children}
    </div>
  );
}

export function Card({ title, right, children, className = '' }: { title?: string; right?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`cn-card rounded-xl ${className}`}>
      {(title || right) && (
        <header className="flex items-center justify-between gap-2 border-b border-slate-800/60 px-3 py-2">
          {title && <h3 className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400">{title}</h3>}
          {right}
        </header>
      )}
      <div className="p-3">{children}</div>
    </section>
  );
}

type Tone = 'default' | 'good' | 'warn' | 'bad' | 'accent';

const toneText: Record<Tone, string> = {
  default: 'text-slate-100',
  good: 'text-emerald-300',
  warn: 'text-amber-300',
  bad: 'text-red-300',
  accent: 'text-cyan-300',
};

export function Stat({ label, value, sub, tone = 'default' }: { label: string; value: ReactNode; sub?: ReactNode; tone?: Tone }) {
  return (
    <div className="cn-card rounded-xl px-3 py-2">
      <div className="text-[9px] font-semibold uppercase tracking-[0.14em] text-slate-500">{label}</div>
      <div className={`cn-num mt-0.5 text-[15px] font-semibold leading-tight ${toneText[tone]}`}>{value}</div>
      {sub && <div className="mt-1 text-[10px] leading-snug text-slate-500">{sub}</div>}
    </div>
  );
}

export function KV({ k, v, tone = 'default', title }: { k: ReactNode; v: ReactNode; tone?: Tone; title?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-2 py-0.5 text-[12px]" title={title}>
      <span className="shrink-0 text-slate-400">{k}</span>
      <span className={`cn-num text-right ${toneText[tone]}`}>{v}</span>
    </div>
  );
}

const btnTones: Record<string, string> = {
  default: 'border-slate-700/70 bg-slate-800/50 text-slate-200 hover:border-slate-500/80 hover:bg-slate-800/80',
  primary: 'border-cyan-400/50 bg-gradient-to-r from-cyan-500/20 to-indigo-500/20 text-cyan-100 hover:from-cyan-500/30 hover:to-indigo-500/30',
  good: 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25',
  warn: 'border-amber-500/50 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25',
  danger: 'border-red-500/50 bg-red-500/10 text-red-300 hover:bg-red-500/20',
  ghost: 'border-transparent bg-transparent text-slate-400 hover:bg-slate-800 hover:text-slate-200',
};

export function Btn({ children, tone = 'default', className = '', ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: keyof typeof btnTones }) {
  return (
    <button
      type="button"
      className={`inline-flex items-center justify-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40 ${btnTones[tone] ?? btnTones.default} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-0.5 block text-[10px] font-semibold uppercase tracking-wider text-slate-500">{label}</span>
      {children}
      {hint && <span className="mt-0.5 block text-[10px] leading-snug text-slate-500">{hint}</span>}
    </label>
  );
}

export function TextInput({ className = '', ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={`w-full rounded-md border border-slate-700 bg-slate-950/70 px-2 py-1.5 text-xs text-slate-100 outline-none placeholder:text-slate-600 focus:border-cyan-500/70 ${className}`}
      {...rest}
    />
  );
}

export function NumInput({ value, onChange, step = 1, min, max, className = '', suffix, disabled }: {
  value: number; onChange: (v: number) => void; step?: number; min?: number; max?: number; className?: string; suffix?: string; disabled?: boolean;
}) {
  return (
    <span className="relative block">
      <input
        type="number"
        disabled={disabled}
        className={`w-full rounded-md border border-slate-700 bg-slate-950/70 px-2 py-1.5 text-xs text-slate-100 outline-none focus:border-cyan-500/70 cn-num ${suffix ? 'pr-8' : ''} ${className}`}
        value={Number.isFinite(value) ? value : ''}
        step={step}
        min={min}
        max={max}
        onChange={(e) => {
          const v = parseFloat(e.target.value);
          if (isFinite(v)) onChange(v);
        }}
      />
      {suffix && <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-slate-500">{suffix}</span>}
    </span>
  );
}

export function Select({ className = '', children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={`w-full rounded-md border border-slate-700 bg-slate-950/70 px-2 py-1.5 text-xs text-slate-100 outline-none focus:border-cyan-500/70 ${className}`}
      {...rest}
    >
      {children}
    </select>
  );
}

export function Badge({ children, tone = 'default' }: { children: ReactNode; tone?: 'default' | 'good' | 'warn' | 'bad' | 'accent' | 'muted' }) {
  const map = {
    default: 'border-slate-600 bg-slate-800 text-slate-300',
    good: 'border-emerald-600/60 bg-emerald-500/10 text-emerald-300',
    warn: 'border-amber-600/60 bg-amber-500/10 text-amber-300',
    bad: 'border-red-600/60 bg-red-500/10 text-red-300',
    accent: 'border-cyan-600/60 bg-cyan-500/10 text-cyan-300',
    muted: 'border-slate-700 bg-slate-900 text-slate-500',
  };
  return <span className={`inline-block whitespace-nowrap rounded border px-1.5 py-0.5 text-[10px] font-medium leading-none ${map[tone]}`}>{children}</span>;
}

export function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <label className="flex cursor-pointer items-start gap-2 py-1">
      <input type="checkbox" className="mt-0.5 accent-cyan-500" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>
        <span className="block text-xs text-slate-200">{label}</span>
        {hint && <span className="block text-[10px] leading-snug text-slate-500">{hint}</span>}
      </span>
    </label>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="rounded-xl border border-dashed border-slate-800/80 bg-slate-950/20 px-3 py-4 text-center text-[11px] text-slate-500">{children}</div>;
}

export function Note({ children, tone = 'default' }: { children: ReactNode; tone?: 'default' | 'warn' | 'bad' | 'info' }) {
  const map = {
    default: 'border-slate-800/70 bg-slate-900/30 text-slate-400',
    info: 'border-cyan-800/50 bg-gradient-to-r from-cyan-950/40 to-indigo-950/20 text-cyan-100/80',
    warn: 'border-amber-800/50 bg-amber-950/25 text-amber-200/85',
    bad: 'border-red-900/60 bg-red-950/30 text-red-200/85',
  };
  return <div className={`rounded-xl border px-3 py-2.5 text-[11px] leading-relaxed ${map[tone]}`}>{children}</div>;
}
