import { useEffect, useRef, useState } from "react";
import { inventoryFetch } from "../../../services/inventoryFetch.js";

async function readResponse(response, message) {
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) {
    throw new Error(result?.error || message);
  }
  return result;
}

export default function NewStockCountDialog({
  locations,
  locationsLoading,
  locationsError,
  initialBranchCode,
  getAccessToken,
  onDismiss,
  onSubmitted,
}) {
  const dialog = useRef(null);
  const [branchCode, setBranchCode] = useState(initialBranchCode);
  const [products, setProducts] = useState([]);
  const [productsLoading, setProductsLoading] = useState(Boolean(initialBranchCode));
  const [productsError, setProductsError] = useState("");
  const [productId, setProductId] = useState("");
  const [countedQty, setCountedQty] = useState("");
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");

  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);

  useEffect(() => {
    if (!branchCode) return;
    const controller = new AbortController();

    async function loadProducts() {
      setProductsLoading(true);
      setProductsError("");
      try {
        const response = await inventoryFetch(
          `/stock-counts/products/${encodeURIComponent(branchCode)}`,
          { getAccessToken, signal: controller.signal }
        );
        const result = await readResponse(response, "Unable to load products for this location.");
        if (!Array.isArray(result.products)) {
          throw new Error("Unable to load products for this location.");
        }
        if (!controller.signal.aborted) setProducts(result.products);
      } catch (error) {
        if (!controller.signal.aborted) setProductsError(error.message);
      } finally {
        if (!controller.signal.aborted) setProductsLoading(false);
      }
    }

    loadProducts();
    return () => controller.abort();
  }, [branchCode, getAccessToken]);

  const product = products.find((item) => item.id === productId);
  const needsReason = product && countedQty !== "" &&
    Number(countedQty) !== Number(product.expectedQty);

  function changeLocation(event) {
    setBranchCode(event.target.value);
    setProducts([]);
    setProductsLoading(Boolean(event.target.value));
    setProductsError("");
    setProductId("");
    setCountedQty("");
    setReason("");
    setSubmitError("");
  }

  async function submitCount(event) {
    event.preventDefault();
    if (submitting || !product) return;

    const countReason = reason.trim();
    if (needsReason && !countReason) {
      setSubmitError("Enter a reason for the difference in quantity.");
      return;
    }

    setSubmitting(true);
    setSubmitError("");
    try {
      const response = await inventoryFetch("/stock-counts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ branchCode, productId, countedQty: Number(countedQty), reason: countReason }),
        getAccessToken,
      });
      await readResponse(response, "Unable to submit the stock count.");
      dialog.current?.close();
      onSubmitted(branchCode);
    } catch (error) {
      setSubmitError(error.message);
      setSubmitting(false);
    }
  }

  function dismiss() {
    dialog.current.close();
    onDismiss();
  }

  return (
    <dialog
      ref={dialog}
      className="sca-dialog"
      aria-labelledby="sca-dialog-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!submitting) dismiss();
      }}
    >
      <h2 id="sca-dialog-title">New Stock Count</h2>
      <form onSubmit={submitCount}>
        <fieldset disabled={submitting}>
          <label>
            Location
            <select value={branchCode} onChange={changeLocation} required>
              <option value="" disabled>
                {locationsLoading ? "Loading locations…" : "Select a location"}
              </option>
              {locations.map((location) => (
                <option key={location.code} value={location.code}>{location.name}</option>
              ))}
            </select>
          </label>
          {!locationsLoading && locations.length === 0 && (
            locationsError ? <p role="alert">{locationsError}</p> : <p>No locations are available.</p>
          )}
          <label>
            Product
            <select
              value={productId}
              disabled={productsLoading || products.length === 0}
              onChange={(event) => {
                setProductId(event.target.value);
                setCountedQty("");
                setReason("");
                setSubmitError("");
              }}
              required
            >
              <option value="" disabled>
                {productsLoading ? "Loading products…" : "Select a product"}
              </option>
              {products.map(({ id, name, sku }) => (
                <option key={id} value={id}>{name} ({sku})</option>
              ))}
            </select>
          </label>
          {productsError && <p role="alert">{productsError}</p>}
          {branchCode && !productsLoading && !productsError && products.length === 0 && (
            <p>No products have a stock balance at this location.</p>
          )}
          <label>
            Counted quantity
            <input
              type="number"
              min="0"
              max="1000000"
              step="1"
              value={countedQty}
              onChange={(event) => setCountedQty(event.target.value)}
              required
            />
          </label>
          {product && <p>Expected quantity {Number(product.expectedQty).toLocaleString()}</p>}
          <label>
            {needsReason ? "Reason for the discrepancy" : "Reason (optional)"}
            <textarea
              rows={3}
              maxLength={500}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              required={Boolean(needsReason)}
            />
          </label>
        </fieldset>
        {submitError && <p role="alert">{submitError}</p>}
        <div className="sca-dialog-actions">
          <button type="button" onClick={dismiss} disabled={submitting}>Cancel</button>
          <button type="submit" className="sca-create" disabled={!product || productsLoading || submitting}>
            {submitting ? "Submitting…" : "Submit count"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
