import {
  ArrowRight, Calculator, CheckCircle2, ClipboardList, Clock3, PackageSearch,
  Search, ShieldCheck, Tags, TrendingUp, XCircle
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import { usePricingAccess } from "../../../context/PricingAccessContext.jsx";
import { makePricingApi } from "../../../services/pricingApi.js";
import Modal from "../../sales/shared/Modal.jsx";
import {
  formatMoneyCents, marginPercent, minimumPriceCents,
  parseMargin, parseMoneyCents, parseUnitCostTenThousandths
} from "../shared/pricingMath.js";
import {
  fieldClass, LoadFailure, MissingBackend, PricingPageHeader,
  PricingPreviewNotice, PricingStat
} from "../shared/PricingUi.jsx";
import { usePricingCatalogue } from "../shared/usePricingCatalogue.js";

const egp = (value) => `EGP ${formatMoneyCents(value)}`;

function Detail({ label, value, mono = false }) {
  return (
    <div className="min-w-0 rounded-xl bg-slate-50 px-4 py-3">
      <p className="text-xs font-medium text-brand-muted">{label}</p>
      <p className={`mt-1 break-all text-sm font-semibold text-brand-navy ${mono ? "font-mono" : ""}`}>{value}</p>
    </div>
  );
}

export default function ProductDetailsPricing() {
  const { products, categories, loading, error, refresh } = usePricingCatalogue();
  const { authenticated, role, getAccessToken } = usePricingAccess();
  const isOwner = authenticated && role === "OWNER";
  const isProductManager = authenticated && role === "PRODUCT_MANAGER";
  const api = useMemo(() => makePricingApi(getAccessToken), [getAccessToken]);
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [onlyUnpriced, setOnlyUnpriced] = useState(false);
  const [selectedId, setSelectedId] = useState("");
  const [draftPrice, setDraftPrice] = useState("");
  const [demoCost, setDemoCost] = useState("");
  const [demoMin, setDemoMin] = useState("");
  const [demoTarget, setDemoTarget] = useState("");
  const [reason, setReason] = useState("");
  const [ruleMinDraft, setRuleMinDraft] = useState("");
  const [ruleTargetDraft, setRuleTargetDraft] = useState("");
  const [details, setDetails] = useState(null);
  const [history, setHistory] = useState([]);
  const [pricingLoading, setPricingLoading] = useState(false);
  const [pricingError, setPricingError] = useState("");
  const [backendPreview, setBackendPreview] = useState(null);
  const [savedBatch, setSavedBatch] = useState(null);
  const [working, setWorking] = useState(false);
  const [ruleWorking, setRuleWorking] = useState(false);
  const [pendingRule, setPendingRule] = useState(null);
  const [ruleError, setRuleError] = useState("");
  const [message, setMessage] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    setDetails(null);
    setHistory([]);
    setBackendPreview(null);
    setSavedBatch(null);
    setPricingError("");
    if (!authenticated || !selectedId) {
      setPricingLoading(false);
      return;
    }
    const controller = new AbortController();
    let current = true;
    setPricingLoading(true);
    Promise.all([
      api.productDetails(selectedId, controller.signal),
      api.priceHistory(selectedId, controller.signal)
    ]).then(([pricing, changes]) => {
      if (!current) return;
      setDetails(pricing);
      setHistory(changes.history ?? []);
    }).catch((cause) => {
      if (current && cause.name !== "AbortError") setPricingError(cause.message);
    }).finally(() => {
      if (current) setPricingLoading(false);
    });
    return () => { current = false; controller.abort(); };
  }, [authenticated, selectedId, api, refreshKey]);

  useEffect(() => {
    if (!products.length) {
      setSelectedId("");
      return;
    }
    setSelectedId((current) => products.some((p) => p.id === current) ? current : products[0].id);
  }, [products]);

  const selected = products.find((product) => product.id === selectedId) ?? null;
  useEffect(() => {
    setDraftPrice(selected ? String(selected.selling_price) : "");
    setDemoCost("");
    setDemoMin("");
    setDemoTarget("");
    setReason("");
    setMessage("");
    setRuleError("");
  }, [selectedId, selected?.selling_price]);

  const matches = useMemo(() => {
    const term = search.trim().toLowerCase();
    return products.filter((product) =>
      (categoryFilter === "ALL" || product.category === categoryFilter) &&
      (!onlyUnpriced || Number(product.selling_price) === 0) &&
      [product.name, product.sku, product.barcode, product.category]
        .some((part) => String(part ?? "").toLowerCase().includes(term))
    );
  }, [products, search, categoryFilter, onlyUnpriced]);

  const currentPrice = selected
    ? parseMoneyCents(details?.product?.selling_price ?? selected.selling_price) : null;
  const proposedPrice = parseMoneyCents(draftPrice);
  const rule = authenticated ? details?.pricing_rule : null;
  useEffect(() => {
    setRuleMinDraft(rule ? String(rule.minimum_margin_percent) : "");
    setRuleTargetDraft(rule ? String(rule.target_margin_percent) : "");
  }, [selectedId, rule?.id, rule?.updated_at]);
  const effectiveCost = authenticated ? details?.product?.moving_average_cost ?? "" : demoCost;
  const effectiveMinimum = authenticated ? rule?.minimum_margin_percent ?? "" : demoMin;
  const effectiveTarget = authenticated ? rule?.target_margin_percent ?? "" : demoTarget;
  const cost = parseUnitCostTenThousandths(effectiveCost);
  const minimumMargin = parseMargin(effectiveMinimum);
  const targetMargin = parseMargin(effectiveTarget);
  const hasRecordedCost = Boolean(details?.product?.has_receipt && cost !== null && cost > 0);
  // A zero database cost before the first receipt is not a real 100% margin.
  const previewCost = authenticated && !hasRecordedCost ? null : cost;
  const calculatedMargin = marginPercent(proposedPrice, previewCost);
  const minimumPrice = minimumPriceCents(previewCost, minimumMargin);
  const targetPrice = minimumPriceCents(previewCost, targetMargin);
  const currentMargin = marginPercent(currentPrice, hasRecordedCost ? cost : null);
  const policiesValid = minimumMargin !== null && targetMargin !== null && targetMargin >= minimumMargin;
  const meetsMinimum = calculatedMargin !== null && minimumMargin !== null && calculatedMargin + 1e-9 >= minimumMargin;
  const hasDemoEvaluation = previewCost !== null && policiesValid && proposedPrice !== null && proposedPrice > 0;
  const pendingCount = products.filter((product) => Number(product.selling_price) === 0).length;

  function refreshAll() {
    refresh();
    setRefreshKey((key) => key + 1);
  }

  async function validateWithBackend() {
    if (!isProductManager || !selected) return;
    if (proposedPrice === null || proposedPrice <= 0) {
      setMessage("Enter a positive price in EGP with no more than two decimal places (for example, 165.00).");
      setBackendPreview(null);
      return;
    }
    setWorking(true);
    setMessage("");
    setBackendPreview(null);
    try {
      const result = await api.preview({
        items: [{ product_id: selected.id, proposed_price: draftPrice }]
      });
      setBackendPreview(result);
    } catch (cause) {
      setMessage(cause.message);
    } finally {
      setWorking(false);
    }
  }

  async function createDraft() {
    if (!isProductManager || !selected || working) return;
    if (proposedPrice === null || proposedPrice <= 0) {
      setMessage("Enter a positive price in EGP with no more than two decimal places before creating a draft.");
      return;
    }
    if (reason.trim().length < 5 || reason.trim().length > 500) {
      setMessage("Explain the price change in 5–500 characters before creating a draft.");
      return;
    }
    setWorking(true);
    setMessage("");
    try {
      // Always revalidate: an earlier preview may be stale after a stock
      // receipt, policy update, or another price change.
      const freshPreview = await api.preview({
        items: [{ product_id: selected.id, proposed_price: draftPrice }]
      });
      setBackendPreview(freshPreview);
      if (!freshPreview.can_submit) {
        setMessage(freshPreview.items?.filter((item) => !item.valid)
          .map((item) => item.reason).filter(Boolean).join(" ") ||
          "The server cannot accept this price yet. Check receipt, cost and margin requirements.");
        return;
      }
      const result = await api.createIndividual(selected.id, {
        proposed_price: draftPrice,
        reason: reason.trim()
      });
      setSavedBatch(result.batch);
      setMessage("Draft saved in Neon. Submit it for Owner review when ready.");
    } catch (cause) {
      setBackendPreview(null);
      setMessage(cause.message);
    } finally {
      setWorking(false);
    }
  }

  async function submitDraft() {
    if (!isProductManager || savedBatch?.status !== "DRAFT") return;
    setWorking(true);
    setMessage("");
    try {
      const result = await api.submit(savedBatch.id);
      setSavedBatch(result.batch);
      setMessage("Proposal submitted for Owner approval. The selling price has not changed.");
    } catch (cause) {
      setMessage(cause.message);
    } finally {
      setWorking(false);
    }
  }

  function confirmCategoryRule() {
    if (!isOwner || !selected || ruleWorking) return;
    const minimum = parseMargin(ruleMinDraft);
    const target = parseMargin(ruleTargetDraft);
    setRuleError("");
    setPendingRule({
      category: selected.category,
      minimum: ruleMinDraft.trim(),
      target: ruleTargetDraft.trim(),
      valid: minimum !== null && target !== null && target >= minimum
    });
  }

  async function saveCategoryRule(event) {
    event.preventDefault();
    if (!isOwner || !pendingRule?.valid || ruleWorking) return;
    const dialog = event.currentTarget.closest("dialog");
    const { category, minimum, target } = pendingRule;
    setRuleWorking(true);
    setRuleError("");
    try {
      await api.setRule(category, {
        minimum_margin_percent: minimum,
        target_margin_percent: target
      });
      dialog.close();
      setPendingRule(null);
      setMessage(`Owner rule for ${category} saved. Revalidate prices against the new policy.`);
      setRefreshKey((key) => key + 1);
    } catch (cause) {
      setRuleError(cause.message);
    } finally {
      setRuleWorking(false);
    }
  }

  return (
    <main className="space-y-6 text-brand-ink">
      <PricingPageHeader
        eyebrow={isOwner ? "Owner management / pricing policy" : "Product management / individual pricing"}
        title="Product Details & Pricing"
        description={isOwner
          ? "Inspect product pricing, maintain category margin policy, and review submitted proposals."
          : "Inspect products, check recorded costs and category margins, and prepare prices for Owner approval."}
        onRefresh={refreshAll} loading={loading || pricingLoading}
      />
      {!authenticated && <PricingPreviewNotice />}

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Pricing overview">
        <PricingStat label="Active products" value={loading || error ? "—" : products.length} accent="border-l-brand-blue" />
        <PricingStat label="Awaiting first price" value={loading || error ? "—" : pendingCount} hint="Price is EGP 0.00" accent="border-l-brand-orange" />
        <PricingStat label="Already priced" value={loading || error ? "—" : products.length - pendingCount} accent="border-l-brand-teal" />
        <PricingStat label="Active categories" value={loading || error ? "—" : categories.length} accent="border-l-brand-purple" />
      </section>

      {error && <LoadFailure message={error} />}

      <div className="grid items-start gap-5 xl:grid-cols-[340px_minmax(0,1fr)]">
        <section className="overflow-hidden rounded-2xl border border-brand-border bg-white shadow-sm" aria-labelledby="product-picker-title">
          <div className="border-b border-brand-border p-5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 id="product-picker-title" className="text-lg font-extrabold text-brand-navy">Choose a product</h2>
                <p className="mt-1 text-xs text-brand-muted">Active catalogue · {matches.length} shown</p>
              </div>
              <PackageSearch size={21} className="text-brand-blue" aria-hidden="true" />
            </div>
            <label className="relative mt-4 block">
              <span className="sr-only">Search products by name, SKU or barcode</span>
              <Search size={17} className="pointer-events-none absolute left-3 top-3 text-slate-400" />
              <input className={`${fieldClass} pl-10`} value={search} onChange={(event) => setSearch(event.target.value)}
                placeholder="Name, SKU or barcode" type="search" />
            </label>
            <label className="mt-3 block text-xs font-semibold text-slate-600">
              Category
              <select className={`mt-1 ${fieldClass}`} value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)}>
                <option value="ALL">All categories</option>
                {categories.map((category) => <option key={category} value={category}>{category}</option>)}
              </select>
            </label>
            <label className="mt-3 flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-600">
              <input type="checkbox" className="h-4 w-4 accent-amber-500" checked={onlyUnpriced}
                onChange={(event) => setOnlyUnpriced(event.target.checked)} />
              Show only unpriced products
            </label>
          </div>
          <div className="max-h-[525px] space-y-1 overflow-y-auto p-2" aria-label="Available products">
            {loading && <p className="p-4 text-sm text-brand-muted">Loading catalogue...</p>}
            {!loading && !error && !matches.length && (
              <p className="p-4 text-sm text-brand-muted">No active products match these filters.</p>
            )}
            {matches.map((product) => {
              const active = selectedId === product.id;
              const pending = Number(product.selling_price) === 0;
              return (
                <button type="button" key={product.id} aria-pressed={active}
                  onClick={() => setSelectedId(product.id)}
                  className={`w-full rounded-xl border p-3 text-left transition ${active ? "border-amber-300 bg-brand-orange-soft" : "border-transparent hover:border-brand-border hover:bg-slate-50"}`}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-brand-navy">{product.name}</p>
                      <p className="mt-1 truncate font-mono text-xs text-brand-muted">{product.sku}</p>
                    </div>
                    <span className={`shrink-0 rounded-full px-2 py-1 text-[10px] font-semibold ${pending ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-800"}`}>
                      {pending ? "Price pending" : "Priced"}
                    </span>
                  </div>
                  <p className="mt-2 text-xs text-slate-500">{product.category} · {egp(parseMoneyCents(product.selling_price))}</p>
                </button>
              );
            })}
          </div>
        </section>

        <div className="min-w-0 space-y-5">
          {!selected ? (
            <div className="flex min-h-[280px] flex-col items-center justify-center rounded-2xl border border-brand-border bg-white p-8 text-center shadow-sm">
              <PackageSearch size={35} className="text-brand-muted" aria-hidden="true" />
              <h2 className="mt-3 text-lg font-bold text-brand-navy">Select a product</h2>
              <p className="mt-1 text-sm text-brand-muted">Choose an active product to inspect its details{isProductManager ? " and prepare a pricing proposal" : " and manage its category policy"}.</p>
            </div>
          ) : (
            <>
              <section className="rounded-2xl border border-brand-border bg-white p-5 shadow-sm sm:p-6" aria-labelledby="selected-product-title">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-widest text-brand-muted">Selected product</p>
                    <h2 id="selected-product-title" className="mt-1 text-2xl font-extrabold text-brand-navy">{selected.name}</h2>
                    <p className="mt-1 text-sm text-brand-muted">Shared catalogue information · read only</p>
                  </div>
                  <span className="rounded-full bg-emerald-100 px-3 py-1.5 text-xs font-bold text-emerald-800">Active</span>
                </div>
                <div className="mt-5 grid gap-3 sm:grid-cols-2 2xl:grid-cols-4">
                  <Detail label="SKU" value={selected.sku} mono />
                  <Detail label="Barcode" value={selected.barcode} mono />
                  <Detail label="Category" value={selected.category} />
                  <Detail label="Reorder point" value={selected.reorder_point} />
                </div>
                <div className="mt-4 grid gap-3 sm:grid-cols-3">
                  <div className="rounded-xl border border-blue-100 bg-blue-50 p-4">
                    <p className="text-xs font-semibold text-blue-800">Current selling price</p>
                    <p className="mt-1 text-xl font-extrabold tabular-nums text-brand-navy">{egp(currentPrice)}</p>
                  </div>
                  <div className="rounded-xl border border-dashed border-slate-300 p-4">
                    <p className="text-xs font-semibold text-brand-muted">Moving-average cost</p>
                    <p className="mt-1 text-base font-extrabold text-brand-navy">
                      {authenticated ? (details ? `EGP ${details.product.moving_average_cost}` : "Loading securely...") : "Connect Cognito"}
                    </p>
                  </div>
                  <div className="rounded-xl border border-dashed border-slate-300 p-4">
                    <p className="text-xs font-semibold text-brand-muted">Available stock</p>
                    <p className="mt-1 text-base font-extrabold text-brand-navy">
                      {authenticated ? (details ? details.available_stock : "Loading securely...") : "Connect Cognito"}
                    </p>
                  </div>
                </div>
                {pricingError && <p role="alert" className="mt-3 rounded-xl bg-rose-50 p-3 text-sm text-rose-800">{pricingError}</p>}
                {authenticated && details && !details.product.has_receipt && (
                  <p className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">No confirmed receipt history is recorded for this product. The backend will reject a price proposal until stock receipt and cost are established.</p>
                )}
                {currentPrice === 0 && (
                  <p className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
                    This product has no established price. A confirmed stock receipt and valid cost must come first; sales must remain blocked until pricing is approved.
                  </p>
                )}
              </section>

              {isProductManager && <section className="overflow-hidden rounded-2xl border border-brand-border bg-white shadow-sm" aria-labelledby="price-preview-title">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-brand-border p-5 sm:p-6">
                  <div>
                    <div className="flex items-center gap-2 text-brand-orange"><Calculator size={20} aria-hidden="true" /><p className="text-xs font-bold uppercase tracking-widest text-amber-700">{authenticated ? "Server-verified pricing workflow" : "Local calculation only"}</p></div>
                    <h2 id="price-preview-title" className="mt-2 text-xl font-extrabold text-brand-navy">Price & margin preview</h2>
                    <p className="mt-1 text-sm text-brand-muted">{authenticated ? "Owner rules and stock cost are read-only. Validate with the server before creating a draft." : "Experiment with values; nothing is submitted or saved."}</p>
                  </div>
                  <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-800">{authenticated ? "Backend validation required" : "Demo assumptions"}</span>
                </div>
                <div className="grid gap-6 p-5 lg:grid-cols-2 sm:p-6">
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="font-bold text-brand-navy">{authenticated ? "Recorded cost & category limits" : "Illustrative rule inputs"}</h3>
                      {!authenticated && <button type="button" onClick={() => { setDemoCost("25.00"); setDemoMin("20"); setDemoTarget("30"); }}
                        className="text-xs font-semibold text-brand-blue hover:underline">Fill example numbers</button>
                      }
                    </div>
                    {authenticated ? (
                      <Detail label="Recorded moving-average cost (EGP) · read only"
                        value={details ? String(effectiveCost) : "Checking recorded cost..."} />
                    ) : (
                      <label className="block text-sm font-semibold text-brand-navy">Assumed unit cost (EGP)
                        <input className={`mt-1.5 ${fieldClass}`} value={demoCost} onChange={(event) => setDemoCost(event.target.value)}
                          inputMode="decimal" placeholder="e.g. 25.1250 — demo only" />
                      </label>
                    )}
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1 2xl:grid-cols-2">
                      {authenticated ? (
                        <>
                          <Detail label="Minimum margin (%) · read only" value={rule ? `${effectiveMinimum}%` : "No active category rule"} />
                          <Detail label="Target margin (%) · read only" value={rule ? `${effectiveTarget}%` : "No active category rule"} />
                        </>
                      ) : (
                        <>
                          <label className="block text-sm font-semibold text-brand-navy">Minimum margin (%)
                            <input className={`mt-1.5 ${fieldClass}`} value={demoMin} onChange={(event) => setDemoMin(event.target.value)} inputMode="decimal" placeholder="Example only" />
                          </label>
                          <label className="block text-sm font-semibold text-brand-navy">Target margin (%)
                            <input className={`mt-1.5 ${fieldClass}`} value={demoTarget} onChange={(event) => setDemoTarget(event.target.value)} inputMode="decimal" placeholder="Example only" />
                          </label>
                        </>
                      )}
                    </div>
                    <p className="text-xs leading-5 text-slate-500">{authenticated
                      ? "Your category margin requirements and recorded cost come from Neon. These fields are read-only; the backend enforces them on every proposal."
                      : "These inputs do not represent the Owner's actual policy or the product's recorded cost. They reset when you choose another product."}</p>
                  </div>
                  <div className="space-y-4">
                    <h3 className="font-bold text-brand-navy">Proposed price</h3>
                    <label className="block text-sm font-semibold text-brand-navy">Draft selling price (EGP)
                      <input className={`mt-1.5 ${fieldClass}`} value={draftPrice} onChange={(event) => { setDraftPrice(event.target.value); setBackendPreview(null); setSavedBatch(null); }}
                        inputMode="decimal" placeholder="0.00" />
                    </label>
                    <label className="block text-sm font-semibold text-brand-navy">Reason for price change
                      <textarea className={`mt-1.5 ${fieldClass} min-h-20 resize-y`} value={reason}
                        onChange={(event) => setReason(event.target.value)} maxLength={500}
                        placeholder={authenticated ? "Required (5–500 characters)" : "Reason will be required for the real pricing workflow"} />
                      <span className={`mt-1 block text-right text-xs font-normal ${reason.trim().length > 0 && reason.trim().length < 5 ? "text-amber-800" : "text-brand-muted"}`}>
                        {reason.length}/500 characters · minimum 5
                      </span>
                    </label>
                    <div className="flex flex-wrap gap-2">
                      <button type="button" onClick={() => { setDraftPrice(formatMoneyCents(currentPrice)); setBackendPreview(null); setSavedBatch(null); setMessage(""); }}
                        className="rounded-lg border border-brand-border px-3 py-2 text-xs font-semibold text-brand-navy hover:bg-slate-50">Reset proposed price</button>
                      <Link to="/products/repricing" className="inline-flex items-center gap-1 rounded-lg border border-brand-border px-3 py-2 text-xs font-semibold text-brand-navy hover:bg-slate-50">
                        Bulk repricing <ArrowRight size={13} />
                      </Link>
                    </div>
                  </div>
                </div>
                <div className="border-t border-brand-border bg-slate-50/70 p-5 sm:p-6">
                  <div className="grid gap-3 sm:grid-cols-3">
                    <Detail label={authenticated ? "Minimum permitted price" : "Minimum sample price"} value={egp(minimumPrice)} />
                    <Detail label={authenticated ? "Target price" : "Target sample price"} value={egp(targetPrice)} />
                    <Detail label="Calculated gross margin" value={calculatedMargin === null ? "—" : `${calculatedMargin.toFixed(2)}%`} />
                  </div>
                  <div aria-live="polite" className={`mt-4 rounded-xl p-3 text-sm ${!hasDemoEvaluation ? "bg-blue-50 text-blue-900" : meetsMinimum ? "bg-emerald-50 text-emerald-800" : "bg-rose-50 text-rose-800"}`}>
                    {!hasDemoEvaluation
                      ? authenticated
                        ? "An active category rule, received stock, cost and valid proposed price are required. Server validation is authoritative."
                        : "Enter a valid demo cost, proposed price and minimum/target margins to preview the formula. Target must be at least the minimum."
                      : meetsMinimum
                        ? authenticated
                          ? "The local calculation appears to meet the minimum; validate with the backend before creating a draft."
                          : "This draft meets the illustrative minimum margin. Actual approval still requires real cost, stock and Owner rules from the backend."
                        : authenticated
                          ? "Proposed price is below the current Owner minimum margin."
                          : "This draft is below the illustrative minimum margin. A real request would need to be rejected."}
                  </div>
                  {backendPreview && authenticated && (
                    <p role="status" className={`mt-3 rounded-xl p-3 text-sm ${backendPreview.can_submit ? "bg-emerald-50 text-emerald-800" : "bg-rose-50 text-rose-800"}`}>
                      {backendPreview.can_submit ? "Backend validation passed. A draft can be created." : backendPreview.items?.[0]?.reason || "Backend validation failed."}
                    </p>
                  )}
                  {message && <p role="status" className="mt-3 rounded-xl bg-blue-50 p-3 text-sm text-blue-900">{message}</p>}
                  <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
                    <p className="max-w-lg text-xs text-brand-muted">Formula: (selling price − moving-average cost) ÷ selling price × 100.</p>
                    <div className="flex flex-wrap gap-2">
                      <button type="button" onClick={validateWithBackend} disabled={!authenticated || working || pricingLoading || Boolean(savedBatch)}
                        className="rounded-xl border border-brand-border px-4 py-2.5 text-sm font-bold text-brand-navy disabled:cursor-not-allowed disabled:opacity-40">
                        {working ? "Working..." : "Validate with backend"}
                      </button>
                      <button type="button" onClick={createDraft}
                        disabled={!authenticated || working || pricingLoading || Boolean(savedBatch)}
                        className="rounded-xl bg-brand-orange px-5 py-2.5 text-sm font-bold text-brand-navy disabled:cursor-not-allowed disabled:opacity-50">
                        Create pricing draft
                      </button>
                    </div>
                  </div>
                  {authenticated && !hasRecordedCost && details && (
                    <p className="mt-3 text-sm text-amber-900" role="status">
                      You can check the proposed price now. A draft will only be saved after Inventory records a confirmed receipt and positive cost; clicking Create explains the server's current blockers.
                    </p>
                  )}
                  {savedBatch && (
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
                      <p className="text-sm text-emerald-900"><strong>Batch:</strong> {savedBatch.id.slice(0, 8)}… · <strong>Status:</strong> {savedBatch.status}</p>
                      <button type="button" onClick={submitDraft} disabled={working || savedBatch.status !== "DRAFT"}
                        className="rounded-lg bg-brand-navy px-4 py-2 text-sm font-bold text-white disabled:opacity-50">
                        Submit for Owner approval
                      </button>
                    </div>
                  )}
                </div>
              </section>}

              {isOwner && (
                <section className="overflow-hidden rounded-2xl border border-brand-border bg-white shadow-sm" aria-labelledby="owner-pricing-title">
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-brand-border p-5 sm:p-6">
                    <div>
                      <div className="flex items-center gap-2 text-brand-teal"><ShieldCheck size={20} aria-hidden="true" /><p className="text-xs font-bold uppercase tracking-widest">Owner pricing oversight</p></div>
                      <h2 id="owner-pricing-title" className="mt-2 text-xl font-extrabold text-brand-navy">Current price & category policy</h2>
                      <p className="mt-1 text-sm text-brand-muted">Review established margins and maintain the policy used to validate Product Manager proposals.</p>
                    </div>
                    <Link to="/owner/approvals" className="inline-flex items-center gap-2 rounded-xl bg-brand-navy px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-navy-light">
                      Review pricing proposals <ArrowRight size={16} aria-hidden="true" />
                    </Link>
                  </div>
                  <div className="grid gap-3 p-5 sm:grid-cols-3 sm:p-6">
                    <Detail label="Current gross margin" value={currentMargin === null ? "Not available until cost is recorded" : `${currentMargin.toFixed(2)}%`} />
                    <Detail label="Minimum permitted price" value={egp(minimumPrice)} />
                    <Detail label="Target price" value={egp(targetPrice)} />
                  </div>
                  {!hasRecordedCost && (
                    <p className="mx-5 mb-5 rounded-xl bg-amber-50 p-3 text-sm text-amber-900 sm:mx-6">A confirmed receipt and positive moving-average cost are required before these margins and price thresholds are meaningful.</p>
                  )}
                  {!rule && !pricingLoading && (
                    <p className="mx-5 mb-5 rounded-xl bg-blue-50 p-3 text-sm text-blue-900 sm:mx-6">No active policy for {selected.category}. Set the category minimum and target margins below before pricing proposals can pass validation.</p>
                  )}
                </section>
              )}

              <div className="grid gap-4 lg:grid-cols-2">
                <section className="rounded-2xl border border-brand-border bg-white p-5 shadow-sm">
                  {isOwner ? (
                    <>
                      <div className="mb-4 flex items-center gap-2"><ShieldCheck size={19} className="text-brand-teal"/><h2 className="font-bold text-brand-navy">Manage category pricing rule</h2></div>
                      {pricingLoading ? (
                        <p className="text-sm text-brand-muted">Loading current category policy...</p>
                      ) : rule ? (
                        <div className="grid gap-3 sm:grid-cols-2">
                          <Detail label="Minimum gross margin" value={`${rule.minimum_margin_percent}%`} />
                          <Detail label="Target gross margin" value={`${rule.target_margin_percent}%`} />
                          <p className="sm:col-span-2 text-xs text-brand-muted">Active policy for every {rule.category} product.</p>
                        </div>
                      ) : (
                        <MissingBackend title="No active category rule">Set minimum and target margins for {selected.category} so proposals can be validated.</MissingBackend>
                      )}
                      {!pricingLoading && (
                        <div className="mt-4 space-y-3 border-t border-brand-border pt-4">
                          <p className="text-xs font-bold uppercase tracking-wide text-brand-navy">Owner policy controls</p>
                          <div className="grid grid-cols-2 gap-3">
                            <label className="text-xs font-semibold text-brand-navy">Minimum margin %
                              <input className={`mt-1 ${fieldClass}`} inputMode="decimal" value={ruleMinDraft}
                                onChange={(event) => setRuleMinDraft(event.target.value)} placeholder="e.g. 20" />
                            </label>
                            <label className="text-xs font-semibold text-brand-navy">Target margin %
                              <input className={`mt-1 ${fieldClass}`} inputMode="decimal" value={ruleTargetDraft}
                                onChange={(event) => setRuleTargetDraft(event.target.value)} placeholder="e.g. 30" />
                            </label>
                          </div>
                          <p className="text-xs leading-5 text-brand-muted">This changes pricing policy for <strong>all {selected.category} products</strong>, not just {selected.name}. Existing proposals will require revalidation.</p>
                          <button type="button" onClick={confirmCategoryRule} disabled={ruleWorking || working} aria-haspopup="dialog"
                            className="rounded-lg bg-brand-navy px-4 py-2 text-xs font-bold text-white disabled:opacity-40">
                            {ruleWorking ? "Saving..." : "Save category rule"}
                          </button>
                          {message && <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{message}</p>}
                        </div>
                      )}
                    </>
                  ) : (
                    <>
                      <div className="mb-4 flex items-center gap-2"><ClipboardList size={19} className="text-brand-teal"/><h2 className="font-bold text-brand-navy">Pricing readiness</h2></div>
                      {pricingLoading || !details ? (
                        <p className="text-sm text-brand-muted">Checking requirements with the pricing API...</p>
                      ) : (
                        <ul className="space-y-3 text-sm">
                          {[
                            { label: "Confirmed stock receipt", met: Boolean(details.product.has_receipt) },
                            { label: "Positive recorded unit cost", met: cost !== null && cost > 0 },
                            { label: "Active category margin requirements", met: Boolean(rule) }
                          ].map((requirement) => (
                            <li key={requirement.label} className="flex items-center gap-2">
                              {requirement.met ? <CheckCircle2 size={17} className="shrink-0 text-emerald-600" aria-hidden="true" /> : <XCircle size={17} className="shrink-0 text-amber-600" aria-hidden="true" />}
                              <span className={requirement.met ? "text-brand-navy" : "text-amber-900"}>{requirement.label}</span>
                              <span className="sr-only">{requirement.met ? "Met" : "Not met"}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                      <p className="mt-4 text-xs leading-5 text-brand-muted">Your role can prepare and submit proposals when all requirements are met. Inventory establishes received cost; an Owner maintains category margin policy and reviews submitted proposals.</p>
                    </>
                  )}
                </section>
                <section className="rounded-2xl border border-brand-border bg-white p-5 shadow-sm">
                  <div className="mb-4 flex items-center gap-2"><Clock3 size={19} className="text-brand-blue"/><h2 className="font-bold text-brand-navy">Price change history</h2></div>
                  {!authenticated ? (
                    <MissingBackend title="Cognito sign-in needed">Applied price changes will be listed here once you sign in.</MissingBackend>
                  ) : pricingLoading ? (
                    <p className="text-sm text-brand-muted">Loading applied price changes...</p>
                  ) : !history.length ? (
                    <p className="text-sm text-brand-muted">No applied price changes recorded for this product.</p>
                  ) : (
                    <ol className="max-h-72 divide-y divide-brand-border overflow-y-auto">
                      {history.map((item) => (
                        <li key={item.id} className="py-3">
                          <p className="text-sm font-bold text-brand-navy">EGP {item.old_price} → EGP {item.new_price}</p>
                          <p className="mt-1 text-xs text-brand-muted">{item.actor_name} · {new Date(item.changed_at).toLocaleString()}</p>
                          <p className="mt-1 text-xs text-slate-600">{item.reason}</p>
                        </li>
                      ))}
                    </ol>
                  )}
                </section>
              </div>
            </>
          )}
        </div>
      </div>
      <footer className="flex flex-wrap items-center gap-2 text-xs text-brand-muted">
        <ClipboardList size={15} /><span>{isOwner ? "Owner workflow: set category policy" : "Product Manager workflow: cost established"}</span><ArrowRight size={13} /><span>{isOwner ? "review proposals" : "validate margins"}</span>
        <ArrowRight size={13} /><span>{isOwner ? "approve or reject" : "submit for approval"}</span><ArrowRight size={13} /><span>{isOwner ? "apply approved prices" : "Owner applies prices"}</span>
        <TrendingUp size={15} className="ml-auto" /><Tags size={15} />
      </footer>
      {isOwner && pendingRule && (
        <Modal label="Save category rule" onClose={() => { setPendingRule(null); setRuleError(""); }}
          onCancel={(event) => { if (ruleWorking) event.preventDefault(); }}>
          <form onSubmit={saveCategoryRule} className="space-y-4 p-5 sm:p-6">
            <h2 className="text-xl font-extrabold text-brand-navy">Save category rule</h2>
            <p className="text-sm leading-6 text-brand-muted">
              This updates the pricing rule for all <strong>{pendingRule.category}</strong> products. Existing proposals will need revalidation.
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <Detail label="Minimum gross margin" value={pendingRule.minimum ? `${pendingRule.minimum}%` : "—"} />
              <Detail label="Target gross margin" value={pendingRule.target ? `${pendingRule.target}%` : "—"} />
            </div>
            {!pendingRule.valid && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">
              Enter margins between 0 and 99.99%. The target must be at least the minimum.
            </p>}
            {ruleError && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">{ruleError}</p>}
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" disabled={ruleWorking} onClick={(event) => event.currentTarget.closest("dialog").close()}
                className="rounded-lg border border-brand-border px-4 py-2 text-sm font-bold text-brand-navy hover:bg-slate-50 disabled:opacity-40">
                {pendingRule.valid ? "Cancel" : "Edit margins"}
              </button>
              <button type="submit" disabled={ruleWorking || !pendingRule.valid} className="rounded-lg bg-brand-navy px-4 py-2 text-sm font-bold text-white disabled:opacity-40">
                {ruleWorking ? "Saving…" : "Save rule"}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </main>
  );
}
