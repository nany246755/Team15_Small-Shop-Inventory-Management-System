import { useEffect, useRef, useState } from "react";
import Modal from "../../sales/shared/Modal.jsx";
import { transferItems } from "./transferApi.js";

const field = { border: "1px solid #DEE5EF", borderRadius: 10, padding: "9px 12px", fontSize: 14, background: "#FFFFFF" };

// The Owner creates a replenishment transfer from a warehouse to a shop. It starts as a draft to approve.
export default function NewTransferForm({ api, locations, onCreated, onClose }) {
  const warehouses = locations.filter(({ locationType }) => locationType === "WAREHOUSE");
  const shops = locations.filter(({ locationType }) => locationType === "SHOP");
  const [fromCode, setFromCode] = useState(warehouses[0]?.code ?? "");
  const [toCode, setToCode] = useState(shops[0]?.code ?? "");
  const [stock, setStock] = useState([]);
  const [quantities, setQuantities] = useState({});
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const requestId = useRef(crypto.randomUUID());

  useEffect(() => {
    if (!fromCode) return undefined;
    let current = true;
    setLoading(true);
    api.stockAt(fromCode)
      .then((result) => { if (current) { setStock((result.products ?? []).filter((product) => product.available > 0)); setError(""); } })
      .catch((problem) => current && setError(problem.message))
      .finally(() => current && setLoading(false));
    return () => { current = false; };
  }, [api, fromCode]);

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const dialog = event.currentTarget.closest("dialog");
    setError("");
    try {
      const items = transferItems(stock, quantities);
      setBusy(true);
      await api.create({ requestId: requestId.current, transferKind: "REPLENISHMENT", fromCode, toCode, items });
      dialog.close();
      onCreated();
    } catch (problem) {
      setError(problem.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal label="Create Transfer" onClose={onClose} onCancel={(event) => { if (busy) event.preventDefault(); }}>
      <form onSubmit={submit} className="grid gap-3.5 p-5 sm:p-6">
        <h2 className="text-xl font-extrabold">Create Transfer</h2>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 14 }}>
          <label style={{ display: "grid", gap: 6, fontSize: 13, fontWeight: 600 }}>From (warehouse)
            <select value={fromCode} onChange={(event) => { setFromCode(event.target.value); setQuantities({}); }} style={field}>
              {warehouses.map(({ code, name }) => <option key={code} value={code}>{name}</option>)}
            </select>
          </label>
          <label style={{ display: "grid", gap: 6, fontSize: 13, fontWeight: 600 }}>To (shop)
            <select value={toCode} onChange={(event) => setToCode(event.target.value)} style={field}>
              {shops.map(({ code, name }) => <option key={code} value={code}>{name}</option>)}
            </select>
          </label>
        </div>

        {loading ? <p style={{ margin: 0 }}>Loading stock…</p> : stock.length === 0 ? (
          <p style={{ margin: 0, color: "#64748B" }}>Nothing is available to send from this warehouse.</p>
        ) : (
          <div className="overflow-x-auto">
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
              <thead><tr style={{ textAlign: "left", color: "#64748B" }}><th style={{ padding: 8 }}>Product</th><th style={{ padding: 8 }}>Available</th><th style={{ padding: 8 }}>Send</th></tr></thead>
              <tbody>
                {stock.map((product) => (
                  <tr key={product.id} style={{ borderTop: "1px solid #EDF1F6" }}>
                    <td style={{ padding: 8 }}><strong>{product.name}</strong><div style={{ color: "#64748B", fontSize: 11 }}>{product.sku}</div></td>
                    <td style={{ padding: 8 }}>{product.available}</td>
                    <td style={{ padding: 8 }}>
                      <input type="number" min="0" max={product.available} step="1" inputMode="numeric" aria-label={`Units of ${product.name} to send`}
                        value={quantities[product.id] ?? ""} onChange={(event) => setQuantities((current) => ({ ...current, [product.id]: event.target.value }))}
                        style={{ ...field, width: 100 }} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {error && <p role="alert" style={{ margin: 0, color: "#B91C1C", fontWeight: 600 }}>{error}</p>}
        <div className="flex flex-wrap gap-2.5">
          <button type="submit" className="shop-refresh-button" disabled={busy || loading || !fromCode || !toCode}>{busy ? "Creating…" : "Create transfer"}</button>
          <button type="button" onClick={(event) => event.currentTarget.closest("dialog").close()} disabled={busy}
            className="rounded-lg border border-brand-border bg-white px-4 py-2 font-bold">Cancel</button>
        </div>
      </form>
    </Modal>
  );
}
