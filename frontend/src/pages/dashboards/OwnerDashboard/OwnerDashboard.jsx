import { useEffect, useState } from "react";
import {
  Activity, BarChart3, BellRing, Building2, ClipboardCheck,
  Coins, ShoppingBag, Sparkles, Store, Tags, TrendingUp,
  TriangleAlert
} from "lucide-react";
import DashboardHeader from "../../../components/dashboards/DashboardHeader.jsx";
import { useProductDashboard } from "../../../hooks/useProductDashboard.js";
import { useSalesApi } from "../../../hooks/useSalesApi.js";
import { OWNER_PERIODS, activityTime, activityTitle, sliceLabel, topShop } from "./ownerDashboard.js";
import {
  DashboardBadge, DashboardBarChart, DashboardKpi,
  DashboardLink, DashboardPanel, DashboardProductStatusNotice, moneyEGP
} from "../shared/DashboardUi.jsx";

const filterClass = "rounded-xl border border-brand-border bg-white px-4 py-2.5 text-sm font-semibold text-brand-navy outline-none focus:border-brand-blue focus:ring-2 focus:ring-blue-100";

export default function OwnerDashboard() {
  const [period, setPeriod] = useState("week");
  const [branchId, setBranchId] = useState("all");
  const products = useProductDashboard();
  const salesApi = useSalesApi();
  // Real sales figures from the Sales service (Neon), reloaded when the period, shop or refresh changes.
  const [sales, setSales] = useState({ loading: true, error: null, data: null, updatedAt: null });
  const [reload, setReload] = useState(0);
  const isOwner = products.authenticated && products.role === "OWNER";
  useEffect(() => {
    if (!isOwner) return undefined;
    let active = true;
    setSales((current) => ({ ...current, loading: true, error: null }));
    salesApi.getOwnerDashboard({ period, shopId: branchId === "all" ? undefined : branchId })
      .then((data) => { if (active) setSales({ loading: false, error: null, data, updatedAt: Date.now() }); })
      .catch((error) => { if (active) setSales({ loading: false, error: error.message, data: null, updatedAt: null }); });
    return () => { active = false; };
  }, [salesApi, isOwner, period, branchId, reload]);

  const data = sales.data;
  const shops = data?.shops ?? [];
  const rows = data?.byShop ?? [];
  const totals = data?.totals;
  const leader = topShop(rows);
  const selectedName = branchId === "all" ? "All shops" : shops.find((shop) => shop.id === branchId)?.name ?? "Selected shop";
  const show = (value, format = (number) => number) => (totals ? format(value) : "—");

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
        updatedAt={sales.updatedAt ?? products.updatedAt}
        lastRefreshAt={products.lastRefreshAt}
        refreshing={products.status === "loading" || sales.loading}
        onRefresh={() => { products.refresh(); setReload((value) => value + 1); }}
      />

      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-brand-border bg-white p-4 shadow-sm sm:p-5">
        <div>
          <p className="text-sm font-bold text-brand-navy">Business performance</p>
          <p className="mt-1 text-xs text-brand-muted">Live figures from completed sales and processed returns in Neon.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="owner-branch" className="sr-only">Filter owner dashboard by shop</label>
          <select id="owner-branch" className={filterClass} value={branchId} onChange={(event) => setBranchId(event.target.value)}>
            <option value="all">All shops</option>
            {shops.map((shop) => <option value={shop.id} key={shop.id}>{shop.name}</option>)}
          </select>
          <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1" role="group" aria-label="Reporting period">
            {Object.entries(OWNER_PERIODS).map(([value, label]) => (
              <button key={value} type="button" onClick={() => setPeriod(value)} aria-pressed={period === value}
                className={`rounded-lg px-3 py-2 text-xs font-bold transition ${period === value ? "bg-white text-brand-navy shadow-sm" : "text-brand-muted hover:text-brand-navy"}`}>
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {sales.error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900">Sales figures could not be loaded: {sales.error}</p>}

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Owner key performance indicators">
        <DashboardKpi title="Net sales" value={show(totals?.netSales, moneyEGP)} caption={`${OWNER_PERIODS[period]} · ${selectedName} · after returns`} icon={ShoppingBag} accent="blue" />
        <DashboardKpi title="Gross profit" value={show(totals?.grossProfit, moneyEGP)} caption={totals?.margin ? `${Number(totals.margin).toFixed(1)}% margin · before operating expenses` : "Before operating expenses"} icon={Coins} accent="teal" />
        <DashboardKpi title="Completed sales" value={show(totals?.completedSales, (count) => count.toLocaleString("en-EG"))} caption="Completed checkouts in this period" icon={BarChart3} accent="purple" />
        <DashboardKpi title="Low-stock alerts" value={show(totals?.lowStock)} caption="Products at or below their reorder point now" icon={TriangleAlert} accent="amber" />
      </section>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.65fr)_minmax(290px,1fr)]">
        <DashboardPanel title="Revenue performance" subtitle={`Net sales · ${selectedName} · ${OWNER_PERIODS[period]}`} icon={TrendingUp}>
          <DashboardBarChart labels={(data?.chart ?? []).map((slice) => sliceLabel(slice.from, period, data.timezone))} values={(data?.chart ?? []).map((slice) => Number(slice.netSales))} />
        </DashboardPanel>

        <DashboardPanel title="Operations snapshot" subtitle="Business indicators that need your attention" icon={Activity}>
          <div className="space-y-4 p-5 sm:p-6">
            <div className="flex items-center justify-between gap-3 rounded-xl bg-brand-canvas p-4">
              <div><p className="text-xs font-semibold text-brand-muted">Selected locations</p><p className="mt-1 text-2xl font-black text-brand-navy">{rows.length}</p></div>
              <Store size={28} className="text-brand-blue" />
            </div>
            <div className="flex items-start gap-3 rounded-xl border border-amber-100 bg-amber-50 p-4">
              <BellRing size={19} className="mt-0.5 shrink-0 text-amber-700" />
              <div><p className="text-sm font-bold text-brand-navy">{products.approvalCount ?? "—"} pricing proposals awaiting review</p><p className="mt-1 text-xs leading-5 text-slate-600">{products.status === "live" ? "Live Neon · " : products.status === "preview" ? "Sample · " : "Awaiting Products Lambda · "}Company-wide approvals are not affected by the branch filter.</p></div>
            </div>
            <div className="flex items-start gap-3 rounded-xl border border-teal-100 bg-teal-50 p-4">
              <Sparkles size={19} className="mt-0.5 shrink-0 text-teal-700" />
              <div><p className="text-sm font-bold text-brand-navy">{leader ? `${leader.name} leads net sales` : "No sales in this period yet"}</p><p className="mt-1 text-xs leading-5 text-slate-600">Based on completed sales and processed returns in the selected period.</p></div>
            </div>
          </div>
        </DashboardPanel>
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.65fr)_minmax(290px,1fr)]">
        <DashboardPanel title="Shop performance" subtitle="Net sales, gross profit, completed sales and low-stock alerts per shop" icon={Building2}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[580px] text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-brand-muted">
                <tr><th className="px-5 py-3.5">Shop</th><th className="px-5 py-3.5 text-right">Net sales</th><th className="px-5 py-3.5 text-right">Gross profit</th><th className="px-5 py-3.5 text-right">Sales</th><th className="px-5 py-3.5 text-center">Low stock</th></tr>
              </thead>
              <tbody className="divide-y divide-brand-border">
                {rows.map((shop) => (
                  <tr key={shop.id} className="hover:bg-slate-50">
                    <td className="px-5 py-4 font-bold text-brand-navy">{shop.name}</td>
                    <td className="px-5 py-4 text-right font-semibold tabular-nums">{moneyEGP(shop.netSales)}</td>
                    <td className="px-5 py-4 text-right tabular-nums text-teal-700">{moneyEGP(shop.grossProfit)}</td>
                    <td className="px-5 py-4 text-right tabular-nums">{shop.completedSales}</td>
                    <td className="px-5 py-4 text-center"><DashboardBadge tone={shop.lowStock > 3 ? "red" : shop.lowStock > 0 ? "yellow" : "green"}>{shop.lowStock} alerts</DashboardBadge></td>
                  </tr>
                ))}
                {rows.length === 0 && <tr><td colSpan={5} className="px-5 py-6 text-center text-sm text-brand-muted">{sales.loading ? "Loading shops…" : "No shops to show."}</td></tr>}
              </tbody>
              <tfoot className="border-t border-brand-border bg-slate-50 font-extrabold text-brand-navy">
                <tr><td className="px-5 py-3.5">Total</td><td className="px-5 py-3.5 text-right tabular-nums">{show(totals?.netSales, moneyEGP)}</td><td className="px-5 py-3.5 text-right tabular-nums">{show(totals?.grossProfit, moneyEGP)}</td><td className="px-5 py-3.5 text-right tabular-nums">{show(totals?.completedSales)}</td><td className="px-5 py-3.5 text-center">{show(totals?.lowStock)}</td></tr>
              </tfoot>
            </table>
          </div>
          {branchId !== "all" && <button onClick={() => setBranchId("all")} type="button" className="border-t border-brand-border px-5 py-3 text-xs font-bold text-brand-blue hover:underline">Show all shops</button>}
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
            <DashboardLink to="/sales/reports">Profit Reports</DashboardLink>
            <DashboardLink to="/owner/settings">Settings & User Management</DashboardLink>
          </div>
        </DashboardPanel>
        <DashboardPanel title="Recent business activity" subtitle="Latest audited actions from every service" icon={Activity}>
          <ul className="divide-y divide-brand-border">
            {(data?.activity ?? []).map((event) => (
              <li className="flex items-start gap-3 px-5 py-3.5" key={event.id}>
                <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-brand-teal" />
                <div className="min-w-0 flex-1"><p className="text-sm font-bold text-brand-navy">{activityTitle(event.operation)}</p><p className="mt-1 text-xs leading-5 text-brand-muted">{[event.shopName ?? "Company", event.actorName].filter(Boolean).join(" · ")}</p></div>
                <time className="shrink-0 text-[11px] text-brand-muted" dateTime={event.at}>{activityTime(event.at, new Date(), data.timezone)}</time>
              </li>
            ))}
          </ul>
          {data && data.activity.length === 0 && <p className="p-6 text-sm text-brand-muted">No activity recorded yet.</p>}
        </DashboardPanel>
      </div>
    </main>
  );
}
