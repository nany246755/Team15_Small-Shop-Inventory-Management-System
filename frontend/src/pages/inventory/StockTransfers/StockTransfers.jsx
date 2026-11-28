import { useEffect, useMemo, useState } from "react";
import {
  ArrowRightLeft,
  ArrowRight,
  Boxes,
  CheckCircle2,
  Clock3,
  Package,
  RefreshCw,
  Store,
  Truck,
  Warehouse,
  X,
} from "lucide-react";

import "../WarehouseInventoryReorder/inventory-theme.css";
import { useAuth } from "../../../hooks/useAuth.js";
import NewTransferForm from "./NewTransferForm.jsx";
import TransferActions from "./TransferActions.jsx";
import { createTransferApi } from "./transferApi.js";
import { inventoryFetch } from "../../../services/inventoryFetch.js";

const palette = {
  midnight: "#14213D",
  marigold: "#FCA311",
  background: "#F2F5FA",
  border: "#DEE5EF",
  muted: "#64748B",
};

const statuses = [
  "ALL",
  "DRAFT",
  "APPROVED",
  "DISPATCHED",
  "PARTIAL",
  "DISCREPANCY",
  "RECEIVED",
  "COMPLETED",
  "REJECTED",
  "CANCELLED",
];

function formatDate(date) {
  if (!date) return "—";
  const value = new Date(date);
  return Number.isNaN(value.getTime())
    ? "—"
    : value.toLocaleDateString();
}

function statusStyle(status) {
  const colors = {
    DRAFT: ["#F1F5F9", "#475569"],
    APPROVED: ["#EFF6FF", "#1D4ED8"],
    DISPATCHED: ["#FFF7E6", "#9A5800"],
    PARTIAL: ["#FFF7E6", "#9A5800"],
    DISCREPANCY: ["#FEF2F2", "#B91C1C"],
    RECEIVED: ["#EAF8F2", "#047857"],
    COMPLETED: ["#EAF8F2", "#047857"],
    REJECTED: ["#FEF2F2", "#B91C1C"],
    CANCELLED: ["#F1F5F9", "#475569"],
  };

  const [background, color] =
    colors[status] || ["#F1F5F9", "#475569"];

  return {
    display: "inline-block",
    padding: "7px 11px",
    borderRadius: 999,
    background,
    color,
    fontSize: 12,
    fontWeight: 700,
  };
}

const panel = {
  background: "#FFFFFF",
  border: `1px solid ${palette.border}`,
  borderRadius: 15,
  boxShadow: "0 5px 18px rgb(20 33 61 / 4%)",
};

const cellStyle = {
  padding: "15px 14px",
  borderBottom: "1px solid #EDF1F6",
  textAlign: "left",
  fontSize: 13,
};

export default function StockTransfers() {
  // Actions are sent with the signed-in user's token; only the Owner may run them (the backend checks).
  const { user, getAccessToken } = useAuth();
  const isOwner = user?.role === "OWNER";
  const transferApi = useMemo(() => createTransferApi(getAccessToken), [getAccessToken]);
  const [showForm, setShowForm] = useState(false);
  const [data, setData] = useState({
    summary: {},
    locations: [],
    transfers: [],
  });

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const [status, setStatus] = useState("ALL");
  const [search, setSearch] = useState("");
  const [kind, setKind] = useState("ALL");
  const [selected, setSelected] = useState(null);

  // After an action the list reloads; keep showing the same transfer with its new status.
  useEffect(() => {
    setSelected((current) => (current ? data.transfers.find((transfer) => transfer.id === current.id) ?? null : null));
  }, [data.transfers]);

  useEffect(() => {
    const controller = new AbortController();

    async function loadTransfers() {
      setLoading(true);
      setError("");

      try {
        const response = await inventoryFetch(
          "/stock-transfers",
          { signal: controller.signal, getAccessToken }
        );

        if (!response.ok) {
          throw new Error(
            `Unable to load transfers (HTTP ${response.status})`
          );
        }

        const result = await response.json();

        if (!controller.signal.aborted) {
          setData({
            summary: result.summary || {},
            locations: result.locations || [],
            transfers: result.transfers || [],
          });
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(err.message || "Failed to load transfers");
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    loadTransfers();

    return () => controller.abort();
  }, [reload, getAccessToken]);

  const transfers = data.transfers.filter((transfer) => {
    const term = search.trim().toLowerCase();

    const matchesSearch = [
      transfer.requestId,
      transfer.fromCode,
      transfer.toCode,
      transfer.fromName,
      transfer.toName,
    ]
      .some((field) =>
        String(field || "").toLowerCase().includes(term)
      );

    return (
      matchesSearch &&
      (status === "ALL" || transfer.status === status) &&
      (kind === "ALL" || transfer.transferKind === kind)
    );
  });

  const summary = data.summary;

  const metrics = [
    {
      label: "Total Transfers",
      value: summary.totalTransfers ?? 0,
      icon: ArrowRightLeft,
      accent: palette.marigold,
    },
    {
      label: "Draft Transfers",
      value: summary.drafts ?? 0,
      icon: Package,
      accent: "#64748B",
    },
    {
      label: "Approved",
      value: summary.approved ?? 0,
      icon: CheckCircle2,
      accent: "#2563EB",
    },
    {
      label: "In Progress",
      value: summary.inProgress ?? 0,
      icon: Truck,
      accent: palette.marigold,
    },
    {
      label: "Completed",
      value: summary.completed ?? 0,
      icon: Boxes,
      accent: "#059669",
    },
  ];

  return (
    <div
      style={{
        minHeight: "100vh",
        background: palette.background,
        color: palette.midnight,
      }}
    >
      <main
        style={{
          maxWidth: 1150,
          margin: "auto",
          padding: "30px 24px 65px",
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 16,
            marginBottom: 25,
          }}
        >
          <div>
            <p
              style={{
                margin: 0,
                fontSize: 13,
                color: palette.muted,
              }}
            >
              Inventory / Warehouse & Shops
            </p>

            <h1
              style={{
                margin: "9px 0",
                fontSize: 29,
                fontWeight: 800,
              }}
            >
              Stock Transfers
            </h1>

            <p style={{ margin: 0, color: palette.muted }}>
              Track warehouse dispatches and branch receipts.
            </p>
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
            {isOwner && (
              <button type="button" className="shop-refresh-button" onClick={() => setShowForm((shown) => !shown)}>
                <ArrowRightLeft size={16} />
                New transfer
              </button>
            )}
            <button
              type="button"
              className="shop-refresh-button"
              onClick={() => setReload((n) => n + 1)}
              disabled={loading}
            >
              <RefreshCw size={16} />
              Refresh transfers
            </button>
          </div>
        </div>

        {isOwner && showForm && (
          <NewTransferForm
            api={transferApi}
            locations={data.locations}
            onCreated={() => { setShowForm(false); setReload((n) => n + 1); }}
            onCancel={() => setShowForm(false)}
          />
        )}

        {error && (
          <div
            role="alert"
            style={{
              ...panel,
              padding: 16,
              borderColor: "#FCA5A5",
              color: "#B91C1C",
              marginBottom: 20,
            }}
          >
            {error}
          </div>
        )}

        <div
          style={{
            display: "grid",
            gridTemplateColumns:
              "repeat(auto-fit, minmax(175px, 1fr))",
            gap: 14,
            marginBottom: 26,
          }}
        >
          {metrics.map((metric) => {
            const Icon = metric.icon;

            return (
              <div
                key={metric.label}
                style={{
                  ...panel,
                  borderTop: `4px solid ${metric.accent}`,
                  padding: 19,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    color: palette.muted,
                    fontSize: 13,
                  }}
                >
                  {metric.label}
                  <Icon
                    size={20}
                    color={metric.accent}
                  />
                </div>

                <div
                  style={{
                    fontSize: 30,
                    fontWeight: 800,
                    marginTop: 13,
                  }}
                >
                  {metric.value}
                </div>
              </div>
            );
          })}
        </div>

        <section
          style={{
            ...panel,
            padding: 20,
            marginBottom: 20,
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 14,
              flexWrap: "wrap",
            }}
          >
            <div
              style={{
                background: "#EFF6FF",
                borderRadius: 12,
                padding: 12,
              }}
            >
              <Warehouse size={25} color="#2563EB" />
            </div>

            <div>
              <strong>Central Warehouse</strong>
              <div
                style={{
                  color: palette.muted,
                  fontSize: 12,
                }}
              >
                CENTRAL_WAREHOUSE
              </div>
            </div>

            <ArrowRight color={palette.marigold} />

            <div
              style={{
                background: "#FFF6DF",
                borderRadius: 12,
                padding: 12,
              }}
            >
              <Store
                size={25}
                color={palette.midnight}
              />
            </div>

            <div>
              <strong>Main Branch</strong>
              <div
                style={{
                  color: palette.muted,
                  fontSize: 12,
                }}
              >
                MAIN
              </div>
            </div>

            <span
              style={{
                marginLeft: "auto",
                color: palette.muted,
                fontSize: 12,
              }}
            >
              Replenishment transfer route
            </span>
          </div>
        </section>

        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: 12,
            alignItems: "center",
            marginBottom: 18,
          }}
        >
          <input
            aria-label="Search transfers"
            placeholder="Search transfer ID or location..."
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            style={{
              flex: 1,
              minWidth: 200,
              background: "#FFFFFF",
              border: `1px solid ${palette.border}`,
              padding: "13px 15px",
              borderRadius: 10,
              fontSize: 13,
            }}
          />

          <select
            aria-label="Filter transfer status"
            value={status}
            onChange={(event) =>
              setStatus(event.target.value)
            }
            style={{
              backgroundColor: "#FFFFFF",
              border: `1px solid ${palette.border}`,
              borderRadius: 10,
              fontSize: 13,
            }}
          >
            {statuses.map((value) => (
              <option key={value} value={value}>
                {value === "ALL"
                  ? "All Statuses"
                  : value}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter transfer type"
            value={kind}
            onChange={(event) =>
              setKind(event.target.value)
            }
            style={{
              backgroundColor: "#FFFFFF",
              border: `1px solid ${palette.border}`,
              borderRadius: 10,
              fontSize: 13,
            }}
          >
            <option value="ALL">All Types</option>
            <option value="REPLENISHMENT">
              Replenishment
            </option>
            <option value="DAMAGED_RETURN">
              Damaged Return
            </option>
          </select>

          <button
            type="button"
            disabled
            title="Available after authenticated transfer creation is connected"
            style={{
              padding: "13px 17px",
              borderRadius: 10,
              background: "#FCA311",
              color: "#14213D",
              opacity: 0.55,
              fontWeight: 700,
              border: 0,
              cursor: "not-allowed",
            }}
          >
            + Create Transfer
          </button>
        </div>

        <section
          style={{
            ...panel,
            overflow: "hidden",
            marginBottom: 22,
          }}
        >
          <div
            style={{
              padding: "19px 20px",
              borderLeft: `5px solid ${palette.marigold}`,
              borderBottom: `1px solid ${palette.border}`,
            }}
          >
            <h2 style={{ margin: 0, fontSize: 17 }}>
              Transfer History
            </h2>
            <p
              style={{
                margin: "5px 0 0",
                color: palette.muted,
                fontSize: 12,
              }}
            >
              {transfers.length} matching transfers
            </p>
          </div>

          {loading ? (
            <p style={{ padding: 30 }}>
              Loading transfers...
            </p>
        
          ) : transfers.length === 0 ? (
            <div
              style={{
                padding: "52px 24px",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                textAlign: "center",
              }}
            >
              <div
                style={{
                  width: 78,
                  height: 78,
                  borderRadius: 22,
                  background: "#FFF6DF",
                  display: "grid",
                  placeItems: "center",
                  marginBottom: 18,
                }}
              >
                <ArrowRightLeft
                  size={35}
                  color={palette.marigold}
                  style={{ display: "block" }}
                />
              </div>

              <h3
                style={{
                  margin: "0 0 9px",
                  fontSize: 19,
                  color: palette.midnight,
                }}
              >
                {data.transfers.length === 0
                  ? "No stock transfers yet"
                  : "No matching transfers"}
              </h3>

              <p
                style={{
                  color: palette.muted,
                  margin: 0,
                  maxWidth: 430,
                  lineHeight: 1.7,
                  fontSize: 13,
                }}
              >
                {data.transfers.length === 0
                  ? "Warehouse dispatches and branch receipts will appear here once transfers are created."
                  : "Try adjusting your search or transfer filters."}
              </p>

              <div
                style={{
                  marginTop: 25,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexWrap: "wrap",
                  gap: 12,
                }}
              >
                {[
                  "Warehouse",
                  "In Transit",
                  "Shop",
                ].map((stage, index) => (
                  <div
                    key={stage}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 12,
                    }}
                  >
                    {index > 0 && (
                      <ArrowRight
                        size={17}
                        color={palette.marigold}
                        style={{ display: "block" }}
                      />
                    )}

                    <span
                      style={{
                        padding: "10px 15px",
                        background:
                          index === 1
                            ? "#FFF6DF"
                            : "#F1F5F9",
                        borderRadius: 9,
                        color: palette.midnight,
                        fontSize: 12,
                        fontWeight: 700,
                      }}
                    >
                      {stage}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ) : (

            <div style={{ overflowX: "auto" }}>
              <table
                style={{
                  borderCollapse: "collapse",
                  width: "100%",
                }}
              >
                <thead
                  style={{
                    background: palette.midnight,
                    color: "#FFFFFF",
                  }}
                >
                  <tr>
                    {[
                      "Transfer",
                      "Route",
                      "Type",
                      "Status",
                      "Dispatched",
                      "Received",
                      "In Transit",
                      "Details",
                    ].map((heading) => (
                      <th
                        key={heading}
                        style={{
                          ...cellStyle,
                          color: "#FFFFFF",
                        }}
                      >
                        {heading}
                      </th>
                    ))}
                  </tr>
                </thead>

                <tbody>
                  {transfers.map((transfer) => (
                    <tr key={transfer.id}>
                      <td style={cellStyle}>
                        <strong>
                          {transfer.requestId}
                        </strong>
                        <div
                          style={{
                            color: palette.muted,
                            fontSize: 11,
                            marginTop: 4,
                          }}
                        >
                          {formatDate(transfer.createdAt)}
                        </div>
                      </td>

                      <td style={cellStyle}>
                        {transfer.fromCode}
                        <ArrowRight
                          size={13}
                          style={{
                            display: "inline",
                            margin: "0 5px",
                          }}
                        />
                        {transfer.toCode}
                      </td>

                      <td style={cellStyle}>
                        {transfer.transferKind}
                      </td>

                      <td style={cellStyle}>
                        <span
                          style={statusStyle(
                            transfer.status
                          )}
                        >
                          {transfer.status}
                        </span>
                      </td>

                      <td style={cellStyle}>
                        {transfer.totalDispatched}
                      </td>

                      <td style={cellStyle}>
                        {transfer.totalReceived}
                      </td>

                      <td style={cellStyle}>
                        {transfer.totalInTransit}
                      </td>

                      <td style={cellStyle}>
                        <button
                          type="button"
                          onClick={() =>
                            setSelected(transfer)
                          }
                          style={{
                            padding: "8px 13px",
                            borderRadius: 8,
                            border:
                              `1px solid ${palette.border}`,
                            background: "#FFF6DF",
                            color: palette.midnight,
                            cursor: "pointer",
                          }}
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
        </section>

        <section
          style={{
            ...panel,
            padding: 20,
          }}
        >
          <h2 style={{ marginTop: 0, fontSize: 17 }}>
            Transfer Workflow
          </h2>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              flexWrap: "wrap",
              gap: 10,
              color: palette.muted,
              fontSize: 13,
            }}
          >
            <Clock3 size={18} />
            Draft
            <ArrowRight size={16} />
            Approved
            <ArrowRight size={16} />
            Dispatched
            <ArrowRight size={16} />
            Received
            <ArrowRight size={16} />
            Completed
          </div>

          <p
            style={{
              fontSize: 12,
              marginBottom: 0,
              color: palette.muted,
            }}
          >
            Partial deliveries and discrepancies are
            handled separately when quantities differ.
            Transfer actions require authenticated access.
          </p>
        </section>

        {selected && (
          <div
            style={{
              ...panel,
              marginTop: 20,
              padding: 22,
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 12,
              }}
            >
              <h2 style={{ margin: 0, fontSize: 18 }}>
                Transfer Details
              </h2>

              <button
                type="button"
                onClick={() => setSelected(null)}
                aria-label="Close transfer details"
                style={{
                  border: 0,
                  background: "#FFF6DF",
                  borderRadius: 8,
                  padding: 8,
                  cursor: "pointer",
                }}
              >
                <X size={18} />
              </button>
            </div>

            <p>
              <strong>Request:</strong>{" "}
              {selected.requestId}
            </p>

            <p>
              <strong>Status:</strong>{" "}
              {selected.status}
            </p>

            <p>
              <strong>Route:</strong>{" "}
              {selected.fromName} → {selected.toName}
            </p>

            {selected.discrepancyReason && (
              <p>
                <strong>Discrepancy:</strong>{" "}
                {selected.discrepancyReason}
              </p>
            )}

            <div style={{ overflowX: "auto" }}>
              <table
                style={{
                  width: "100%",
                  borderCollapse: "collapse",
                }}
              >
                <thead
                  style={{
                    background: palette.midnight,
                    color: "#FFFFFF",
                  }}
                >
                  <tr>
                    {[
                      "Product",
                      "Requested",
                      "Dispatched",
                      "Received",
                      "Lost",
                      "In Transit",
                    ].map((heading) => (
                      <th
                        key={heading}
                        style={cellStyle}
                      >
                        {heading}
                      </th>
                    ))}
                  </tr>
                </thead>

                <tbody>
                  {selected.items.map((item) => (
                    <tr key={item.productId}>
                      <td style={cellStyle}>
                        <strong>{item.name}</strong>
                        <div
                          style={{
                            color: palette.muted,
                            fontSize: 11,
                          }}
                        >
                          {item.sku}
                        </div>
                      </td>
                      <td style={cellStyle}>
                        {item.requestedQty}
                      </td>
                      <td style={cellStyle}>
                        {item.dispatchedQty}
                      </td>
                      <td style={cellStyle}>
                        {item.receivedQty}
                      </td>
                      <td style={cellStyle}>
                        {item.lostQty}
                      </td>
                      <td style={cellStyle}>
                        {item.inTransitQty}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {isOwner && (
              <TransferActions transfer={selected} api={transferApi} onDone={() => setReload((n) => n + 1)} />
            )}
          </div>
        )}
      </main>
    </div>
  );
}
