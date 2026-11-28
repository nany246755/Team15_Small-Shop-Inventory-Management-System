import { useEffect, useMemo, useState } from "react";
import { Warehouse, Package, AlertTriangle, PackageX, Search, ChevronDown, ChevronRight, X, TrendingUp, Truck, Clock, Info, } from "lucide-react";
import "./inventory-theme.css";
import { useAuth } from "../../../hooks/useAuth.js";
import { inventoryFetch } from "../../../services/inventoryFetch.js";

function getAvailable(product) {
  return product.onHand - product.reserved;
}

function getStatus(product) {
  const available = getAvailable(product);

  if (available <= 0) return "Out of Stock";
  if (available <= product.reorderPoint) return "Low Stock";
  return "In Stock";
}

function StatusBadge({ status }) {
  const styles = {
    "In Stock": "bg-emerald-50 text-emerald-700",
    "Low Stock": "bg-amber-50 text-amber-700",
    "Out of Stock": "bg-rose-50 text-rose-700",
  };

  return (
    <span className={`inline-flex rounded-full px-3 py-1
      text-xs font-semibold ${styles[status]}`}>
      {status}
    </span>
  );
}

function StatCard({ icon: Icon, label, value, detail, color }) {
  return (
    <div className="inventory-stat-card p-5">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-sm text-slate-500">{label}</p>
          <h3 className="mt-2 text-3xl font-bold tracking-tight
            text-[#14213D]">
            {value}
          </h3>
          <p className="mt-2 text-xs text-slate-500">{detail}</p>
        </div>
        <div className={`rounded-xl p-3 ${color}`}>
          <Icon size={21} />
        </div>
      </div>
    </div>
  );
}

function ProductDetails({ product, onClose }) {
  if (!product) return null;

  const available = getAvailable(product);
  const status = getStatus(product);

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end
        bg-slate-950/40"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Warehouse product details"
        className="h-full w-full max-w-md overflow-y-auto bg-white
          p-6 shadow-2xl"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold">Product Details</h2>
          <button
            onClick={onClose}
            aria-label="Close details"
            className="rounded-lg p-2 hover:bg-slate-100"
          >
            <X size={20} />
          </button>
        </div>

        <div className="mt-8 rounded-xl bg-slate-50 p-5">
          <Package className="mb-4 text-slate-400" size={36} />
          <h3 className="text-lg font-bold">{product.name}</h3>
          <p className="mt-1 text-sm text-slate-500">
            {product.sku} · {product.category}
          </p>
          <div className="mt-4">
            <StatusBadge status={status} />
          </div>
        </div>

        <h4 className="mt-7 font-semibold">Stock Information</h4>

        <div className="mt-3 divide-y divide-slate-100
          rounded-xl border border-slate-200 px-4">
          {[
            ["On hand", product.onHand],
            ["Reserved", product.reserved],
            ["Available", available],
            ["Reorder point", product.reorderPoint],

          ].map(([label, value]) => (
            <div
              key={label}
              className="flex justify-between py-4 text-sm"
            >
              <span className="text-slate-500">{label}</span>
              <span className="font-semibold">{value}</span>
            </div>
          ))}
        </div>

        <div className="mt-6 rounded-xl border border-blue-100
          bg-blue-50 p-4 text-sm text-blue-800">
          <Info size={18} className="mb-2" />
          This is a read-only view of warehouse stock fetched
          from the Inventory API and Neon PostgreSQL.
          See Reorder Planning for supplier and demand information.
        </div>
      </aside>
    </div>
  );
}

export default function WarehouseInventoryReorder() {
const { getAccessToken } = useAuth();

const [products, setProducts] = useState([]);
const [loading, setLoading] = useState(true);
const [error, setError] = useState(null);
const [replenishmentData, setReplenishmentData] = useState(null);
const [replenishmentLoading, setReplenishmentLoading] = useState(false);
const [replenishmentError, setReplenishmentError] = useState(null);
const [activeTab, setActiveTab] = useState("inventory");


useEffect(() => {
  const controller = new AbortController();

  async function loadWarehouseStock() {
    try {
      setLoading(true);
      setError(null);

      const response = await inventoryFetch(
        "/locations/CENTRAL_WAREHOUSE/stock",
        { signal: controller.signal, getAccessToken }
      );

      if (!response.ok) {
        throw new Error("Failed to load warehouse inventory");
      }

      const data = await response.json();

      if (!Array.isArray(data.products)) {
        throw new Error("Invalid warehouse stock API response");
      }
      if (!controller.signal.aborted) {
        setProducts(data.products);
      }
    } catch (err) {
      if (err.name !== "AbortError") {
        setError(err.message);
      }
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }

  loadWarehouseStock();

  return () => controller.abort();
}, [getAccessToken]);
 
  
useEffect(() => {
  if (activeTab !== "replenishment") return;

  const controller = new AbortController();

  async function loadReplenishment() {
    setReplenishmentLoading(true);
    setReplenishmentError(null);

    try {
      const response = await inventoryFetch(
        "/replenishment?locationCode=CENTRAL_WAREHOUSE",
        { signal: controller.signal, getAccessToken }
      );

      if (!response.ok) {
        throw new Error(
          `Failed to load replenishment data (${response.status})`
        );
      }

      const data = await response.json();

      if (!Array.isArray(data.recommendations)) {
        throw new Error("Invalid replenishment API response");
      }

      if (!controller.signal.aborted) {
        setReplenishmentData(data);
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        setReplenishmentError(err.message);
      }
    } finally {
      if (!controller.signal.aborted) {
        setReplenishmentLoading(false);
      }
    }
  }

  loadReplenishment();

  return () => controller.abort();
}, [activeTab, getAccessToken]);


  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [categoryFilter, setCategoryFilter] = useState("All");
  const [selectedProduct, setSelectedProduct] = useState(null);


  const categories = [
    "All",
    ...new Set(products.map((p) => p.category)),
  ];

  const filteredProducts = useMemo(() => {
    return products.filter((product) => {
      const term = search.trim().toLowerCase();
      const matchesSearch =
        product.name.toLowerCase().includes(term) ||
        product.sku.toLowerCase().includes(term);

      const matchesStatus =
        statusFilter === "All" ||
        getStatus(product) === statusFilter;

      const matchesCategory =
        categoryFilter === "All" ||
        product.category === categoryFilter;

      return matchesSearch && matchesStatus && matchesCategory;
    });
  }, [products, search, statusFilter, categoryFilter]);

  const lowStockCount = products.filter(
    (p) => getStatus(p) === "Low Stock"
  ).length;

  const outOfStockCount = products.filter(
    (p) => getStatus(p) === "Out of Stock"
  ).length;

  const totalAvailable = products.reduce(
    (total, p) => total + getAvailable(p), 0
  );

  return (
    <main className="inventory-page min-h-screen">
      <div className="mx-auto max-w-7xl px-5 py-8 lg:px-8">
        <div className="flex flex-wrap items-start
          justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-slate-500">
              Inventory / Central Warehouse
            </p>
            <h1 className="mt-2 text-2xl font-bold tracking-tight
              md:text-3xl">
              Warehouse Inventory & Reorder Planning
            </h1>
            <p className="mt-2 text-sm text-slate-500">
              Monitor central warehouse stock and review
              replenishment needs.
            </p>
          </div>

          <div className="rounded-xl border border-slate-200
            bg-white px-4 py-3 text-sm shadow-sm">
            <div className="flex items-center gap-2 font-semibold">
              <Warehouse size={17} />
              Central Warehouse
              <ChevronDown size={15} className="text-slate-400" />
            </div>
            <p className="mt-1 text-xs text-slate-400">
              Fixed location · Warehouse only
            </p>
          </div>
        </div>

        {/* Summary cards */}
        <section className="mt-8 grid grid-cols-1 gap-4
          sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            icon={Package}
            label="Total Products"
            value={products.length}
            detail="Unique warehouse products"
            color="bg-blue-50 text-blue-700"
          />
          <StatCard
            icon={Warehouse}
            label="Available Units"
            value={totalAvailable}
            detail="On hand minus reserved"
            color="bg-indigo-50 text-indigo-700"
          />
          <StatCard
            icon={AlertTriangle}
            label="Low Stock"
            value={lowStockCount}
            detail="At or below reorder point"
            color="bg-amber-50 text-amber-700"
          />
          <StatCard
            icon={PackageX}
            label="Out of Stock"
            value={outOfStockCount}
            detail="Zero available units"
            color="bg-rose-50 text-rose-700"
          />
        </section>

        {/* Tabs */}
        <div className="mt-8 flex gap-7 border-b
          border-slate-200">
          {[
            ["inventory", "Warehouse Stock"],
            ["replenishment", "Reorder Planning"],
          ].map(([key, label]) => (
            <button
              key={key}
              onClick={() => setActiveTab(key)}
              className={`border-b-2 pb-4 text-sm font-semibold
                transition-colors ${
                  activeTab === key
                    ? "border-[#FCA311] text-[#14213D]"
                    : "border-transparent text-slate-400 hover:text-slate-700"
                }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Filters apply only to the Warehouse Stock tab. */}
        {activeTab === "inventory" && (
        <section className="mt-6 flex flex-wrap gap-3">
          <div className="relative min-w-[230px] flex-1">
            <Search
              size={18}
              className="absolute left-4 top-3.5
                text-slate-400"
            />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by product name or SKU..."
              className="w-full rounded-xl border border-slate-200
                bg-white py-3 pl-11 pr-4 text-sm outline-none
                focus:border-blue-400"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Filter by category"
            className="rounded-xl border border-slate-200
              bg-white px-4 py-3 text-sm outline-none"
          >
            {categories.map((category) => (
              <option key={category} value={category}>
                {category === "All" ? "All Categories" : category}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter by status"
            className="rounded-xl border border-slate-200
              bg-white px-4 py-3 text-sm outline-none"
          >
            {["All", "In Stock", "Low Stock", "Out of Stock"]
              .map((status) => (
                <option key={status} value={status}>
                  {status === "All" ? "All Statuses" : status}
                </option>
              ))}
          </select>
        </section>
        )}

{activeTab === "inventory" && loading && (
  <p role="status" className="mt-5 text-sm text-slate-500">
    Loading warehouse inventory...
  </p>
)}

{activeTab === "inventory" && error && (
  <div
    role="alert"
    className="mt-5 rounded-xl border border-red-200
      bg-red-50 p-4 text-sm text-red-700"
  >
    Unable to load inventory: {error}
  </div>
)}

        {activeTab === "inventory" ? (
          <section className="inventory-table-card mt-5 overflow-hidden">
            <div className="flex items-center justify-between
              border-b border-slate-100 px-6 py-5">
              <div>
                <h2 className="font-bold">Warehouse Stock</h2>
                <p className="mt-1 text-xs text-slate-500">
                  {filteredProducts.length} matching products
                </p>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs
                  uppercase tracking-wide text-slate-500">
                  <tr>
                    {[
                      "Product", "On Hand", "Reserved",
                      "Available", "Reorder Point",
                      "Status", "",
                    ].map((name) => (
                      <th key={name} className="px-5 py-4 font-semibold">
                        {name}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredProducts.map((product) => (
                    <tr key={product.id}
                      className="hover:bg-slate-50">
                      <td className="px-5 py-4">
                        <p className="font-semibold">
                          {product.name}
                        </p>
                        <p className="mt-1 text-xs text-slate-400">
                          {product.sku} · {product.category}
                        </p>
                      </td>
                      <td className="px-5 py-4">{product.onHand}</td>
                      <td className="px-5 py-4">{product.reserved}</td>
                      <td className="px-5 py-4 font-bold">
                        {getAvailable(product)}
                      </td>
                      <td className="px-5 py-4">
                        {product.reorderPoint}
                      </td>
                      <td className="px-5 py-4">
                        <StatusBadge status={getStatus(product)} />
                      </td>
                      <td className="px-5 py-4">
                        <button
                          onClick={() => setSelectedProduct(product)}
                          aria-label={`View ${product.name}`}
                          className="rounded-lg p-2 hover:bg-slate-100"
                        >
                          <ChevronRight size={19} />
                        </button>
                      </td>
                    </tr>
                  ))}
                  {!loading && !error && filteredProducts.length === 0 && (
                    <tr>
                      <td colSpan={7}
                        className="px-5 py-14 text-center
                          text-slate-500">
                        No warehouse products found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        ) : (
          <section className="mt-5 space-y-5">
            <div className="rounded-2xl border border-blue-100 bg-blue-50 p-5">
              <div className="flex items-start gap-3">
                <TrendingUp className="shrink-0 text-blue-700" size={22} />
                <div>
                  <h2 className="font-bold text-blue-950">
                    Warehouse Reorder Planning
                  </h2>
                  <p className="mt-2 text-sm text-blue-800">
                    Recommendations use available warehouse stock, reorder
                    points, completed sales demand, supplier lead time, and
                    minimum order quantity.
                  </p>
                  {replenishmentData && (
                    <p className="mt-3 text-xs text-blue-700">
                      Demand window: {replenishmentData.demandWindowDays} days
                      {" · "}Safety buffer: {replenishmentData.safetyBufferDays} days
                    </p>
                  )}
                </div>
              </div>
            </div>

            {replenishmentLoading && (
              <div role="status" className="rounded-xl border border-slate-200 bg-white p-8 text-center text-slate-500">
                Loading replenishment recommendations...
              </div>
            )}

            {!replenishmentLoading && replenishmentError && (
              <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-700">
                Unable to load replenishment data: {replenishmentError}
              </div>
            )}

            {!replenishmentLoading && !replenishmentError && replenishmentData && (
              <>
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="text-sm font-semibold text-[#17243D]">
                    Calculation Status
                  </p>
                  <p className="mt-1 text-sm text-slate-600">
                    {replenishmentData.calculationStatus === "CALCULATED"
                      ? "All current recommendations have enough planning data."
                      : "Some recommendations require additional supplier or sales information."}
                  </p>
                </div>

                {replenishmentData.recommendations.length === 0 && (
                  <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-slate-500">
                    No warehouse products currently require replenishment.
                  </div>
                )}

                {replenishmentData.recommendations.map((product) => {
                  const planningMessages = {
                    READY: "The suggested quantity is calculated using the available planning data.",
                    MISSING_SUPPLIER_LEAD_TIME:
                      "A supplier lead time is required to calculate a recommended quantity.",
                    INSUFFICIENT_DEMAND_HISTORY:
                      "No completed sales were found in the selected demand window.",
                    MISSING_MIN_ORDER_QTY:
                      "A valid supplier minimum order quantity is required.",
                  };
                  const ready = product.planningStatus === "READY";

                  return (
                    <div
                      key={product.productId}
                      className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <h3 className="text-lg font-bold text-[#17243D]">
                            {product.name}
                          </h3>
                          <p className="mt-1 text-xs text-slate-500">
                            {product.sku}
                          </p>
                        </div>
                        <StatusBadge status={product.status} />
                      </div>

                      <div className="mt-5 grid grid-cols-2 gap-5 border-t border-slate-100 pt-5 md:grid-cols-3">
                        <div>
                          <p className="text-xs text-slate-500">Available Stock</p>
                          <p className="mt-1 text-xl font-bold">{product.available}</p>
                        </div>
                        <div>
                          <p className="text-xs text-slate-500">Reorder Point</p>
                          <p className="mt-1 text-xl font-bold">{product.reorderPoint}</p>
                        </div>
                        <div>
                          <p className="text-xs text-slate-500">Units Sold (30 Days)</p>
                          <p className="mt-1 text-xl font-bold">
                            {product.unitsSold30Days ?? "—"}
                          </p>
                        </div>
                        <div>
                          <p className="flex items-center gap-1 text-xs text-slate-500">
                            <Clock size={14} /> Supplier Lead Time
                          </p>
                          <p className="mt-1 font-semibold">
                            {product.leadTimeDays == null
                              ? "Unavailable"
                              : `${product.leadTimeDays} days`}
                          </p>
                        </div>
                        <div>
                          <p className="text-xs text-slate-500">Minimum Order Quantity</p>
                          <p className="mt-1 font-semibold">
                            {product.minimumOrderQty == null
                              ? "Unavailable"
                              : `${product.minimumOrderQty} units`}
                          </p>
                        </div>
                        <div>
                          <p className="flex items-center gap-1 text-xs text-slate-500">
                            <Truck size={14} /> Suggested Order
                          </p>
                          <p className="mt-1 text-xl font-bold text-[#C57F00]">
                            {product.suggestedQty == null
                              ? "Pending"
                              : `${product.suggestedQty} units`}
                          </p>
                        </div>
                      </div>

                      <div className={`mt-5 rounded-xl p-4 text-sm ${
                        ready
                          ? "bg-emerald-50 text-emerald-800"
                          : "bg-amber-50 text-amber-800"
                      }`}>
                        <p className="font-semibold">
                          {ready ? "Recommendation Ready" : "Additional Information Required"}
                        </p>
                        <p className="mt-1">
                          {planningMessages[product.planningStatus] ??
                            "Replenishment planning data is incomplete."}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </>
            )}
          </section>
        )}

        <p className="mt-6 text-center text-xs text-slate-400">
          Team 15 · Inventory Management · Development environment
        </p>
      </div>

      <ProductDetails
        product={selectedProduct}
        onClose={() => setSelectedProduct(null)}
      />
    </main>
  );
}
