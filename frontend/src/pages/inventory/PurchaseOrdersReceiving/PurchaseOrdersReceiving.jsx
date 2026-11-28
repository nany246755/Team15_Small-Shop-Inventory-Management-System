
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import { useAuth } from "../../../hooks/useAuth.js";
import { reviewPurchaseOrder } from "../../../services/inventoryApi.js";
import { inventoryFetch } from "../../../services/inventoryFetch.js";
import CreatePurchaseOrderDialog from "./CreatePurchaseOrderDialog.jsx";
import "../WarehouseInventoryReorder/inventory-theme.css";

const BRANCH_CODE = "CENTRAL_WAREHOUSE";
const ORDER_STATUSES = ["ALL", "DRAFT", "SUBMITTED", "APPROVED", "PLACED", "PARTIAL", "RECEIVED", "REJECTED", "CANCELLED"];

const styles = {
  page: {
    minHeight: "100vh",
    background: "#f3f6fb",
    color: "#14213d",
    fontFamily: "Arial, sans-serif",
  },
  container: {
    maxWidth: 1150,
    margin: "0 auto",
    padding: "30px 24px 60px",
  },
  card: {
    background: "#fff",
    border: "1px solid #e2e8f0",
    borderRadius: 14,
    padding: 20,
  },
  button: {
    padding: "10px 16px",
    borderRadius: 9,
    border: "1px solid #dbe3ee",
    background: "#fff",
    color: "#14213d",
    cursor: "pointer",
  },
  tab: {
    border: 0,
    background: "transparent",
    padding: "14px 18px",
    cursor: "pointer",
    fontWeight: 600,
  },
  table: {
    width: "100%",
    borderCollapse: "collapse",
    textAlign: "left",
    fontSize: 14,
  },
  cell: {
    padding: "14px 12px",
    borderBottom: "1px solid #edf1f6",
  },
};

function formatDate(value) {
  if (!value) return "—";

  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "—"
    : date.toLocaleDateString();
}

function formatMoney(value) {
  return Number(value || 0).toFixed(2);
}

function PurchaseOrderReview({ orderId, getAccessToken, onReviewed }) {
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function decide(action) {
    if (saving) return;
    setSaving(true);
    setError("");
    try {
      const result = await reviewPurchaseOrder(getAccessToken, orderId, action, action === "reject" ? reason.trim() : "");
      onReviewed(result);
    } catch (problem) {
      setError(problem.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mt-5 grid gap-3 border-t border-brand-border pt-4">
      <label className="grid max-w-md gap-1.5 text-sm font-semibold">
        Rejection reason
        <textarea rows={2} maxLength={500} value={reason} onChange={(event) => setReason(event.target.value)}
          disabled={saving} className="rounded-lg border border-brand-border px-3 py-2 font-normal" />
      </label>
      {error && <p role="alert" className="text-sm font-semibold text-rose-700">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={saving} onClick={() => decide("approve")} className="shop-refresh-button">Approve purchase order</button>
        <button type="button" disabled={saving || !reason.trim()} onClick={() => decide("reject")} className="rounded-lg border border-rose-200 px-3 py-2 text-sm font-semibold text-rose-700 disabled:opacity-50">Reject purchase order</button>
      </div>
    </div>
  );
}

export default function PurchaseOrdersReceiving() {
  const { user, getAccessToken } = useAuth();
  const isOwner = user?.role === "OWNER";
  const [params, setParams] = useSearchParams();
  const [tab, setTab] = useState("orders");
  const [suppliers, setSuppliers] = useState([]);
  const [orders, setOrders] = useState([]);
  const [summary, setSummary] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [selectedOrderId, setSelectedOrderId] = useState(null);
  const [reviewNotice, setReviewNotice] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [draftCreated, setDraftCreated] = useState(false);
  const [reload, setReload] = useState(0);
  const status = ORDER_STATUSES.find((value) => value === params.get("status")) ?? "ALL";
  const selectedOrder = orders.find((order) => order.id === selectedOrderId);

  useEffect(() => {
    const controller = new AbortController();

    async function loadData() {
      setLoading(true);
      setError("");

      try {
        const options = { getAccessToken, signal: controller.signal };
        const [supplierResponse, orderResponse] = await Promise.all([
          inventoryFetch("/suppliers", options),
          inventoryFetch(`/purchase-orders?branchCode=${BRANCH_CODE}`, options),
        ]);

        if (!supplierResponse.ok || !orderResponse.ok) {
          throw new Error(
            `API error: suppliers ${supplierResponse.status}, orders ${orderResponse.status}`
          );
        }

        const [supplierData, orderData] = await Promise.all([
          supplierResponse.json(),
          orderResponse.json(),
        ]);

        if (!controller.signal.aborted) {
          setSuppliers(supplierData.suppliers || []);
          setOrders(orderData.purchaseOrders || []);
          setSummary(orderData.summary || {});
        }
      } catch (err) {
        if (!controller.signal.aborted) setError(err.message || "Unable to load purchase orders");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }

    loadData();
    return () => controller.abort();
  }, [getAccessToken, reload]);

  function handleDraftCreated() {
    setCreateOpen(false);
    setDraftCreated(true);
    setSearch("");
    updateStatusFilter("ALL");
    setSelectedOrderId(null);
    setReload((value) => value + 1);
  }

  function updateStatusFilter(value) {
    setParams((current) => {
      const next = new URLSearchParams(current);
      if (value === "ALL") next.delete("status");
      else next.set("status", value);
      return next;
    }, { replace: true });
  }

  function orderReviewed(result) {
    setOrders((current) => current.map((order) => order.id === result.id ? { ...order, status: result.status } : order));
    setReviewNotice(`Purchase order ${result.status.toLowerCase()}.`);
    setReload((value) => value + 1);
  }

  const filteredOrders = orders.filter((order) => {
    const term = search.trim().toLowerCase();

    const matchesSearch =
      order.id.toLowerCase().includes(term) ||
      order.supplierName.toLowerCase().includes(term);

    const matchesStatus =
      status === "ALL" || order.status === status;

    return matchesSearch && matchesStatus;
  });

  const metrics = [
    ["Total Orders", summary.totalOrders ?? 0],
    ["Draft Orders", summary.draftOrders ?? 0],
    ["Pending Orders", summary.pendingOrders ?? 0],
    ["Partial Receipts", summary.partialOrders ?? 0],
    ["Received Orders", summary.receivedOrders ?? 0],
  ];

  const headerCell = {
    ...styles.cell,
    background: "#f7f9fc",
    fontSize: 12,
    color: "#61718e",
    textTransform: "uppercase",
  };

  return (
   <div className="po-page" style={styles.page}>
      <main style={styles.container}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 16,
            flexWrap: "wrap",
            marginBottom: 24,
          }}
        >
          <div>
            <div style={{ color: "#64748b", fontSize: 13 }}>
              Inventory / Central Warehouse
            </div>
           <h1
  className="po-title"
  style={{ margin: "10px 0", fontSize: 28 }}
>
              Purchase Orders & Receiving
            </h1>
            <p style={{ color: "#64748b", margin: 0 }}>
              Monitor supplier orders and warehouse deliveries.
            </p>
          </div>

          <button
  type="button"
  className="po-refresh"
  style={styles.button}
  onClick={() => setReload((value) => value + 1)}
  disabled={loading}
>
  {loading ? "Loading..." : "Refresh"}
</button>
        </div>

        {error && (
          <div
            role="alert"
            style={{
              ...styles.card,
              borderColor: "#fecaca",
              color: "#991b1b",
              marginBottom: 20,
            }}
          >
            {error}
          </div>
        )}

        {draftCreated && (
          <p className="mb-5 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-emerald-800" role="status">
            Purchase order saved as a draft.
          </p>
        )}

        <div
          style={{
            display: "grid",
            gridTemplateColumns:
              "repeat(auto-fit, minmax(170px, 1fr))",
            gap: 14,
            marginBottom: 26,
          }}
        >
          {metrics.map(([label, value]) => (
           <div
  key={label}
  className="po-metric"
  style={styles.card}
>
              <div
                style={{
                  color: "#64748b",
                  fontSize: 13,
                  marginBottom: 12,
                }}
              >
                {label}
              </div>
              <div style={{ fontSize: 29, fontWeight: 700 }}>
                {value}
              </div>
            </div>
          ))}
        </div>

        <div
          style={{
            display: "flex",
            borderBottom: "1px solid #dbe3ee",
            marginBottom: 20,
            flexWrap: "wrap",
          }}
        >
          {[
            ["orders", "Purchase Orders"],
            ["suppliers", "Suppliers"],
            ["receiving", "Receiving"],
          ].map(([key, label]) => (
            <button
              type="button"
              key={key}
              onClick={() => setTab(key)}
              style={{
                ...styles.tab,
                color: tab === key ? "#14213d" : "#7890b2",
                borderBottom:
                  tab === key
                    ? "2px solid #f59e0b"
                    : "2px solid transparent",
              }}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === "orders" && (
          <>
            <div
              style={{
                display: "flex",
                gap: 12,
                marginBottom: 18,
                flexWrap: "wrap",
              }}
            >
              <input
                aria-label="Search purchase orders"
                placeholder="Search order ID or supplier..."
                value={search}
                onChange={(event) =>
                  setSearch(event.target.value)
                }
                style={{
                  ...styles.button,
                  flex: 1,
                  minWidth: 220,
                }}
              />

              <select
                aria-label="Filter order status"
                value={status}
                onChange={(event) => updateStatusFilter(event.target.value)}
                style={styles.button}
              >
                {ORDER_STATUSES.map((value) => (
                  <option key={value} value={value}>
                    {value === "ALL"
                      ? "All Statuses"
                      : value}
                  </option>
                ))}
              </select>

              <button
                type="button"
                className={isOwner ? "po-refresh" : undefined}
                style={isOwner ? styles.button : { ...styles.button, opacity: 0.55, cursor: "not-allowed" }}
                disabled={!isOwner}
                title={isOwner ? undefined : "Owner access required"}
                onClick={() => {
                  setDraftCreated(false);
                  setCreateOpen(true);
                }}
              >
                + Create Purchase Order
              </button>
            </div>

            <div style={styles.card}>
              <h3 style={{ marginTop: 0 }}>
                Warehouse Purchase Orders
              </h3>

              {loading ? (
                <p>Loading purchase orders...</p>
              ) : filteredOrders.length === 0 ? (
                <div
                  style={{
                    padding: "48px 20px",
                    textAlign: "center",
                    color: "#64748b",
                  }}
                >
                  <div style={{ fontSize: 36 }}>📦</div>
                  <h3 style={{ color: "#14213d" }}>
                    {status === "SUBMITTED" ? "No submitted purchase orders match your filters" : "No purchase orders found"}
                  </h3>
                  {status !== "SUBMITTED" && <p>
                    Purchase orders will appear here when
                    they are created.
                  </p>}
                </div>
              ) : (
                <div style={{ overflowX: "auto" }}>
                  <table style={styles.table}>
                    <thead>
                      <tr>
                        {[
                          "Order ID",
                          "Supplier",
                          "Status",
                          "Created",
                          "Ordered",
                          "Received",
                          "Total",
                          "Details",
                        ].map((heading) => (
                          <th key={heading} style={headerCell}>
                            {heading}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {filteredOrders.map((order) => (
                        <tr key={order.id}>
                          <td style={styles.cell}>
                            {order.id.slice(0, 8)}...
                          </td>
                          <td style={styles.cell}>
                            {order.supplierName}
                          </td>
                          <td style={styles.cell}>
                            {order.status}
                          </td>
                          <td style={styles.cell}>
                            {formatDate(order.createdAt)}
                          </td>
                          <td style={styles.cell}>
                            {order.totalOrderedUnits}
                          </td>
                          <td style={styles.cell}>
                            {order.totalReceivedUnits}
                          </td>
                          <td style={styles.cell}>
                            {formatMoney(order.totalAmount)}
                          </td>
                          <td style={styles.cell}>
                            <button
                              type="button"
                              style={styles.button}
                              onClick={() =>
                                setSelectedOrderId(order.id)
                              }
                            >
                              View
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        )}

        {tab === "suppliers" && (
          <div
  className="po-panel po-supplier-panel"
  style={styles.card}
>
  <h3 style={{ marginTop: 0 }}>
    Supplier Catalog
  </h3>

            {loading ? (
              <p>Loading suppliers...</p>
            ) : suppliers.length === 0 ? (
              <p>No suppliers found.</p>
            ) : (
              <div style={{ overflowX: "auto" }}>
                <table
  className="po-supplier-table"
  style={styles.table}
>
                  <thead>
                    <tr>
                      {[
                        "Supplier",
                        "Lead Time",
                        "Active Products",
                      ].map((heading) => (
                        <th key={heading} style={headerCell}>
                          {heading}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {suppliers.map((supplier) => (
                      <tr key={supplier.id}>
                        <td style={styles.cell}>
                          <strong>{supplier.name}</strong>
                        </td>
                        <td style={styles.cell}>
                          {supplier.leadTimeDays} days
                        </td>
                        <td style={styles.cell}>
                          {supplier.productCount}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {tab === "receiving" && (
          <div style={styles.card}>
            <h3 style={{ marginTop: 0 }}>
              Goods Receiving
            </h3>
            <p style={{ color: "#64748b" }}>
              Receiving becomes available when purchase
              orders have been placed and authenticated
              receiving operations are connected.
            </p>

            <div style={{ marginTop: 20 }}>
              {orders
                .filter((order) =>
                  ["PLACED", "PARTIAL"].includes(
                    order.status
                  )
                )
                .map((order) => (
                  <div
                    key={order.id}
                    style={{
                      padding: 15,
                      borderBottom:
                        "1px solid #e2e8f0",
                    }}
                  >
                    <strong>{order.supplierName}</strong>
                    <p>
                      Received {order.totalReceivedUnits} /
                      {" "}{order.totalOrderedUnits} units
                    </p>
                    <button
                      type="button"
                      style={styles.button}
                      onClick={() => setSelectedOrderId(order.id)}
                    >
                      View Receiving Progress
                    </button>
                  </div>
                ))}

              {!orders.some((order) =>
                ["PLACED", "PARTIAL"].includes(
                  order.status
                )
              ) && (
                <p>No orders currently awaiting receipt.</p>
              )}
            </div>
          </div>
        )}

        {reviewNotice && <p role="status" className="mt-4 rounded-xl bg-teal-50 p-3 text-sm font-semibold text-teal-900">{reviewNotice}</p>}

        {selectedOrder && (
          <section
            style={{
              ...styles.card,
              marginTop: 20,
              borderColor: "#f59e0b",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <h3>Order Details</h3>
              <button
                type="button"
                style={styles.button}
                onClick={() => setSelectedOrderId(null)}
              >
                Close
              </button>
            </div>

            <p>
              <strong>ID:</strong> {selectedOrder.id}
            </p>
            <p>
              <strong>Supplier:</strong>{" "}
              {selectedOrder.supplierName}
            </p>
            <p>
              <strong>Status:</strong>{" "}
              {selectedOrder.status}
            </p>
            {selectedOrder.expectedDeliveryDate && (
              <p><strong>Expected delivery:</strong> {formatDate(selectedOrder.expectedDeliveryDate)}</p>
            )}

            <div style={{ overflowX: "auto" }}>
              <table style={styles.table}>
                <thead>
                  <tr>
                    {[
                      "Product",
                      "Ordered",
                      "Received",
                      "Remaining",
                    ].map((heading) => (
                      <th key={heading} style={headerCell}>
                        {heading}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {selectedOrder.items.map((item) => (
                    <tr key={item.id}>
                      <td style={styles.cell}>
                        {item.name}
                      </td>
                      <td style={styles.cell}>
                        {item.orderedQty}
                      </td>
                      <td style={styles.cell}>
                        {item.receivedQty}
                      </td>
                      <td style={styles.cell}>
                        {item.remainingQty}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {user?.role === "OWNER" && selectedOrder.status === "SUBMITTED" && (
              <PurchaseOrderReview key={selectedOrder.id} orderId={selectedOrder.id} getAccessToken={getAccessToken} onReviewed={orderReviewed} />
            )}
          </section>
        )}

        {createOpen && isOwner && (
          <CreatePurchaseOrderDialog
            suppliers={suppliers}
            loadingSuppliers={loading}
            loadError={error}
            branchCode={BRANCH_CODE}
            getAccessToken={getAccessToken}
            onClose={() => setCreateOpen(false)}
            onCreated={handleDraftCreated}
          />
        )}
      </main>
    </div>
  );
}
