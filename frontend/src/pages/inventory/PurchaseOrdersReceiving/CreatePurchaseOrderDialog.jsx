import { useEffect, useState } from "react";
import { inventoryFetch } from "../../../services/inventoryFetch.js";
import Modal from "../../sales/shared/Modal.jsx";

const MAX_ITEMS = 100;
const MAX_QUANTITY = 100000;
const fieldClass = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 font-normal";
const secondaryButton = "rounded-lg border border-slate-300 px-3 py-2 disabled:opacity-50";

async function readResponse(response, fallback) {
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw new Error(data?.error || fallback);
  return data;
}

export default function CreatePurchaseOrderDialog({
  suppliers,
  loadingSuppliers,
  loadError,
  branchCode,
  getAccessToken,
  onClose,
  onCreated,
}) {
  const [supplierId, setSupplierId] = useState("");
  const [deliveryDate, setDeliveryDate] = useState("");
  const [products, setProducts] = useState([]);
  const [loadingProducts, setLoadingProducts] = useState(false);
  const [catalogError, setCatalogError] = useState("");
  const [items, setItems] = useState([]);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");

  useEffect(() => {
    if (!supplierId) return;
    const controller = new AbortController();

    async function loadProducts() {
      try {
        const response = await inventoryFetch(`/suppliers/${encodeURIComponent(supplierId)}/products`, {
          getAccessToken,
          signal: controller.signal,
        });
        const data = await readResponse(response, "Unable to load supplier products.");
        if (!Array.isArray(data.products)) throw new Error("Unable to load supplier products.");
        if (!controller.signal.aborted) setProducts(data.products);
      } catch (error) {
        if (!controller.signal.aborted) setCatalogError(error.message);
      } finally {
        if (!controller.signal.aborted) setLoadingProducts(false);
      }
    }

    loadProducts();
    return () => controller.abort();
  }, [supplierId, getAccessToken]);

  const availableProducts = products.filter((product) =>
    !items.some((item) => item.product.id === product.id)
  );

  function selectSupplier(event) {
    setSupplierId(event.target.value);
    setProducts([]);
    setItems([]);
    setLoadingProducts(true);
    setCatalogError("");
    setSaveError("");
  }

  function addProduct(event) {
    const product = availableProducts.find(({ id }) => id === event.target.value);
    if (product) {
      setItems((current) => [...current, { product, quantity: String(product.minOrderQty), unitCost: "" }]);
    }
  }

  function editItem(productId, changes) {
    setItems((current) => current.map((item) =>
      item.product.id === productId ? { ...item, ...changes } : item
    ));
  }

  async function saveDraft(event) {
    event.preventDefault();
    if (saving || !supplierId || items.length === 0) return;

    const dialog = event.currentTarget.closest("dialog");
    setSaving(true);
    setSaveError("");
    try {
      const response = await inventoryFetch("/purchase-orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          supplierId,
          branchCode,
          expectedDeliveryDate: deliveryDate || null,
          items: items.map(({ product, quantity, unitCost }) => ({
            productId: product.id,
            quantity: Number(quantity),
            unitCost: Number(unitCost).toFixed(2),
          })),
        }),
        getAccessToken,
      });
      const order = await readResponse(response, "Unable to create the purchase order.");
      if (!order.id) throw new Error("Unable to confirm that the purchase order was created.");
      dialog.close();
      onCreated();
    } catch (error) {
      setSaveError(error.message);
      setSaving(false);
    }
  }

  return (
    <Modal label="Create Purchase Order" onClose={onClose} onCancel={(event) => {
      if (saving) event.preventDefault();
    }}>
      <form className="space-y-5 p-6" onSubmit={saveDraft}>
        <h2 className="text-xl font-bold">Create Purchase Order</h2>
        <fieldset className="grid min-w-0 gap-4" disabled={saving}>
          <label className="grid gap-1 text-sm font-semibold">
            Supplier
            <select className={fieldClass} value={supplierId} onChange={selectSupplier} required>
              <option value="" disabled>{loadingSuppliers ? "Loading suppliers…" : "Select a supplier"}</option>
              {suppliers.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </select>
          </label>
          {!loadingSuppliers && suppliers.length === 0 && (
            loadError ? <p role="alert" className="text-sm text-red-700">{loadError}</p>
              : <p className="text-sm text-slate-600">No suppliers are available.</p>
          )}
          <label className="grid gap-1 text-sm font-semibold">
            Expected delivery date (optional)
            <input className={fieldClass} type="date" value={deliveryDate} onChange={(event) => setDeliveryDate(event.target.value)} />
          </label>
          <label className="grid gap-1 text-sm font-semibold">
            Add product
            <select
              className={fieldClass}
              value=""
              onChange={addProduct}
              disabled={loadingProducts || availableProducts.length === 0 || items.length >= MAX_ITEMS}
            >
              <option value="" disabled>{loadingProducts ? "Loading products…" : "Select a product"}</option>
              {availableProducts.map(({ id, name, sku }) => <option key={id} value={id}>{name} ({sku})</option>)}
            </select>
          </label>
          {catalogError && <p role="alert" className="text-sm text-red-700">{catalogError}</p>}
          {supplierId && !loadingProducts && !catalogError && products.length === 0 && (
            <p className="text-sm text-slate-600">This supplier has no active products.</p>
          )}
          {items.map(({ product, quantity, unitCost }) => (
            <fieldset key={product.id} className="grid gap-3 rounded-lg border border-slate-200 p-3">
              <legend className="px-1 text-sm font-semibold">{product.name} ({product.sku})</legend>
              <div className="grid grid-cols-2 gap-3">
                <label className="grid gap-1 text-sm font-semibold">
                  Quantity (min. {product.minOrderQty})
                  <input
                    className={fieldClass}
                    type="number"
                    min={product.minOrderQty}
                    max={MAX_QUANTITY}
                    step="1"
                    value={quantity}
                    onChange={(event) => editItem(product.id, { quantity: event.target.value })}
                    required
                  />
                </label>
                <label className="grid gap-1 text-sm font-semibold">
                  Unit cost
                  <input
                    className={fieldClass}
                    type="number"
                    min="0"
                    max="99999999.99"
                    step="0.01"
                    value={unitCost}
                    onChange={(event) => editItem(product.id, { unitCost: event.target.value })}
                    required
                  />
                </label>
              </div>
              <button
                type="button"
                className="justify-self-start text-sm font-semibold text-red-700"
                aria-label={`Remove ${product.name}`}
                onClick={() => setItems((current) => current.filter((item) => item.product.id !== product.id))}
              >
                Remove
              </button>
            </fieldset>
          ))}
        </fieldset>
        {saveError && <p role="alert" className="text-sm text-red-700">{saveError}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className={secondaryButton} disabled={saving} onClick={(event) => event.currentTarget.closest("dialog").close()}>
            Cancel
          </button>
          <button type="submit" className="rounded-lg bg-marigold px-4 py-2 font-semibold disabled:opacity-50" disabled={saving || items.length === 0}>
            {saving ? "Saving…" : "Save draft"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
