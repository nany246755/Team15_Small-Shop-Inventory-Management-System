import { AlertTriangle, FlaskConical, Info, RefreshCw } from "lucide-react";

export const fieldClass =
  "w-full rounded-xl border border-brand-border bg-white px-3.5 py-2.5 text-sm text-brand-ink outline-none transition focus:border-brand-orange focus:ring-2 focus:ring-amber-100 disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-400";

export function PricingPageHeader({ eyebrow, title, description, onRefresh, loading }) {
  return (
    <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
      <div>
        <p className="mb-2 text-xs font-extrabold uppercase tracking-[0.15em] text-amber-700">{eyebrow}</p>
        <h1 className="text-3xl font-extrabold tracking-tight text-brand-navy sm:text-4xl">{title}</h1>
        <p className="mt-2 max-w-2xl text-sm text-brand-muted">{description}</p>
      </div>
      <button type="button" onClick={onRefresh} disabled={loading}
        className="inline-flex items-center justify-center gap-2 self-start rounded-xl border border-brand-border bg-white px-4 py-3 text-sm font-semibold text-brand-navy transition hover:bg-slate-50 disabled:opacity-50">
        <RefreshCw size={16} className={loading ? "animate-spin" : ""} /> Refresh products
      </button>
    </header>
  );
}

export function PricingPreviewNotice() {
  return (
    <section role="status" className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3.5 text-sm text-amber-900">
      <FlaskConical size={19} className="mt-0.5 shrink-0" aria-hidden="true" />
      <div>
        <p className="font-bold">Cognito connection pending — safe preview mode</p>
        <p className="mt-0.5">
          Your catalogue still loads normally. Demo calculations remain local; creating, submitting, approving or applying prices is disabled until the Cognito teammate provides a real access token.
        </p>
      </div>
    </section>
  );
}

export function PricingStat({ label, value, hint, accent = "border-l-brand-blue" }) {
  return (
    <article className={`rounded-2xl border border-brand-border border-l-4 bg-white p-5 shadow-sm ${accent}`}>
      <p className="text-sm font-semibold text-brand-muted">{label}</p>
      <p className="mt-2 text-3xl font-extrabold tabular-nums text-brand-navy">{value}</p>
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </article>
  );
}

export function MissingBackend({ title, children }) {
  return (
    <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 text-sm text-slate-600">
      <div className="flex items-start gap-2">
        <Info size={17} className="mt-0.5 shrink-0 text-brand-blue" aria-hidden="true" />
        <div><p className="font-semibold text-brand-navy">{title}</p><p className="mt-1">{children}</p></div>
      </div>
    </div>
  );
}

export function LoadFailure({ message }) {
  return (
    <div role="alert" className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
      <AlertTriangle size={18} className="mt-0.5 shrink-0" />
      <div><p className="font-semibold">Couldn't load products</p><p className="mt-1">{message}</p></div>
    </div>
  );
}
