import { useEffect, useMemo, useState } from "react";
import { Store, Package, AlertTriangle, PackageX, Search, ClipboardList, Plus, X, ShieldAlert, RefreshCw, } from "lucide-react";
import "../WarehouseInventoryReorder/inventory-theme.css";
import { useAuth } from "../../../hooks/useAuth.js";
import { inventoryFetch } from "../../../services/inventoryFetch.js";

const LOCATION = "MAIN";

const statusStyles = {
  "In Stock": "bg-emerald-50 text-emerald-700",
  "Low Stock": "bg-amber-50 text-amber-700",
  "Out of Stock": "bg-rose-50 text-rose-700",
};

function statusOf(product) {
  const available = product.onHand - product.reserved;
  if (available <= 0) return "Out of Stock";
  if (available <= product.reorderPoint) return "Low Stock";
  return "In Stock";
}

function SummaryCard({ label, value, Icon, color }) {
  return (
    <div className="inventory-stat-card p-5">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-sm text-slate-500">{label}</p>
          <p className="mt-2 text-3xl font-bold text-[#14213D]">{value}</p>
        </div>
        <div className={`rounded-xl p-3 ${color}`}><Icon size={21} /></div>
      </div>
    </div>
  );
}

export default function ShopInventoryRequests() {
  const { getAccessToken } = useAuth();
  const [products, setProducts] = useState([]);
  const [shopName, setShopName] = useState("Main Branch");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const [tab, setTab] = useState("stock");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [quantities, setQuantities] = useState({});
  const [reason, setReason] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    async function loadStock() {
      setLoading(true);
      setError("");
      try {
        const res = await inventoryFetch(`/shops/${LOCATION}/stock`, {
          signal: controller.signal, getAccessToken,
        });
        if (!res.ok) throw new Error(`Shop Inventory API returned HTTP ${res.status}`);
        const data = await res.json();
        if (!Array.isArray(data.products) || data.shop?.code !== LOCATION) {
          throw new Error("Unexpected Shop Inventory API response");
        }
        if (!controller.signal.aborted) {
          setProducts(data.products);
          setShopName(data.shop.name);
        }
      } catch (err) {
        if (!controller.signal.aborted) setError(err.message);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    loadStock();
    return () => controller.abort();
  }, [reload, getAccessToken]);

  const filtered = useMemo(() => products.filter(p => {
    const term = search.trim().toLowerCase();
    return (p.name.toLowerCase().includes(term) || p.sku.toLowerCase().includes(term)) &&
      (statusFilter === "All" || statusOf(p) === statusFilter);
  }), [products, search, statusFilter]);

  const totalAvailable = products.reduce((sum, p) => sum + p.onHand - p.reserved, 0);
  const lowStockCount = products.filter(p => statusOf(p) === "Low Stock").length;
  const outOfStockCount = products.filter(p => statusOf(p) === "Out of Stock").length;
  const chosen = products.filter(p => Number(quantities[p.id]) > 0);

  function updateQuantity(productId, value) {
    setQuantities(current => ({ ...current, [productId]: value }));
  }

  return (
    <main className="inventory-page min-h-screen">
      <div className="mx-auto max-w-7xl px-5 py-8 lg:px-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-slate-500">Inventory / {shopName}</p>
            <h1 className="mt-2 text-2xl font-bold tracking-tight md:text-3xl">Shop Inventory & Requests</h1>
            <p className="mt-2 text-sm text-slate-500">Monitor shop stock and prepare requests for warehouse replenishment.</p>
          </div>
        
<button
  type="button"
  onClick={() => setReload(n => n + 1)}
  className="shop-refresh-button"
>
  <RefreshCw size={16} />
  Refresh stock
</button>

        </div>

        <section className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <SummaryCard label="Total Products" value={products.length} Icon={Package} color="bg-blue-50 text-blue-700"/>
          <SummaryCard label="Available Units" value={totalAvailable} Icon={Store} color="bg-indigo-50 text-indigo-700"/>
          <SummaryCard label="Low Stock" value={lowStockCount} Icon={AlertTriangle} color="bg-amber-50 text-amber-700"/>
          <SummaryCard label="Out of Stock" value={outOfStockCount} Icon={PackageX} color="bg-rose-50 text-rose-700"/>
        </section>

        <div className="mt-8 flex gap-7 border-b border-slate-200">
          {[["stock", "Shop Stock"], ["request", "New Stock Request"], ["history", "Request History"]].map(([key, label]) => (
            <button type="button" key={key} onClick={() => setTab(key)}
              className={`border-b-2 pb-4 text-sm font-semibold ${tab === key
                ? "border-[#FCA311] text-[#14213D]"
                : "border-transparent text-slate-400 hover:text-slate-700"}`}>
              {label}
            </button>
          ))}
        </div>

        {loading && <p role="status" className="mt-6 text-sm text-slate-500">Loading shop stock...</p>}
        {error && <div role="alert" className="mt-6 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">{error}</div>}

        {tab === "stock" && !loading && !error && <>
          <section className="mt-6 flex flex-wrap gap-3">
            <div className="relative min-w-[230px] flex-1">
              <Search size={18} className="absolute left-4 top-3.5 text-slate-400"/>
              <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search product or SKU..."
                className="w-full rounded-xl border border-slate-200 bg-white py-3 pl-11 pr-4 text-sm outline-none focus:border-blue-400"/>
            </div>
            <select aria-label="Filter stock status" value={statusFilter} onChange={e => setStatusFilter(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm">
              {["All", "In Stock", "Low Stock", "Out of Stock"].map(s => <option key={s} value={s}>{s === "All" ? "All Statuses" : s}</option>)}
            </select>
          </section>
          <section className="inventory-table-card mt-5 overflow-hidden">
            <div className="border-b border-slate-100 px-6 py-5">
              <h2 className="font-bold">{shopName} Stock</h2>
              <p className="mt-1 text-xs text-slate-500">{filtered.length} matching products</p>
            </div>
            <div className="overflow-x-auto"><table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr>
                {["Product", "On Hand", "Reserved", "Available", "Reorder Point", "Status"].map(t => <th key={t} className="px-5 py-4">{t}</th>)}
              </tr></thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map(p => <tr key={p.id} className="hover:bg-slate-50">
                  <td className="px-5 py-4"><span className="font-semibold">{p.name}</span><p className="text-xs text-slate-400">{p.sku} · {p.category}</p></td>
                  <td className="px-5 py-4">{p.onHand}</td>
                  <td className="px-5 py-4">{p.reserved}</td>
                  <td className="px-5 py-4 font-semibold">{p.onHand-p.reserved}</td>
                  <td className="px-5 py-4">{p.reorderPoint}</td>
                  <td className="px-5 py-4"><span className={`rounded-full px-3 py-1 text-xs font-semibold ${statusStyles[statusOf(p)]}`}>{statusOf(p)}</span></td>
                </tr>)}
                {filtered.length === 0 && <tr><td colSpan={6} className="px-5 py-12 text-center text-slate-500">No matching products.</td></tr>}
              </tbody>
            </table></div>
          </section>
        </>}

        {tab === "request" && !loading && !error && <section className="inventory-table-card mt-6 p-6">
          <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            <ShieldAlert size={20} className="shrink-0"/>
            <p><strong>Draft mode:</strong> You can prepare a request, but submission is disabled until Cognito authentication and shop authorization are connected.</p>
          </div>
          <h2 className="mt-6 text-lg font-bold">Select products to request</h2>
          <p className="mt-1 text-sm text-slate-500">Enter a positive quantity for each product you need.</p>
          <div className="mt-4 space-y-3">
            {products.map(p => <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-4">
              <div><p className="font-semibold">{p.name}</p><p className="text-xs text-slate-500">{p.sku} · Available: {p.onHand-p.reserved}</p></div>
              <label className="flex items-center gap-2 text-sm">Request quantity
                <input aria-label={`Quantity for ${p.name}`} type="number" min="0" step="1"
                  value={quantities[p.id] ?? ""} onChange={e => updateQuantity(p.id, e.target.value)}
                  className="w-24 rounded-lg border border-slate-200 px-3 py-2"/>
              </label>
            </div>)}
          </div>
          <label className="mt-6 block text-sm font-semibold">Reason (optional)
            <textarea maxLength={500} rows={3} value={reason} onChange={e => setReason(e.target.value)}
              placeholder="Why is this stock needed?" className="mt-2 w-full rounded-xl border border-slate-200 p-3 font-normal"/>
          </label>
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-5">
            <p className="text-sm text-slate-500">{chosen.length} selected products · {chosen.reduce((n,p)=>n+Number(quantities[p.id]),0)} requested units</p>
            <button type="button" disabled title="Requires authentication and authorization"
              className="cursor-not-allowed rounded-xl bg-slate-200 px-5 py-3 text-sm font-semibold text-slate-500">Submit Request (authentication required)</button>
          </div>
        </section>}

        {tab === "history" && <section className="inventory-table-card mt-6 p-8 text-center">
          <ClipboardList className="mx-auto text-slate-400" size={32}/>
          <h2 className="mt-3 font-bold">Request History</h2>
          <p className="mt-2 text-sm text-slate-500">Request history becomes available after the signed-in user's shop access is verified.</p>
          <p className="mt-1 text-xs text-slate-400">This view is protected, not empty: the API currently returns HTTP 401 until authentication is configured.</p>
        </section>}

        <p className="mt-6 text-center text-xs text-slate-400">Team 15 · Shop Inventory · Development environment</p>
      </div>
    </main>
  );
}
