import {
  ArrowDownRight, ArrowRight, ArrowUpRight, CheckSquare2, ClipboardList,
  FileClock, ListChecks, Search, ShieldCheck, Tags
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import { usePricingAccess } from "../../../context/PricingAccessContext.jsx";
import { makePricingApi } from "../../../services/pricingApi.js";
import { formatMoneyCents, parseMoneyCents, previewAdjustedPrice } from "../shared/pricingMath.js";
import {
  fieldClass, LoadFailure, MissingBackend, PricingPageHeader,
  PricingPreviewNotice, PricingStat
} from "../shared/PricingUi.jsx";
import { usePricingCatalogue } from "../shared/usePricingCatalogue.js";

const cash = (cents) => `EGP ${formatMoneyCents(cents)}`;

function Stage({ number, name, description, current = false }) {
  return (
    <div className="flex min-w-0 items-start gap-3">
      <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-extrabold ${current ? "bg-brand-orange text-brand-navy" : "bg-slate-100 text-slate-500"}`}>{number}</span>
      <div><p className="text-sm font-bold text-brand-navy">{name}</p><p className="mt-0.5 text-xs text-brand-muted">{description}</p></div>
    </div>
  );
}

export default function BulkRepricing() {
  const { products, categories, loading, error, refresh } = usePricingCatalogue();
  const { authenticated, role, getAccessToken } = usePricingAccess();
  const api = useMemo(() => makePricingApi(getAccessToken), [getAccessToken]);
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [selectedIds, setSelectedIds] = useState([]);
  const [mode, setMode] = useState("PERCENT");
  const [direction, setDirection] = useState("INCREASE");
  const [amount, setAmount] = useState("10");
  const [reason, setReason] = useState("");
  const [previewOpen, setPreviewOpen] = useState(false);
  const [backendPreview, setBackendPreview] = useState(null);
  const [batches, setBatches] = useState([]);
  const [expandedBatchId, setExpandedBatchId] = useState(null);
  const [expandedBatch, setExpandedBatch] = useState(null);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [loadingBatches, setLoadingBatches] = useState(false);
  const [busy, setBusy] = useState(false);
  const [apiError, setApiError] = useState("");
  const [feedback, setFeedback] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    setBatches([]);
    setApiError("");
    if (!authenticated) {
      setLoadingBatches(false);
      setExpandedBatchId(null);
      setExpandedBatch(null);
      return;
    }
    const controller = new AbortController();
    let current = true;
    setLoadingBatches(true);
    api.listBatches(controller.signal).then((result) => {
      if (current) setBatches(result.batches ?? []);
    }).catch((cause) => {
      if (current && cause.name !== "AbortError") setApiError(cause.message);
    }).finally(() => {
      if (current) setLoadingBatches(false);
    });
    return () => { current = false; controller.abort(); };
  }, [authenticated, api, refreshKey]);

  useEffect(() => {
    const currentIds = new Set(products.map((product) => product.id));
    setSelectedIds((previous) => previous.filter((id) => currentIds.has(id)));
  }, [products]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return products.filter((product) =>
      (categoryFilter === "ALL" || product.category === categoryFilter) &&
      [product.name, product.sku, product.barcode, product.category]
        .some((value) => String(value ?? "").toLowerCase().includes(term))
    );
  }, [products, categoryFilter, search]);

  const filteredPriced = filtered.filter((product) => Number(product.selling_price) > 0);
  const visibleAllSelected = filteredPriced.length > 0 && filteredPriced.every((product) => selectedIds.includes(product.id));
  const selected = products.filter((product) => selectedIds.includes(product.id));
  const previewRows = useMemo(() => selected.map((product) => {
    const currentCents = parseMoneyCents(product.selling_price);
    return {
      product,
      currentCents,
      result: previewAdjustedPrice(currentCents, mode, direction, amount)
    };
  }), [selected, mode, direction, amount]);

  const displayRows = authenticated && backendPreview
    ? backendPreview.items.map((item) => {
      const currentCents = parseMoneyCents(item.old_price);
      const proposedCents = parseMoneyCents(item.proposed_price);
      return {
        product: { name: item.name ?? "Product not found", sku: item.sku ?? item.product_id },
        currentCents,
        minimumPrice: item.minimum_price,
        margin: item.gross_margin_percent,
        result: {
          valid: item.valid,
          proposedCents,
          deltaCents: proposedCents !== null && currentCents !== null
            ? proposedCents - currentCents : 0,
          reason: item.reason
        }
      };
    })
    : previewRows;
  const validRows = displayRows.filter((row) => row.result.valid);
  const blockedRows = displayRows.filter((row) => !row.result.valid);
  const totalOld = validRows.reduce((sum, row) => sum + row.currentCents, 0);
  const totalNew = validRows.reduce((sum, row) => sum + row.result.proposedCents, 0);
  const pricedCount = products.filter((product) => Number(product.selling_price) > 0).length;

  function invalidatePreview() {
    setPreviewOpen(false);
    setBackendPreview(null);
  }

  function toggleSelection(id) {
    setSelectedIds((previous) => previous.includes(id)
      ? previous.filter((value) => value !== id)
      : [...previous, id]);
    invalidatePreview();
  }

  function toggleAllVisible() {
    const visibleIds = new Set(filteredPriced.map((product) => product.id));
    setSelectedIds((previous) => visibleAllSelected
      ? previous.filter((id) => !visibleIds.has(id))
      : [...new Set([...previous, ...visibleIds])]);
    invalidatePreview();
  }

  const selection = () => ({
    product_ids: selected.map((product) => product.id),
    adjustment: { mode, direction, amount }
  });

  async function generatePreview() {
    setApiError("");
    setFeedback("");
    if (!selected.length) {
      setApiError("Select at least one priced product from Step 1 before validating an adjustment.");
      return;
    }
    if (!authenticated) {
      setPreviewOpen(true);
      return;
    }
    setBusy(true);
    invalidatePreview();
    try {
      const result = await api.preview(selection());
      setBackendPreview(result);
      setPreviewOpen(true);
    } catch (cause) {
      setApiError(cause.message);
    } finally {
      setBusy(false);
    }
  }

  async function createDraft() {
    if (busy) return;
    if (!authenticated) {
      setApiError("Sign in with Cognito to save a repricing draft.");
      return;
    }
    if (!selected.length) {
      setApiError("Select at least one priced product in Step 1 before creating a draft.");
      return;
    }
    if (reason.trim().length < 5 || reason.trim().length > 500) {
      setApiError("A repricing reason must contain between 5 and 500 characters.");
      return;
    }
    setBusy(true);
    setApiError("");
    try {
      // The server checks current cost, receipt and margin policy again.
      // Never save a stale calculation after other inventory/price changes.
      const freshPreview = await api.preview(selection());
      setBackendPreview(freshPreview);
      setPreviewOpen(true);
      if (!freshPreview.can_submit) {
        setApiError("The backend rejected one or more products. Read the reason for each invalid row in Step 3; no draft was saved.");
        return;
      }
      const result = await api.createBatch({ ...selection(), reason: reason.trim() });
      setFeedback(`Draft ${result.batch.id.slice(0, 8)}… saved. Submit it from the batch list below.`);
      invalidatePreview();
      setRefreshKey((value) => value + 1);
    } catch (cause) {
      setApiError(cause.message);
      invalidatePreview();
    } finally {
      setBusy(false);
    }
  }

  async function inspectBatch(batch) {
    if (!authenticated || loadingDetails) return;
    if (expandedBatchId === batch.id) {
      setExpandedBatchId(null);
      setExpandedBatch(null);
      return;
    }
    setExpandedBatchId(batch.id);
    setExpandedBatch(null);
    setLoadingDetails(true);
    setApiError("");
    try {
      const response = await api.batchDetails(batch.id);
      setExpandedBatch(response.batch);
    } catch (cause) {
      setApiError(cause.message);
    } finally {
      setLoadingDetails(false);
    }
  }

  async function actOnBatch(batch, action) {
    if (!authenticated || busy) return;
    let rejectionReason;
    if (action === "reject") {
      rejectionReason = window.prompt("Why are you rejecting this batch? (5–500 characters)");
      if (rejectionReason === null) return;
      if (rejectionReason.trim().length < 5 || rejectionReason.trim().length > 500) {
        setApiError("Rejection reason must contain 5–500 characters.");
        return;
      }
    }
    if (action === "apply" &&
        !window.confirm("Apply ALL approved prices to Neon? This action changes product selling prices and records history.")) {
      return;
    }
    setBusy(true);
    setApiError("");
    setFeedback("");
    try {
      const result = action === "reject"
        ? await api.reject(batch.id, rejectionReason)
        : await api[action](batch.id);
      setFeedback(`Batch ${batch.id.slice(0, 8)}… is now ${result.batch.status}.`);
      setExpandedBatchId(null);
      setExpandedBatch(null);
      setRefreshKey((value) => value + 1);
      if (action === "apply") {
        refresh();
        invalidatePreview();
      }
    } catch (cause) {
      setApiError(cause.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="space-y-6 text-brand-ink">
      <PricingPageHeader
        eyebrow="Product management / batch pricing"
        title="Bulk Repricing"
        description="Select priced products, simulate one adjustment across the group, and prepare an Owner approval proposal."
        onRefresh={() => { refresh(); setRefreshKey((key) => key + 1); }} loading={loading || loadingBatches}
      />
      <PricingPreviewNotice authenticated={authenticated} />

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Batch pricing overview">
        <PricingStat label="Active products" value={loading || error ? "—" : products.length} accent="border-l-brand-blue" />
        <PricingStat label="Priced candidates" value={loading || error ? "—" : pricedCount} hint="Still subject to backend receipt and cost checks" accent="border-l-brand-teal" />
        <PricingStat label="Unpriced products" value={loading || error ? "—" : products.length - pricedCount} hint="Need stock receipt and cost" accent="border-l-brand-orange" />
        <PricingStat label="Selected for draft" value={loading || error ? "—" : selected.length} accent="border-l-brand-purple" />
      </section>

      {error && <LoadFailure message={error} />}
      {apiError && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">{apiError}</div>}
      {feedback && <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">{feedback}</div>}

      <section className="rounded-2xl border border-brand-border bg-white p-5 shadow-sm sm:p-6" aria-label="Repricing workflow">
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
          <Stage number="01" name="Choose products" description="Search and select active products" current />
          <Stage number="02" name="Set adjustment" description="Percentage or fixed EGP amount" />
          <Stage number="03" name="Review preview" description="Compare proposed prices and warnings" />
          <Stage number="04" name="Owner approval" description={authenticated ? "Review, then apply approved prices" : "Available after Cognito sign-in"} />
        </div>
      </section>

      <section className="overflow-hidden rounded-2xl border border-brand-border bg-white shadow-sm" aria-labelledby="batch-products-title">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-brand-border p-5 sm:p-6">
          <div>
            <div className="flex items-center gap-2 text-brand-blue"><ListChecks size={19} /><p className="text-xs font-bold uppercase tracking-widest">Step 1</p></div>
            <h2 id="batch-products-title" className="mt-2 text-xl font-extrabold text-brand-navy">Select products for this batch</h2>
            <p className="mt-1 text-sm text-brand-muted">Zero-priced products are shown, but cannot be included until their initial cost and price are established.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={toggleAllVisible} disabled={!filteredPriced.length}
              className="rounded-xl border border-brand-border px-4 py-2.5 text-xs font-semibold text-brand-navy hover:bg-slate-50 disabled:opacity-40">
              {visibleAllSelected ? "Deselect visible" : "Select visible priced"}
            </button>
            <button type="button" onClick={() => { setSelectedIds([]); invalidatePreview(); }} disabled={!selected.length}
              className="rounded-xl border border-brand-border px-4 py-2.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-40">Clear all</button>
          </div>
        </div>
        <div className="grid gap-3 border-b border-brand-border p-5 md:grid-cols-[minmax(0,1fr)_220px] sm:p-6">
          <label className="relative block">
            <span className="sr-only">Find products</span>
            <Search size={18} className="pointer-events-none absolute left-3 top-3 text-slate-400" />
            <input type="search" className={`${fieldClass} pl-10`} value={search} onChange={(event) => setSearch(event.target.value)}
              placeholder="Search name, SKU, barcode or category" />
          </label>
          <label className="block">
            <span className="sr-only">Filter by category</span>
            <select className={fieldClass} value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)}>
              <option value="ALL">All categories</option>
              {categories.map((category) => <option key={category} value={category}>{category}</option>)}
            </select>
          </label>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th scope="col" className="w-16 px-5 py-3.5">Select</th>
                <th scope="col" className="px-5 py-3.5">Product</th>
                <th scope="col" className="px-5 py-3.5">SKU</th>
                <th scope="col" className="px-5 py-3.5">Category</th>
                <th scope="col" className="px-5 py-3.5 text-right">Current price</th>
                <th scope="col" className="px-5 py-3.5">Availability for draft</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((product) => {
                const priced = Number(product.selling_price) > 0;
                return (
                  <tr key={product.id} className={selectedIds.includes(product.id) ? "bg-amber-50/60" : "hover:bg-slate-50"}>
                    <td className="px-5 py-4">
                      <input type="checkbox" aria-label={`Select ${product.name}`} checked={selectedIds.includes(product.id)}
                        onChange={() => toggleSelection(product.id)} disabled={!priced}
                        className="h-4 w-4 accent-amber-500 disabled:cursor-not-allowed" />
                    </td>
                    <td className="px-5 py-4 font-semibold text-brand-navy">{product.name}</td>
                    <td className="px-5 py-4 font-mono text-xs text-slate-600">{product.sku}</td>
                    <td className="px-5 py-4 text-slate-600">{product.category}</td>
                    <td className="px-5 py-4 text-right font-semibold tabular-nums">{cash(parseMoneyCents(product.selling_price))}</td>
                    <td className="px-5 py-4"><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${priced ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}`}>
                      {priced ? "Validation required" : "Initial price pending"}
                    </span></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {loading && <p className="p-5 text-sm text-brand-muted">Loading products...</p>}
          {!loading && !error && filtered.length === 0 && (
            <p className="p-10 text-center text-sm text-brand-muted">No products match your filters.</p>
          )}
        </div>
        <div className="border-t border-brand-border px-5 py-3 text-xs text-brand-muted">
          {selected.length} selected · {filtered.length} of {products.length} active products displayed
        </div>
      </section>

      <section className="rounded-2xl border border-brand-border bg-white shadow-sm" aria-labelledby="adjustment-title">
        <div className="border-b border-brand-border p-5 sm:p-6">
          <div className="flex items-center gap-2 text-brand-blue"><Tags size={19} /><p className="text-xs font-bold uppercase tracking-widest">Step 2</p></div>
          <h2 id="adjustment-title" className="mt-2 text-xl font-extrabold text-brand-navy">Choose a pricing adjustment</h2>
          <p className="mt-1 text-sm text-brand-muted">{authenticated
            ? "Backend validates each selected product against its cost and active Owner rule."
            : "The adjustment applies to every selected product in the local preview only."}</p>
        </div>
        <div className="grid gap-6 p-5 lg:grid-cols-2 sm:p-6">
          <div className="space-y-4">
            <div>
              <p className="mb-2 text-sm font-semibold text-brand-navy">Adjustment direction</p>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={() => { setDirection("INCREASE"); invalidatePreview(); }}
                  aria-pressed={direction === "INCREASE"} className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-3 text-sm font-bold ${direction === "INCREASE" ? "border-teal-500 bg-teal-50 text-teal-800" : "border-brand-border text-slate-600"}`}>
                  <ArrowUpRight size={18} /> Increase
                </button>
                <button type="button" onClick={() => { setDirection("DECREASE"); invalidatePreview(); }}
                  aria-pressed={direction === "DECREASE"} className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-3 text-sm font-bold ${direction === "DECREASE" ? "border-rose-400 bg-rose-50 text-rose-800" : "border-brand-border text-slate-600"}`}>
                  <ArrowDownRight size={18} /> Decrease
                </button>
              </div>
            </div>
            <label className="block text-sm font-semibold text-brand-navy">Adjustment method
              <select className={`mt-1.5 ${fieldClass}`} value={mode} onChange={(event) => { setMode(event.target.value); invalidatePreview(); }}>
                <option value="PERCENT">Percentage (%)</option>
                <option value="FIXED">Fixed amount (EGP)</option>
              </select>
            </label>
            <label className="block text-sm font-semibold text-brand-navy">
              {mode === "PERCENT" ? "Percentage value" : "Amount in EGP"}
              <div className="relative mt-1.5">
                <input className={`${fieldClass} pr-14`} value={amount} onChange={(event) => { setAmount(event.target.value); invalidatePreview(); }}
                  inputMode="decimal" placeholder={mode === "PERCENT" ? "e.g. 10" : "e.g. 5.00"} />
                <span className="absolute right-4 top-2.5 text-sm font-bold text-brand-muted">{mode === "PERCENT" ? "%" : "EGP"}</span>
              </div>
            </label>
          </div>
          <div className="space-y-4">
            <label className="block text-sm font-semibold text-brand-navy">Reason for repricing
              <textarea className={`mt-1.5 ${fieldClass} min-h-32 resize-y`} maxLength={500} value={reason}
                onChange={(event) => setReason(event.target.value)} placeholder="e.g. Supplier cost change, seasonal adjustment, or updated pricing strategy" />
              <span className={`mt-1 block text-right text-xs font-normal ${reason.trim().length > 0 && reason.trim().length < 5 ? "text-amber-800" : "text-brand-muted"}`}>
                {reason.length}/500 characters · minimum 5
              </span>
            </label>
            <p className="text-xs leading-5 text-brand-muted">{authenticated
              ? "A submitted batch requires Owner approval. Only the Owner can apply the prices after approval."
              : "Reasons remain local and no draft can be saved until Cognito sign-in is connected."}</p>
            <button type="button" onClick={generatePreview} disabled={busy}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-brand-orange px-5 py-3 text-sm font-bold text-brand-navy shadow-sm transition enabled:hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-40">
              <CheckSquare2 size={17} /> {busy ? "Validating..." : authenticated ? "Validate" : "Preview"} {selected.length || ""} selected price{selected.length === 1 ? "" : "s"}
            </button>
          </div>
        </div>
      </section>

      <section className="overflow-hidden rounded-2xl border border-brand-border bg-white shadow-sm" aria-labelledby="batch-preview-title">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-brand-border p-5 sm:p-6">
          <div>
            <div className="flex items-center gap-2 text-brand-blue"><ClipboardList size={19}/><p className="text-xs font-bold uppercase tracking-widest">Step 3</p></div>
            <h2 id="batch-preview-title" className="mt-2 text-xl font-extrabold text-brand-navy">Review proposed changes</h2>
            <p className="mt-1 text-sm text-brand-muted">{authenticated
              ? "Preview results come from the pricing API, including margin and receipt checks."
              : "Numbers below are simulated; no margin rules or stock costs have been fetched."}</p>
          </div>
          <span className="rounded-full bg-amber-100 px-3 py-1.5 text-xs font-bold text-amber-800">Not approved · Not saved</span>
        </div>
        {!previewOpen ? (
          <div className="flex flex-col items-center justify-center p-12 text-center">
            <FileClock size={34} className="text-brand-muted" />
            <p className="mt-3 font-bold text-brand-navy">No preview generated yet</p>
            <p className="mt-1 max-w-md text-sm text-brand-muted">Select products, choose an adjustment and click {authenticated ? "Validate" : "Preview"} to see price calculations.</p>
          </div>
        ) : (
          <>
            <div className="grid gap-3 border-b border-brand-border bg-slate-50/70 p-5 sm:grid-cols-3 sm:p-6">
              <div><p className="text-xs font-semibold text-brand-muted">Valid price calculations</p><p className="mt-1 text-2xl font-extrabold text-brand-navy">{validRows.length}</p></div>
              <div><p className="text-xs font-semibold text-brand-muted">Invalid calculations</p><p className="mt-1 text-2xl font-extrabold text-rose-700">{blockedRows.length}</p></div>
              <div><p className="text-xs font-semibold text-brand-muted">Sum of price changes*</p><p className={`mt-1 text-2xl font-extrabold tabular-nums ${totalNew - totalOld < 0 ? "text-rose-700" : "text-teal-700"}`}>
                {totalNew - totalOld > 0 ? "+" : ""}{cash(totalNew - totalOld)}
              </p></div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[730px] text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr><th className="px-5 py-3.5">Product</th><th className="px-5 py-3.5 text-right">Current</th><th className="px-5 py-3.5 text-right">Proposed</th><th className="px-5 py-3.5 text-right">Change</th><th className="px-5 py-3.5">Validation</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {displayRows.map(({ product, currentCents, result, minimumPrice, margin }, index) => (
                    <tr key={product.sku || index}>
                      <td className="px-5 py-4"><p className="font-bold text-brand-navy">{product.name}</p><p className="mt-1 font-mono text-xs text-brand-muted">{product.sku}</p></td>
                      <td className="px-5 py-4 text-right tabular-nums">{cash(currentCents)}</td>
                      <td className="px-5 py-4 text-right font-bold tabular-nums text-brand-navy">{result.proposedCents !== null ? cash(result.proposedCents) : "—"}</td>
                      <td className="px-5 py-4 text-right tabular-nums">{result.proposedCents !== null ? `${result.deltaCents > 0 ? "+" : ""}${cash(result.deltaCents)}` : "—"}</td>
                      <td className="px-5 py-4">{result.valid ? (
                        <span className="inline-flex rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-semibold text-emerald-800">
                          {authenticated ? `Margin ${margin}% · Min EGP ${minimumPrice}` : "Cost/rules pending"}
                        </span>
                      ) : (
                        <span className="text-xs font-semibold text-rose-700">{result.reason}</span>
                      )}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="border-t border-brand-border px-5 py-3 text-xs text-brand-muted">*Sum of per-unit price differences, not revenue or profit. {authenticated ? "All changes are still uncommitted until approved and applied by an Owner." : "Margin compliance cannot be confirmed without each product's authoritative cost and Owner rule."}</div>
          </>
        )}
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        <section className="rounded-2xl border border-brand-border bg-white p-5 shadow-sm sm:p-6">
          <div className="mb-4 flex items-center gap-2"><ShieldCheck size={20} className="text-brand-teal"/><h2 className="text-lg font-extrabold text-brand-navy">Step 4 · Owner approval</h2></div>
          <div className="mb-4 grid grid-cols-5 items-center gap-1 text-center text-[10px] font-bold text-brand-muted">
            <span className="rounded-lg bg-brand-orange-soft px-1 py-2 text-amber-900">DRAFT</span><ArrowRight size={13} className="mx-auto"/>
            <span className="rounded-lg bg-slate-100 px-1 py-2">SUBMITTED</span><ArrowRight size={13} className="mx-auto"/>
            <span className="rounded-lg bg-slate-100 px-1 py-2">APPROVED</span>
          </div>
          {!authenticated && (
            <MissingBackend title="Cognito connection required">All batch endpoints are implemented. Creating, submitting, approving and applying a batch requires a verified access token.</MissingBackend>
          )}
          {authenticated && (
            <p className="rounded-xl bg-slate-50 p-3 text-sm text-brand-muted">
              The backend checked the proposed prices and costs. Save a draft here, then submit it from Batch history. Owner approval and application are separate actions.
            </p>
          )}
          <button type="button" onClick={createDraft}
            disabled={busy}
            className="mt-4 w-full rounded-xl bg-brand-orange px-4 py-3 text-sm font-extrabold text-brand-navy disabled:cursor-not-allowed disabled:opacity-50">
            {busy ? "Saving..." : "Create repricing DRAFT"}
          </button>
          <p className="mt-2 text-xs leading-5 text-brand-muted">Click to run the latest server validation. A draft is saved only if all selected products pass; otherwise the validation reasons appear in Step 3.</p>
          {authenticated && backendPreview && !backendPreview.can_submit && (
            <p className="mt-2 text-xs font-semibold text-rose-700">Fix every invalid preview row before creating a batch.</p>
          )}
        </section>
        <section className="rounded-2xl border border-brand-border bg-white p-5 shadow-sm sm:p-6">
          <div className="mb-4 flex items-center gap-2"><FileClock size={20} className="text-brand-blue"/><h2 className="text-lg font-extrabold text-brand-navy">Batch history & status</h2></div>
          {!authenticated ? (
            <MissingBackend title="Available after Cognito">Only signed-in Product Managers and Owners can view batches. Managers see their own proposals; Owners see all proposals.</MissingBackend>
          ) : loadingBatches ? (
            <p className="text-sm text-brand-muted">Loading batches...</p>
          ) : !batches.length ? (
            <p className="text-sm text-brand-muted">No repricing batches yet. Create a draft above.</p>
          ) : (
            <ul className="max-h-80 space-y-3 overflow-y-auto">
              {batches.map((batch) => (
                <li key={batch.id} className="rounded-xl border border-brand-border p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-bold text-brand-navy">{batch.item_count} product{batch.item_count === 1 ? "" : "s"} · {batch.status}</p>
                      <p className="mt-0.5 text-xs text-brand-muted">{batch.requested_by_name} · {new Date(batch.created_at).toLocaleString()}</p>
                    </div>
                    <span className="rounded-lg bg-slate-100 px-2 py-1 font-mono text-xs text-brand-muted">{batch.id.slice(0, 8)}…</span>
                  </div>
                  <p className="mt-2 text-xs text-slate-600">{batch.reason}</p>
                  {batch.review_reason && <p className="mt-1 text-xs text-rose-700">Review: {batch.review_reason}</p>}
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button type="button" disabled={loadingDetails || busy} onClick={() => inspectBatch(batch)}
                      className="rounded-lg border border-brand-border px-3 py-1.5 text-xs font-bold text-brand-blue disabled:opacity-40">
                      {expandedBatchId === batch.id ? "Hide item details" : "Review item details"}
                    </button>
                    {batch.status === "DRAFT" && (
                      <button type="button" disabled={busy} onClick={() => actOnBatch(batch, "submit")}
                        className="rounded-lg bg-brand-navy px-3 py-1.5 text-xs font-bold text-white disabled:opacity-40">Submit for review</button>
                    )}
                    {role === "OWNER" && expandedBatchId === batch.id && expandedBatch && batch.status === "SUBMITTED" && (
                      <>
                        <button type="button" disabled={busy} onClick={() => actOnBatch(batch, "approve")}
                          className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white disabled:opacity-40">Approve</button>
                        <button type="button" disabled={busy} onClick={() => actOnBatch(batch, "reject")}
                          className="rounded-lg border border-rose-200 px-3 py-1.5 text-xs font-bold text-rose-700 disabled:opacity-40">Reject</button>
                      </>
                    )}
                    {role === "OWNER" && expandedBatchId === batch.id && expandedBatch && batch.status === "APPROVED" && (
                      <button type="button" disabled={busy} onClick={() => actOnBatch(batch, "apply")}
                        className="rounded-lg bg-brand-orange px-3 py-1.5 text-xs font-bold text-brand-navy disabled:opacity-40">Apply prices to Neon</button>
                    )}
                  </div>
                  {expandedBatchId === batch.id && (
                    <div className="mt-3 overflow-x-auto rounded-lg bg-slate-50 p-2">
                      {loadingDetails ? <p className="p-2 text-xs text-brand-muted">Loading item details...</p> : expandedBatch ? (
                        <table className="w-full min-w-[460px] text-left text-xs">
                          <thead><tr className="text-slate-500"><th className="p-2">Product</th><th className="p-2">Old EGP</th><th className="p-2">Proposed EGP</th><th className="p-2">Recorded cost</th></tr></thead>
                          <tbody className="divide-y divide-brand-border">
                            {expandedBatch.items.map((item) => (
                              <tr key={item.id}><td className="p-2 font-semibold text-brand-navy">{item.name} <span className="font-normal text-slate-500">({item.sku})</span></td>
                                <td className="p-2 tabular-nums">{item.old_price}</td><td className="p-2 font-bold tabular-nums">{item.proposed_price}</td>
                                <td className="p-2 tabular-nums">{item.cost_snapshot}</td></tr>
                            ))}
                          </tbody>
                        </table>
                      ) : <p className="p-2 text-xs text-rose-700">Could not load the batch items. Try again before approving.</p>}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
          <Link to="/products/details" className="mt-4 inline-flex items-center gap-2 text-sm font-bold text-brand-blue hover:underline">
            Work on one product instead <ArrowRight size={16} />
          </Link>
        </section>
      </div>
    </main>
  );
}
