import { Archive, CheckCircle2, CircleAlert, RotateCcw, Trash2, X } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { usePricingAccess } from "../../../context/PricingAccessContext.jsx";
import { makeProductApi } from "../../../services/productApi.js";

const SKU_PREFIX_BY_CATEGORY = {
  Beverages: "BEV",
  Snacks: "SNK",
  Dairy: "DRY",
  Household: "HOU"
};

const blankForm = () => ({
  sku: "",
  barcode: "",
  name: "",
  category: "",
  reorder_point: "0"
});

const money = (value) =>
  Number(value).toLocaleString("en", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });

const sortProducts = (items) =>
  [...items].sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));

const inputStyle =
  "mt-1.5 w-full rounded-xl border border-brand-border bg-white px-3.5 py-2.5 text-sm outline-none transition focus:border-brand-orange focus:ring-2 focus:ring-amber-100";

const actionButtonStyle =
  "inline-flex min-h-8 items-center justify-center rounded-md px-2.5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current disabled:opacity-50";

const actionConfirmations = {
  archive: {
    label: "Archive product",
    description: "The product will move to Archived and its historical records will be preserved.",
    confirmLabel: "Archive",
    icon: Archive,
    iconStyle: "bg-amber-100 text-amber-800",
    buttonStyle: "bg-amber-700 hover:bg-amber-800"
  },
  reactivate: {
    label: "Reactivate product",
    description: "The product will return to the active catalogue.",
    confirmLabel: "Reactivate",
    icon: RotateCcw,
    iconStyle: "bg-emerald-100 text-emerald-800",
    buttonStyle: "bg-emerald-700 hover:bg-emerald-800"
  },
  delete: {
    label: "Permanently delete product",
    description: "This permanently removes the product, SKU, and barcode from the catalogue. If related records are found, the deletion will be blocked.",
    confirmLabel: "Delete permanently",
    icon: Trash2,
    iconStyle: "bg-rose-100 text-rose-800",
    buttonStyle: "bg-rose-700 hover:bg-rose-800"
  }
};

function ProductActionDialog({ confirmation, onCancel, onConfirm }) {
  const dialogRef = useRef(null);
  const titleId = useId();
  const descriptionId = useId();
  const { product, type } = confirmation;
  const { label, description, confirmLabel, icon: Icon, iconStyle, buttonStyle } = actionConfirmations[type];

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog.open) dialog.showModal();
  }, []);

  function dismiss(callback) {
    dialogRef.current.close();
    callback();
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      onCancel={(event) => { event.preventDefault(); dismiss(onCancel); }}
      className="fixed inset-0 m-auto h-fit max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-2xl border border-brand-border bg-white p-6 text-brand-ink shadow-xl backdrop:bg-slate-950/60"
    >
      <div className={`mb-4 inline-flex rounded-xl p-2.5 ${iconStyle}`}>
        <Icon size={22} aria-hidden="true" />
      </div>
      <h2 id={titleId} className="text-xl font-bold">{label}?</h2>
      <div id={descriptionId} className="mt-2 space-y-2 wrap-break-word text-sm text-slate-600">
        <p className="font-semibold text-brand-ink">{product.name} <span className="font-normal text-slate-600">({product.sku})</span></p>
        <p>{description}</p>
      </div>
      <div className="mt-6 flex flex-wrap justify-end gap-2 text-sm font-semibold">
        <button type="button" onClick={() => dismiss(onCancel)}
          className="rounded-xl border border-brand-border px-4 py-2.5 text-brand-navy transition-colors hover:bg-slate-50">Cancel</button>
        <button type="button" onClick={() => dismiss(onConfirm)}
          className={`rounded-xl px-4 py-2.5 text-white transition-colors ${buttonStyle}`}>{confirmLabel}</button>
      </div>
    </dialog>
  );
}

function ProductFeedback({ feedback, onDismiss }) {
  const isError = feedback.type === "error";
  const Icon = isError ? CircleAlert : CheckCircle2;

  return (
    <div className="fixed inset-x-4 bottom-4 z-40 flex items-start gap-3 rounded-2xl border border-brand-border bg-white p-4 text-sm text-brand-ink shadow-xl sm:left-auto sm:right-6 sm:bottom-6 sm:w-96">
      <div className={`rounded-lg p-2 ${isError ? "bg-rose-100 text-rose-800" : "bg-emerald-100 text-emerald-800"}`}>
        <Icon size={20} aria-hidden="true" />
      </div>
      <div role={isError ? "alert" : "status"} className="min-w-0 flex-1 wrap-break-word">
        <p className="font-semibold">{isError ? "Action couldn't be completed" : "Catalogue updated"}</p>
        <p className="mt-0.5 text-slate-600">{feedback.message}</p>
      </div>
      <button type="button" onClick={onDismiss} aria-label="Dismiss message"
        className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"><X size={18} aria-hidden="true" /></button>
    </div>
  );
}

export default function ProductCatalogue() {
  const { authenticated, getAccessToken } = usePricingAccess();
  const productApi = useMemo(() => makeProductApi(getAccessToken), [getAccessToken]);
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ACTIVE");

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(blankForm());
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const [busyAction, setBusyAction] = useState(null);
  const [confirmation, setConfirmation] = useState(null);
  const [feedback, setFeedback] = useState(null);

  useEffect(() => {
    if (!authenticated) {
      setProducts([]);
      setCategories([]);
      setLoading(false);
      setLoadError("Sign in with Cognito to access the product catalogue.");
      return;
    }
    const controller = new AbortController();
    let current = true;

    async function load() {
      setLoading(true);
      setLoadError("");
      setProducts([]);
      setCategories([]);
      try {
        const [productsResponse, categoriesResponse] = await Promise.all([
          productApi.getAll(controller.signal),
          productApi.getCategories(controller.signal)
        ]);
        if (!current) return;
        setProducts(sortProducts(productsResponse.products ?? []));
        setCategories(categoriesResponse.categories ?? []);
      } catch (error) {
        if (current) setLoadError(error.message);
      } finally {
        if (current) setLoading(false);
      }
    }

    load();
    return () => {
      current = false;
      controller.abort();
    };
  }, [authenticated, productApi, reloadKey]);

  const filteredProducts = useMemo(() => {
    const query = search.trim().toLowerCase();
    return products.filter((product) => {
      const matchesSearch = [product.name, product.sku, product.barcode, product.category]
        .some((value) => String(value ?? "").toLowerCase().includes(query));
      const matchesCategory = categoryFilter === "ALL" || product.category === categoryFilter;
      const matchesStatus = statusFilter === "ALL" ||
        (statusFilter === "ACTIVE" ? product.active : !product.active);
      return matchesSearch && matchesCategory && matchesStatus;
    });
  }, [products, search, categoryFilter, statusFilter]);

  const activeCount = products.filter((product) => product.active).length;
  const editedProduct = products.find((product) => product.id === editingId);
  const isBusy = (type, productId) => busyAction?.type === type && busyAction.productId === productId;

  function openCreate() {
    setEditingId(null);
    setForm(blankForm());
    setFormError("");
    setFormOpen(true);
  }

  function openEdit(product) {
    setEditingId(product.id);
    setForm({
      sku: product.sku,
      barcode: product.barcode ?? "",
      name: product.name,
      category: product.category,
      reorder_point: String(product.reorder_point ?? 0)
    });
    setFormError("");
    setFormOpen(true);
  }

  function updateForm(field, value) {
    const nextValue = field === "barcode" ? value.replace(/\D/g, "") : value;
    setForm((previous) => ({ ...previous, [field]: nextValue }));
    setFormError("");
  }

  async function saveProduct(event) {
    event.preventDefault();
    if (saving) return;

    const sku = form.sku.trim().toUpperCase();
    const barcode = form.barcode.trim();
    const name = form.name.trim();
    const category = form.category;
    const reorderText = form.reorder_point.trim();
    const expectedPrefix = SKU_PREFIX_BY_CATEGORY[category];

    if (!name || !sku || !category || !barcode) {
      setFormError("Name, SKU, category, and barcode are all required.");
      return;
    }
    if (!expectedPrefix) {
      setFormError("Choose one of the available product categories.");
      return;
    }
    if (!new RegExp(`^${expectedPrefix}-[A-Z0-9]+$`).test(sku)) {
      setFormError(`A ${category} SKU must look like ${expectedPrefix}-001.`);
      return;
    }
    if (!/^\d+$/.test(barcode)) {
      setFormError("Barcode must contain digits only.");
      return;
    }
    if (!/^\d+$/.test(reorderText) || Number(reorderText) > 2147483647) {
      setFormError("Reorder point must be a nonnegative whole number.");
      return;
    }

    const payload = {
      sku,
      barcode,
      name,
      category,
      reorder_point: Number(reorderText)
    };

    setSaving(true);
    setFormError("");
    setFeedback(null);
    try {
      const response = editingId
        ? await productApi.update(editingId, payload)
        : await productApi.create(payload);

      setProducts((previous) => {
        const next = editingId
          ? previous.map((product) => product.id === editingId ? response.product : product)
          : [...previous, response.product];
        return sortProducts(next);
      });

      setFeedback({
        type: "success",
        message: editingId ? "Product details saved to Neon." :
          "Product created in Neon with price EGP 0.00 and zero initial stock."
      });
      setFormOpen(false);
      setStatusFilter("ACTIVE");
      setCategoryFilter("ALL");
      setSearch("");
    } catch (error) {
      setFormError(error.message);
    } finally {
      setSaving(false);
    }
  }

  async function checkDeletion(product) {
    if (busyAction) return;
    setBusyAction({ type: "checkDeletion", productId: product.id });
    setFeedback(null);
    try {
      // This is a preview only: the DELETE endpoint independently repeats
      // the checks inside a PostgreSQL transaction before removing anything.
      const eligibility = await productApi.getDeletionEligibility(product.id);
      if (!eligibility.can_delete) {
        setFeedback({ type: "error", message: `"${product.name}" cannot be permanently deleted. ${eligibility.reason}` });
        return;
      }
      setConfirmation({ type: "delete", product });
    } catch (error) {
      showActionError("delete", product, error);
    } finally {
      setBusyAction(null);
    }
  }

  function showActionError(type, product, error) {
    const message = type === "delete" && error.status === 409
      ? `"${product.name}" cannot be permanently deleted. ${error.message} You can Archive it instead.`
      : error.message;
    setFeedback({ type: "error", message });
  }

  async function confirmProductAction() {
    const { type, product } = confirmation;
    setConfirmation(null);
    setBusyAction({ type, productId: product.id });
    setFeedback(null);
    try {
      if (type === "delete") {
        await productApi.delete(product.id);
        setProducts((previous) => previous.filter((item) => item.id !== product.id));
        setFeedback({ type: "success", message: `"${product.name}" was permanently deleted.` });
        return;
      }

      const response = await productApi[type](product.id);
      setProducts((previous) => previous.map((item) =>
        item.id === product.id ? response.product : item
      ));
      if (type === "reactivate") setStatusFilter("ACTIVE");
      setFeedback({
        type: "success",
        message: type === "archive" ? `"${product.name}" archived successfully.` :
          `"${product.name}" reactivated. Sales still require valid price and available stock.`
      });
    } catch (error) {
      showActionError(type, product, error);
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <main className="text-brand-ink">
      <div className="space-y-7">
        <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="mb-2 text-xs font-extrabold uppercase tracking-[0.15em] text-amber-700">
              Product management
            </p>
            <h1 className="text-3xl font-extrabold tracking-tight text-brand-navy sm:text-4xl">
              Product Catalogue
            </h1>
            <p className="mt-2 max-w-2xl text-sm text-brand-muted">
              Manage the shared product list for every shop. All changes are saved to Neon.
            </p>
          </div>
          <div className="flex gap-3">
            <button
              type="button"
              onClick={() => setReloadKey((previous) => previous + 1)}
              disabled={!!busyAction}
              className="rounded-xl border border-brand-border bg-white px-4 py-3 text-sm font-semibold disabled:opacity-50"
            >
              Refresh
            </button>
            <button
              type="button"
              onClick={openCreate}
              disabled={loading || !!loadError || !!busyAction}
              className="rounded-xl bg-brand-orange px-5 py-3 text-sm font-bold text-brand-navy shadow-lg shadow-orange-500/15 transition hover:bg-amber-400 disabled:opacity-50"
            >
              + Add product
            </button>
          </div>
        </header>

        <section className="grid gap-4 sm:grid-cols-3" aria-label="Catalogue summary">
          {[
            { label: "Active products", value: loading || loadError ? "—" : activeCount, accent: "border-l-brand-blue" },
            { label: "Archived products", value: loading || loadError ? "—" : products.length - activeCount, accent: "border-l-brand-teal" },
            { label: "Categories", value: loading || loadError ? "—" : categories.length, accent: "border-l-brand-purple" }
          ].map((card) => (
            <div key={card.label} className={`rounded-2xl border border-brand-border border-l-4 bg-white p-5 shadow-sm ${card.accent}`}>
              <p className="text-sm font-semibold text-brand-muted">{card.label}</p>
              <p className="mt-2 text-3xl font-extrabold text-brand-navy">{card.value}</p>
            </div>
          ))}
        </section>

        <section className="overflow-hidden rounded-2xl border border-brand-border bg-white shadow-sm">
          <div className="border-b border-slate-100 p-5">
            <h2 className="text-lg font-extrabold text-brand-navy">All products</h2>
            <p className="mt-1 text-sm text-slate-500">Search by name, SKU, barcode, or category.</p>
            <p className="mt-1 text-xs text-slate-500">
              Delete is permanent and is allowed only when there is no stock or transaction history.
              Use Archive to retain products with related records.
            </p>
            <div className="mt-5 grid gap-3 md:grid-cols-[minmax(0,1fr)_210px_160px]">
              <label className="sr-only" htmlFor="product-search">Search products</label>
              <input id="product-search" type="search" value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search products..."
                className="rounded-xl border border-brand-border px-4 py-2.5 text-sm outline-none focus:border-brand-orange focus:ring-2 focus:ring-amber-100" />
              <label className="sr-only" htmlFor="category-filter">Filter category</label>
              <select id="category-filter" value={categoryFilter}
                onChange={(event) => setCategoryFilter(event.target.value)}
                className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm">
                <option value="ALL">All categories</option>
                {categories.map((category) => <option key={category} value={category}>{category}</option>)}
              </select>
              <label className="sr-only" htmlFor="status-filter">Filter status</label>
              <select id="status-filter" value={statusFilter}
                onChange={(event) => setStatusFilter(event.target.value)}
                className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm">
                <option value="ACTIVE">Active</option>
                <option value="ARCHIVED">Archived</option>
                <option value="ALL">All statuses</option>
              </select>
            </div>
          </div>

          {loading && <p className="p-5 text-sm text-slate-500">Loading products from Neon...</p>}
          {loadError && <p role="alert" className="m-5 rounded-xl bg-rose-50 p-4 text-sm text-rose-700">{loadError}</p>}

          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-4">Product</th>
                  <th className="px-5 py-4">SKU</th>
                  <th className="px-5 py-4">Barcode</th>
                  <th className="px-5 py-4">Category</th>
                  <th className="px-5 py-4 text-right">Standard price</th>
                  <th className="px-5 py-4 text-right">Reorder point</th>
                  <th className="px-5 py-4">Status</th>
                  <th scope="col" className="px-5 py-4 text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredProducts.map((product) => (
                  <tr key={product.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-4 font-semibold text-slate-900">{product.name}</td>
                    <td className="px-5 py-4 font-mono text-xs text-slate-700">{product.sku}</td>
                    <td className="px-5 py-4 text-slate-600">{product.barcode}</td>
                    <td className="px-5 py-4 text-slate-600">{product.category}</td>
                    <td className="px-5 py-4 text-right font-semibold tabular-nums">
                      {money(product.selling_price)}
                      {Number(product.selling_price) === 0 && (
                        <p className="text-xs font-normal text-amber-700">Price pending</p>
                      )}
                    </td>
                    <td className="px-5 py-4 text-right">{product.reorder_point}</td>
                    <td className="px-5 py-4">
                      <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${product.active ? "bg-emerald-100 text-emerald-800" : "bg-slate-200 text-slate-600"}`}>
                        {product.active ? "Active" : "Archived"}
                      </span>
                    </td>
                    <td className="px-5 py-4">
                      <div className="flex items-center justify-center gap-2 whitespace-nowrap text-xs font-semibold">
                        {product.active ? (
                          <>
                            <button type="button" onClick={() => openEdit(product)}
                              disabled={loading || !!busyAction} className={`${actionButtonStyle} bg-blue-50 text-blue-800 enabled:hover:bg-blue-100`}>Edit</button>
                            <button type="button" onClick={() => setConfirmation({ type: "archive", product })}
                              disabled={loading || !!busyAction} className={`${actionButtonStyle} bg-amber-50 text-amber-900 enabled:hover:bg-amber-100`}>
                              {isBusy("archive", product.id) ? "Archiving..." : "Archive"}
                            </button>
                          </>
                        ) : (
                          <button type="button" onClick={() => setConfirmation({ type: "reactivate", product })}
                            disabled={loading || !!busyAction} className={`${actionButtonStyle} bg-emerald-50 text-emerald-800 enabled:hover:bg-emerald-100`}>
                            {isBusy("reactivate", product.id) ? "Reactivating..." : "Reactivate"}
                          </button>
                        )}
                        <button type="button" onClick={() => checkDeletion(product)}
                          disabled={loading || !!busyAction}
                          title="Only products with no business or inventory history can be permanently deleted"
                          className={`${actionButtonStyle} bg-rose-50 text-rose-800 enabled:hover:bg-rose-100`}>
                          {isBusy("checkDeletion", product.id) ? "Checking..." :
                            isBusy("delete", product.id) ? "Deleting..." : "Delete"}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!loading && !loadError && filteredProducts.length === 0 && (
              <div className="px-5 py-14 text-center text-sm text-slate-500">No products match your filters.</div>
            )}
          </div>
          <div className="border-t border-slate-100 px-5 py-3 text-xs text-slate-500">
            {loading ? "Loading products…" : loadError ? "Live product totals unavailable until the request succeeds." : `Showing ${filteredProducts.length} of ${products.length} products from Neon.`}
          </div>
        </section>

        {confirmation && (
          <ProductActionDialog
            confirmation={confirmation}
            onCancel={() => setConfirmation(null)}
            onConfirm={confirmProductAction}
          />
        )}

        {feedback && <ProductFeedback feedback={feedback} onDismiss={() => setFeedback(null)} />}

        {formOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="presentation">
            <div role="dialog" aria-modal="true" aria-labelledby="catalogue-modal-title"
              className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl sm:p-8">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 id="catalogue-modal-title" className="text-2xl font-bold">{editingId ? "Edit product" : "Add product"}</h2>
                  <p className="mt-1 text-sm text-slate-500">Product information is shared by all shops.</p>
                </div>
                <button type="button" onClick={() => setFormOpen(false)} disabled={saving}
                  aria-label="Close form" className="rounded-lg px-2 text-2xl text-slate-500 hover:bg-slate-100">×</button>
              </div>

              <form onSubmit={saveProduct} className="mt-6 space-y-4" noValidate>
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="block text-sm font-semibold">SKU *
                    <input value={form.sku} onChange={(event) => updateForm("sku", event.target.value)}
                      className={inputStyle} placeholder="e.g. HOU-006" maxLength={80} required />
                  </label>
                  <label className="block text-sm font-semibold">Barcode *
                    <input type="text" inputMode="numeric" pattern="[0-9]*" value={form.barcode}
                      onChange={(event) => updateForm("barcode", event.target.value)}
                      className={inputStyle} placeholder="Digits only" maxLength={100} required />
                    <span className="mt-1 block text-xs font-normal text-slate-500">Digits only; unique even for archived products.</span>
                  </label>
                </div>

                <label className="block text-sm font-semibold">Product name *
                  <input value={form.name} onChange={(event) => updateForm("name", event.target.value)}
                    className={inputStyle} placeholder="e.g. Dish Soap 500ml" maxLength={160} required />
                </label>
                <label className="block text-sm font-semibold">Category *
                  <select value={form.category} onChange={(event) => updateForm("category", event.target.value)}
                    className={inputStyle} required>
                    <option value="">Choose a category</option>
                    {categories.map((category) => <option key={category} value={category}>{category}</option>)}
                  </select>
                </label>

                {form.category && SKU_PREFIX_BY_CATEGORY[form.category] && (
                  <p className="rounded-lg bg-brand-orange-soft px-3 py-2 text-xs text-amber-900">
                    For <strong>{form.category}</strong>, the SKU must start with <strong>{SKU_PREFIX_BY_CATEGORY[form.category]}-</strong>.
                  </p>
                )}

                <label className="block text-sm font-semibold">Reorder point
                  <input type="number" min="0" step="1" value={form.reorder_point}
                    onChange={(event) => updateForm("reorder_point", event.target.value)}
                    className={inputStyle} />
                </label>

                {editingId ? (
                  <div className="rounded-xl border border-amber-200 bg-brand-orange-soft p-4 text-sm text-amber-900">
                    <strong>Current standard price: EGP {money(editedProduct?.selling_price ?? 0)}</strong>
                    <p className="mt-1">Price changes belong to Product Details &amp; Pricing. A priced product cannot switch categories here until its price is reviewed.</p>
                  </div>
                ) : (
                  <div className="rounded-xl border border-amber-200 bg-brand-orange-soft p-4 text-sm text-amber-900">
                    <strong>Initial selling price: EGP 0.00</strong>
                    <p className="mt-1">The product starts with zero stock. Its selling price will be set after a confirmed delivery establishes its cost.</p>
                  </div>
                )}

                {formError && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm font-medium text-rose-700">{formError}</p>}
                <div className="flex justify-end gap-3 border-t border-slate-100 pt-5">
                  <button type="button" onClick={() => setFormOpen(false)} disabled={saving}
                    className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold hover:bg-slate-50 disabled:opacity-50">Cancel</button>
                  <button type="submit" disabled={saving}
                    className="rounded-xl bg-brand-orange px-5 py-2.5 text-sm font-bold text-brand-navy hover:bg-amber-400 disabled:opacity-50">
                    {saving ? "Saving..." : editingId ? "Save details" : "Add product"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
