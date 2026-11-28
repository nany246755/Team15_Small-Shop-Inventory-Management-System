import { useMemo, useState } from "react";
import {
  Activity, BarChart3, BellRing, Building2, ClipboardCheck,
  Coins, ShoppingBag, Sparkles, Store, Tags, TrendingUp,
  TriangleAlert
} from "lucide-react";
import DashboardHeader from "../../../components/dashboards/DashboardHeader.jsx";
import { useProductDashboard } from "../../../hooks/useProductDashboard.js";
import {
  DEMO_BRANCHES, DEMO_OWNER_ACTIVITY,
  OWNER_PERIODS, getOwnerDashboardSnapshot
} from "../shared/dashboardDemoData.js";
import {
  DashboardBadge, DashboardBarChart, DashboardKpi,
  DashboardLink, DashboardPanel, DashboardProductStatusNotice, moneyEGP
} from "../shared/DashboardUi.jsx";

const filterClass = "rounded-xl border border-brand-border bg-white px-4 py-2.5 text-sm font-semibold text-brand-navy outline-none focus:border-brand-blue focus:ring-2 focus:ring-blue-100";

export default function OwnerDashboard() {
  const [period, setPeriod] = useState("week");
  const [branchId, setBranchId] = useState("all");
  const products = useProductDashboard();
  const snapshot = useMemo(() => getOwnerDashboardSnapshot(period, branchId), [period, branchId]);
  const topBranch = snapshot.branches.length ? [...snapshot.branches].sort((a, b) => b.revenue - a.revenue)[0] : null;
  const selectedName = branchId === "all" ? "All branches" : DEMO_BRANCHES.find((branch) => branch.id === branchId)?.name;

  if (products.authenticated && products.role !== "OWNER") {
    return <main className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-900" role="alert">The Owner dashboard is available only to Owner accounts.</main>;
  }

  return (
    <main className="space-y-6 text-brand-ink">
      {products.status !== "live" && <DashboardProductStatusNotice status={products.status} error={products.error} owner />}
      <DashboardHeader
        label="Owner dashboard"
        title="Your business, at a glance."
        description="Monitor sales, gross profit, branch performance, stock risks and pricing proposals across your shops."
        role="Owner"
        updatedAt={products.updatedAt}
        lastRefreshAt={products.lastRefreshAt}
        refreshing={products.status === "loading"}
        onRefresh={products.refresh}
      />

      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-brand-border bg-white p-4 shadow-sm sm:p-5">
        <div>
          <p className="text-sm font-bold text-brand-navy">Business performance</p>
          <p className="mt-1 text-xs text-brand-muted">Explore sample figures by shop and reporting period.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="owner-branch" className="sr-only">Filter owner dashboard by shop</label>
          <select id="owner-branch" className={filterClass} value={branchId} onChange={(event) => setBranchId(event.target.value)}>
            <option value="all">All branches</option>
            {DEMO_BRANCHES.map((branch) => <option value={branch.id} key={branch.id}>{branch.name}</option>)}
          </select>
          <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1" role="group" aria-label="Reporting period">
            {Object.entries(OWNER_PERIODS).map(([value, item]) => (
              <button key={value} type="button" onClick={() => setPeriod(value)} aria-pressed={period === value}
                className={`rounded-lg px-3 py-2 text-xs font-bold transition ${period === value ? "bg-white text-brand-navy shadow-sm" : "text-brand-muted hover:text-brand-navy"}`}>
                {item.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Owner key performance indicators">
        <DashboardKpi title="Sales revenue" value={moneyEGP(snapshot.totals.revenue)} caption={`Sample · ${OWNER_PERIODS[period].label} · ${selectedName} · before refunds`} icon={ShoppingBag} accent="blue" />
        <DashboardKpi title="Gross profit" value={moneyEGP(snapshot.totals.grossProfit)} caption="Before operating expenses · demo estimate" icon={Coins} accent="teal" />
        <DashboardKpi title="Completed sales" value={snapshot.totals.transactions.toLocaleString("en-EG")} caption="Sample · completed transactions in this period" icon={BarChart3} accent="purple" />
        <DashboardKpi title="Low-stock alerts" value={snapshot.totals.lowStock} caption="Sample · branch-product shortages" icon={TriangleAlert} accent="amber" />
      </section>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.65fr)_minmax(290px,1fr)]">
        <DashboardPanel title="Revenue performance" subtitle={`Sample sales movement · ${selectedName} · ${OWNER_PERIODS[period].label}`} icon={TrendingUp}>
          <DashboardBarChart labels={snapshot.labels} values={snapshot.chartValues} />
        </DashboardPanel>

        <DashboardPanel title="Operations snapshot" subtitle="Business indicators that need your attention" icon={Activity}>
          <div className="space-y-4 p-5 sm:p-6">
            <div className="flex items-center justify-between gap-3 rounded-xl bg-brand-canvas p-4">
              <div><p className="text-xs font-semibold text-brand-muted">Selected locations</p><p className="mt-1 text-2xl font-black text-brand-navy">{snapshot.branches.length}</p></div>
              <Store size={28} className="text-brand-blue" />
            </div>
            <div className="flex items-start gap-3 rounded-xl border border-amber-100 bg-amber-50 p-4">
              <BellRing size={19} className="mt-0.5 shrink-0 text-amber-700" />
              <div><p className="text-sm font-bold text-brand-navy">{products.approvalCount ?? "—"} pricing proposals awaiting review</p><p className="mt-1 text-xs leading-5 text-slate-600">{products.status === "live" ? "Live Neon · " : products.status === "preview" ? "Sample · " : "Awaiting Products Lambda · "}Company-wide approvals are not affected by the branch filter.</p></div>
            </div>
            <div className="flex items-start gap-3 rounded-xl border border-teal-100 bg-teal-50 p-4">
              <Sparkles size={19} className="mt-0.5 shrink-0 text-teal-700" />
              <div><p className="text-sm font-bold text-brand-navy">{topBranch ? `${topBranch.name} leads selected sales` : "Choose a shop"}</p><p className="mt-1 text-xs leading-5 text-slate-600">Based on the selected reporting period's demonstration figures.</p></div>
            </div>
          </div>
        </DashboardPanel>
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.65fr)_minmax(290px,1fr)]">
        <DashboardPanel title="Branch performance" subtitle="Sample shop sales, gross profit and inventory alerts" icon={Building2}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[580px] text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-brand-muted">
                <tr><th className="px-5 py-3.5">Shop</th><th className="px-5 py-3.5 text-right">Revenue</th><th className="px-5 py-3.5 text-right">Gross profit</th><th className="px-5 py-3.5 text-right">Sales</th><th className="px-5 py-3.5 text-center">Low stock</th></tr>
              </thead>
              <tbody className="divide-y divide-brand-border">
                {snapshot.branches.map((branch) => (
                  <tr key={branch.id} className="hover:bg-slate-50">
                    <td className="px-5 py-4 font-bold text-brand-navy">{branch.name}</td>
                    <td className="px-5 py-4 text-right font-semibold tabular-nums">{moneyEGP(branch.revenue)}</td>
                    <td className="px-5 py-4 text-right tabular-nums text-teal-700">{moneyEGP(branch.grossProfit)}</td>
                    <td className="px-5 py-4 text-right tabular-nums">{branch.transactions}</td>
                    <td className="px-5 py-4 text-center"><DashboardBadge tone={branch.lowStock > 3 ? "red" : "yellow"}>{branch.lowStock} alerts</DashboardBadge></td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t border-brand-border bg-slate-50 font-extrabold text-brand-navy">
                <tr><td className="px-5 py-3.5">Total</td><td className="px-5 py-3.5 text-right tabular-nums">{moneyEGP(snapshot.totals.revenue)}</td><td className="px-5 py-3.5 text-right tabular-nums">{moneyEGP(snapshot.totals.grossProfit)}</td><td className="px-5 py-3.5 text-right tabular-nums">{snapshot.totals.transactions}</td><td className="px-5 py-3.5 text-center">{snapshot.totals.lowStock}</td></tr>
              </tfoot>
            </table>
          </div>
          {branchId !== "all" && <button onClick={() => setBranchId("all")} type="button" className="border-t border-brand-border px-5 py-3 text-xs font-bold text-brand-blue hover:underline">Show all branches</button>}
        </DashboardPanel>

        <DashboardPanel title="Pending approvals" subtitle={products.status === "live" ? "Pricing requests from Neon · company-wide" : products.status === "preview" ? "Sample pricing requests awaiting Owner review" : "Waiting for a verified Products Lambda response"} icon={ClipboardCheck}>
          <ol className="divide-y divide-brand-border">
            {products.approvals.map((item) => (
              <li className="px-5 py-3.5" key={item.id}>
                <div className="flex items-center justify-between gap-2"><span className="font-mono text-[11px] font-bold text-brand-blue">{item.id}</span><span className="text-[11px] text-brand-muted">{products.status === "live" ? (item.createdAt ? new Date(item.createdAt).toLocaleDateString("en-EG", { timeZone: "Africa/Cairo" }) : "") : item.age}</span></div>
                <p className="mt-1.5 text-sm font-bold text-brand-navy">{item.title}</p>
                <p className="mt-1 text-xs leading-5 text-brand-muted">{item.subtitle}</p>
                <div className="mt-2"><DashboardBadge tone="yellow">{item.kind}</DashboardBadge></div>
              </li>
            ))}
          </ol>
          {products.approvals.length === 0 && <p className="p-6 text-sm text-brand-muted">{products.status === "live" ? "No pricing proposals awaiting Owner review." : "Pricing approvals will appear when the Products Lambda is connected."}</p>}
          <div className="border-t border-brand-border p-4"><DashboardLink to="/owner/approvals" subtle>Open Approvals Center preview</DashboardLink></div>
        </DashboardPanel>
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.15fr)_minmax(290px,1fr)]">
        <DashboardPanel title="Quick access" subtitle="Continue work in available modules" icon={Tags}>
          <div className="flex flex-wrap gap-2.5 p-5 sm:p-6">
            <DashboardLink to="/products/catalogue">Product Catalogue</DashboardLink>
            <DashboardLink to="/products/details">Product Pricing</DashboardLink>
            <DashboardLink to="/products/repricing">Bulk Repricing</DashboardLink>
            <DashboardLink to="/sales/reports">Profit Analytics</DashboardLink>
            <DashboardLink to="/owner/settings">Settings & User Management</DashboardLink>
          </div>
        </DashboardPanel>
        <DashboardPanel title="Recent business activity" subtitle="Illustrative cross-team events" icon={Activity}>
          <ul className="divide-y divide-brand-border">
            {DEMO_OWNER_ACTIVITY.map((event) => (
              <li className="flex items-start gap-3 px-5 py-3.5" key={event.id}>
                <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-brand-teal" />
                <div className="min-w-0 flex-1"><p className="text-sm font-bold text-brand-navy">{event.title}</p><p className="mt-1 text-xs leading-5 text-brand-muted">{event.detail}</p></div>
                <time className="shrink-0 text-[11px] text-brand-muted">{event.time}</time>
              </li>
            ))}
          </ul>
        </DashboardPanel>
      </div>
    </main>
  );
}
