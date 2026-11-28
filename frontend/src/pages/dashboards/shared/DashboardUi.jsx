import { ArrowRight, CircleAlert, DatabaseZap, FlaskConical, LockKeyhole, TrendingUp } from "lucide-react";
import { Link } from "react-router";

export const moneyEGP = (value) => `EGP ${Number(value ?? 0).toLocaleString("en-EG", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2
})}`;

export function DashboardPreviewNotice() {
  return (
    <div role="status" className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3.5 text-sm text-amber-950">
      <FlaskConical size={19} className="mt-0.5 shrink-0" aria-hidden="true" />
      <div>
        <p className="font-bold">Frontend preview · sample dashboard data</p>
        <p className="mt-0.5 leading-5">Figures, alerts, approvals and activity below are illustrative—not fetched from Neon. No financial, inventory or approval changes can be made from this preview.</p>
      </div>
    </div>
  );
}

// Product-owned figures become live after Cognito sign-in. Do not claim that
// inaccessible Inventory data is real just because the Products API is live.
export function DashboardProductStatusNotice({ status, error, owner = false }) {
  if (status === "preview") return <DashboardPreviewNotice />;
  const loading = status === "loading";
  const live = status === "live";
  const Icon = live ? DatabaseZap : loading ? FlaskConical : CircleAlert;
  const className = live
    ? "border-emerald-200 bg-emerald-50 text-emerald-950"
    : loading
      ? "border-blue-200 bg-blue-50 text-blue-950"
      : "border-rose-200 bg-rose-50 text-rose-950";
  const subject = owner ? "Pricing approvals" : "Catalogue counts and pricing tasks";
  return (
    <div role={status === "error" ? "alert" : "status"} className={`flex items-start gap-3 rounded-2xl border px-4 py-3.5 text-sm ${className}`}>
      <Icon size={19} className="mt-0.5 shrink-0" aria-hidden="true" />
      <div>
        <p className="font-bold">{live ? `${subject} · live from Neon` : loading ? `Loading ${subject.toLowerCase()} from Neon` : `${subject} unavailable`}</p>
        <p className="mt-0.5 leading-5">
          {status === "error" ? `${error || "The Products Lambda could not be reached."} Product figures are hidden until the connection works. ` : ""}
          {owner
            ? "Sales, stock, inventory and purchasing sections are still illustrative previews until the other Lambdas are connected."
            : "Inventory stock and purchasing figures are withheld until their protected Lambda endpoints are integrated."}
        </p>
      </div>
    </div>
  );
}

export function DashboardHeading({ eyebrow, title, description, role, tone = "amber", children }) {
  const warm = tone === "amber";
  return (
    <section className={`relative overflow-hidden rounded-[26px] border p-6 shadow-sm sm:p-8 ${warm
      ? "border-amber-100 bg-gradient-to-br from-[#fff7e7] via-white to-[#fffaf2]"
      : "border-teal-100 bg-gradient-to-br from-[#e9f8f5] via-white to-[#f6fffd]"}`}>
      <div className={`pointer-events-none absolute -right-16 -top-24 h-64 w-64 rounded-full border-[34px] opacity-35 ${warm ? "border-amber-200" : "border-teal-200"}`} />
      <div className="relative flex flex-col gap-5 xl:flex-row xl:items-end xl:justify-between">
        <div className="max-w-2xl">
          <p className={`text-[11px] font-extrabold uppercase tracking-[0.17em] ${warm ? "text-amber-700" : "text-teal-700"}`}>{eyebrow}</p>
          <h1 className="mt-3 text-3xl font-black tracking-tight text-brand-navy sm:text-4xl">{title}</h1>
          <p className="mt-3 max-w-xl text-sm leading-6 text-slate-600">{description}</p>
          <div className="mt-4 inline-flex items-center gap-2 rounded-full border border-white bg-white/80 px-3 py-1.5 text-xs font-bold text-brand-navy shadow-sm">
            <span className={`h-2 w-2 rounded-full ${warm ? "bg-amber-500" : "bg-teal-500"}`} />
            {role} view
          </div>
        </div>
        {children && <div className="relative flex flex-wrap items-center gap-2">{children}</div>}
      </div>
    </section>
  );
}

const ACCENTS = {
  blue: "border-l-brand-blue bg-blue-50 text-brand-blue",
  teal: "border-l-brand-teal bg-teal-50 text-teal-700",
  amber: "border-l-brand-orange bg-amber-50 text-amber-700",
  purple: "border-l-brand-purple bg-purple-50 text-purple-700",
  coral: "border-l-brand-coral bg-rose-50 text-rose-700"
};

export function DashboardKpi({ title, value, caption, icon: Icon = TrendingUp, accent = "blue" }) {
  const [border, bg, color] = (ACCENTS[accent] ?? ACCENTS.blue).split(" ");
  return (
    <article className={`rounded-2xl border border-brand-border border-l-4 bg-white p-5 shadow-sm ${border}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-wide text-brand-muted">{title}</p>
          <p className="mt-3 break-words text-[clamp(1.4rem,2.2vw,1.9rem)] font-black tracking-tight text-brand-navy tabular-nums">{value}</p>
        </div>
        <span className={`rounded-xl p-3 ${bg} ${color}`}><Icon size={21} aria-hidden="true" /></span>
      </div>
      <p className="mt-3 text-xs leading-5 text-brand-muted">{caption}</p>
    </article>
  );
}

export function DashboardPanel({ title, subtitle, icon: Icon, action, children, className = "" }) {
  return (
    <section className={`min-w-0 overflow-hidden rounded-2xl border border-brand-border bg-white shadow-sm ${className}`}>
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-brand-border px-5 py-5 sm:px-6">
        <div className="flex min-w-0 items-start gap-3">
          {Icon && <div className="rounded-xl bg-blue-50 p-2.5 text-brand-blue"><Icon size={19} aria-hidden="true" /></div>}
          <div className="min-w-0">
            <h2 className="text-lg font-extrabold text-brand-navy">{title}</h2>
            {subtitle && <p className="mt-1 text-xs leading-5 text-brand-muted">{subtitle}</p>}
          </div>
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

export function DashboardBadge({ children, tone = "neutral" }) {
  const tones = {
    green: "bg-emerald-100 text-emerald-800",
    yellow: "bg-amber-100 text-amber-800",
    red: "bg-rose-100 text-rose-800",
    blue: "bg-blue-100 text-blue-800",
    neutral: "bg-slate-100 text-slate-700"
  };
  return <span className={`inline-flex max-w-full items-center rounded-full px-2.5 py-1 text-xs font-bold ${tones[tone] ?? tones.neutral}`}>{children}</span>;
}

export function DashboardLink({ to, children, subtle = false }) {
  return (
    <Link to={to} className={subtle
      ? "inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-bold text-brand-blue hover:bg-blue-50"
      : "inline-flex items-center justify-center gap-2 rounded-xl bg-brand-navy px-4 py-3 text-sm font-bold text-white transition hover:bg-brand-navy-light"}>
      {children} <ArrowRight size={15} aria-hidden="true" />
    </Link>
  );
}

export function PendingModule({ children }) {
  return (
    <span className="inline-flex items-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3.5 py-2.5 text-xs font-semibold text-slate-500" title="This module is being implemented by another teammate">
      <LockKeyhole size={14} aria-hidden="true" /> {children} · coming soon
    </span>
  );
}

export function DashboardBarChart({ labels, values }) {
  const top = Math.max(...values, 1);
  const formatted = values.map((value) => moneyEGP(value));
  return (
    <div className="p-5 sm:p-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
        <div><p className="text-xs font-semibold text-brand-muted">Sales revenue trend</p><p className="mt-1 text-xl font-extrabold text-brand-navy">{moneyEGP(values.reduce((total, value) => total + value, 0))}</p></div>
        <DashboardBadge tone="blue">Sample EGP totals</DashboardBadge>
      </div>
      <div className="grid h-56 items-end gap-2 sm:gap-3" style={{ gridTemplateColumns: `repeat(${values.length}, minmax(0, 1fr))` }} role="img" aria-label={`Sample revenue: ${labels.map((label, index) => `${label}: ${formatted[index]}`).join(", ")}`}>
        {values.map((value, index) => (
          <div className="group flex h-full min-w-0 flex-col items-center justify-end gap-2" key={`${labels[index]}-${index}`}>
            <div className="relative flex w-full max-w-[62px] flex-1 items-end">
              <div className="w-full rounded-t-lg bg-gradient-to-t from-brand-blue to-[#98b8ef] transition-all duration-300 group-hover:from-brand-teal group-hover:to-teal-300"
                style={{ height: `${Math.max(7, Math.round((value / top) * 100))}%` }} title={`${labels[index]} · ${formatted[index]}`} />
            </div>
            <span className="min-h-8 text-center text-[10px] font-semibold leading-4 text-slate-500 sm:text-xs">{labels[index]}</span>
          </div>
        ))}
      </div>
      <p className="mt-3 text-[11px] leading-5 text-brand-muted">Illustrative trend only. The backend will supply time-bucketed sales after integration.</p>
    </div>
  );
}
