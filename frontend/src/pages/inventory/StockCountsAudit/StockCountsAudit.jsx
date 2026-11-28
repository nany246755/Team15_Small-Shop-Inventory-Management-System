
import { useEffect, useState } from "react";
import {
  ClipboardCheck,
  ClipboardList,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  RefreshCw,
  History,
  Package,
  Plus,
  ArrowUpRight,
  ArrowDownRight,
  Search,
  ShieldCheck,
} from "lucide-react";

import "./StockCountsAudit.css";
import NewStockCountDialog from "./NewStockCountDialog.jsx";
import { useAuth } from "../../../hooks/useAuth.js";
import { inventoryFetch } from "../../../services/inventoryFetch.js";

const EMPTY_DATA = {
  summary: {},
  locations: [],
  counts: [],
  auditEvents: [],
  movements: [],
  damagedMovements: [],
};

const tabs = [
  { id: "counts", label: "Stock Counts", icon: ClipboardList },
  { id: "audit", label: "Audit Log", icon: History },
  { id: "movements", label: "Stock Movements", icon: Package },
  {
    id: "damaged",
    label: "Damaged Stock History",
    icon: AlertTriangle,
  },
];

function formatNumber(value) {
  return Number(value || 0).toLocaleString();
}

function formatDate(value) {
  if (!value) return "—";

  const date = new Date(value);

  return Number.isNaN(date.getTime())
    ? "—"
    : date.toLocaleString();
}

function formatLabel(value) {
  if (!value) return "—";

  return String(value)
    .replaceAll("_", " ")
    .toLowerCase()
    .replace(/\b\w/g, (character) => character.toUpperCase());
}

function StatusBadge({ status }) {
  return (
    <span
      className={`sca-status sca-status-${String(
        status || ""
      ).toLowerCase()}`}
    >
      {formatLabel(status)}
    </span>
  );
}

function QuantityChange({ value }) {
  const amount = Number(value || 0);

  return (
    <span
      className={
        amount > 0
          ? "sca-quantity positive"
          : amount < 0
            ? "sca-quantity negative"
            : "sca-quantity"
      }
    >
      {amount > 0 && <ArrowUpRight size={15} />}
      {amount < 0 && <ArrowDownRight size={15} />}
      {amount > 0 ? "+" : ""}
      {formatNumber(amount)}
    </span>
  );
}

function EmptyState({ title, description }) {
  return (
    <div className="sca-empty">
      <ClipboardCheck size={43} strokeWidth={1.6} />
      <h3>{title}</h3>
      <p>{description}</p>
    </div>
  );
}

function matchesSearch(record, search) {
  const term = search.trim().toLowerCase();

  if (!term) return true;

  return Object.values(record).some((value) => {
    if (
      value === null ||
      value === undefined ||
      typeof value === "object"
    ) {
      return false;
    }

    return String(value).toLowerCase().includes(term);
  });
}

export default function StockCountsAudit() {
  const { getAccessToken } = useAuth();
  const [data, setData] = useState(EMPTY_DATA);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [branchCode, setBranchCode] = useState("ALL");
  const [activeTab, setActiveTab] = useState("counts");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [search, setSearch] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const [countDialogOpen, setCountDialogOpen] = useState(false);
  const [countSubmitted, setCountSubmitted] = useState(false);

  useEffect(() => {
    const controller = new AbortController();

    async function loadOverview() {
      setLoading(true);
      setError("");

      try {
        const query =
          branchCode === "ALL"
            ? ""
            : `?branchCode=${encodeURIComponent(branchCode)}`;

        const response = await inventoryFetch(
          `/stock-counts/overview${query}`,
          { signal: controller.signal, getAccessToken }
        );

        if (!response.ok) {
          throw new Error(
            `Failed to load Stock Counts & Audit (HTTP ${response.status})`
          );
        }

        const result = await response.json();

        if (!controller.signal.aborted) {
          setData({
            summary: result.summary || {},
            locations: Array.isArray(result.locations)
              ? result.locations
              : [],
            counts: Array.isArray(result.counts)
              ? result.counts
              : [],
            auditEvents: Array.isArray(result.auditEvents)
              ? result.auditEvents
              : [],
            movements: Array.isArray(result.movements)
              ? result.movements
              : [],
            damagedMovements: Array.isArray(
              result.damagedMovements
            )
              ? result.damagedMovements
              : [],
          });
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(err.message || "Unable to load inventory data");
          setData((previous) => ({
            ...EMPTY_DATA,
            locations: previous.locations,
          }));
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    loadOverview();

    return () => controller.abort();
  }, [branchCode, refreshKey, getAccessToken]);

  const summary = data.summary;

  const metrics = [
    {
      label: "Total Counts",
      value: summary.totalCounts,
      icon: ClipboardList,
      color: "orange",
    },
    {
      label: "Pending Review",
      value: summary.pending,
      icon: History,
      color: "slate",
    },
    {
      label: "Approved",
      value: summary.approved,
      icon: CheckCircle2,
      color: "green",
    },
    {
      label: "Rejected",
      value: summary.rejected,
      icon: XCircle,
      color: "red",
    },
    {
      label: "Discrepant Counts",
      value: summary.discrepancies,
      icon: AlertTriangle,
      color: "blue",
    },
  ];

  const filteredCounts = data.counts.filter(
    (count) =>
      matchesSearch(count, search) &&
      (statusFilter === "ALL" ||
        count.status === statusFilter)
  );

  const filteredAudits = data.auditEvents.filter((event) =>
    matchesSearch(event, search)
  );

  const filteredMovements = data.movements.filter((movement) =>
    matchesSearch(movement, search)
  );

  const filteredDamaged = data.damagedMovements.filter(
    (movement) => matchesSearch(movement, search)
  );

  const tabData = {
    counts: filteredCounts,
    audit: filteredAudits,
    movements: filteredMovements,
    damaged: filteredDamaged,
  };

  const visibleRows = tabData[activeTab] || [];

  function handleCountSubmitted(submittedBranchCode) {
    setCountDialogOpen(false);
    setCountSubmitted(true);
    setActiveTab("counts");
    setStatusFilter("ALL");
    setSearch("");
    if (branchCode !== "ALL") setBranchCode(submittedBranchCode);
    setRefreshKey((value) => value + 1);
  }

  return (
    <div className="sca-screen">
      <main className="sca-container sca-main">
        <div className="sca-page-heading">
          <div>
            <p className="sca-breadcrumb">
              Inventory / Stock Control
            </p>

            <h1>Stock Counts & Audit</h1>

            <p className="sca-description">
              Review physical stock counts, discrepancies,
              and inventory movement history.
            </p>
          </div>

          <button
            type="button"
            className="sca-refresh"
            onClick={() => setRefreshKey((value) => value + 1)}
            disabled={loading}
          >
            <RefreshCw size={17} />
            Refresh data
          </button>
        </div>

        {error && (
          <div className="sca-error" role="alert">
            <AlertTriangle size={18} />
            {error}
          </div>
        )}

        {countSubmitted && (
          <p className="sca-success" role="status">Stock count submitted for review.</p>
        )}

        <section className="sca-metrics">
          {metrics.map((metric) => {
            const Icon = metric.icon;

            return (
              <div
                key={metric.label}
                className={`sca-metric sca-metric-${metric.color}`}
              >
                <div className="sca-metric-heading">
                  <span>{metric.label}</span>
                  <Icon size={21} />
                </div>

                <strong>{formatNumber(metric.value)}</strong>
              </div>
            );
          })}
        </section>

        <section className="sca-notice">
          <div className="sca-notice-icon">
            <ShieldCheck size={22} />
          </div>

          <div>
            <strong>Inventory control & audit trail</strong>
            <p>
              Physical counts are compared with expected
              quantities. Submitted counts are saved for review.
            </p>
          </div>
        </section>

        <section className="sca-toolbar">
          <div className="sca-search">
            <Search size={19} />

            <input
              aria-label="Search inventory records"
              type="search"
              placeholder="Search products, operations, or references..."
              value={search}
              onChange={(event) =>
                setSearch(event.target.value)
              }
            />
          </div>

          <select
            className="sca-select"
            aria-label="Filter branch"
            value={branchCode}
            onChange={(event) =>
              setBranchCode(event.target.value)
            }
          >
            <option value="ALL">All Locations</option>

            {data.locations.map((location) => (
              <option
                key={location.code}
                value={location.code}
              >
                {location.name}
              </option>
            ))}
          </select>

          {activeTab === "counts" && (
            <select
              className="sca-select"
              aria-label="Filter count status"
              value={statusFilter}
              onChange={(event) =>
                setStatusFilter(event.target.value)
              }
            >
              <option value="ALL">All Statuses</option>
              <option value="PENDING">Pending</option>
              <option value="APPROVED">Approved</option>
              <option value="REJECTED">Rejected</option>
            </select>
          )}

          <button
            type="button"
            className="sca-create"
            onClick={() => {
              setCountSubmitted(false);
              setCountDialogOpen(true);
            }}
          >
            <Plus size={17} />
            New Stock Count
          </button>
        </section>

        <section className="sca-panel">
          <div className="sca-panel-header">
            <div>
              <h2>Inventory Records</h2>
              <p>
                Review counts and trace stock changes
                across locations.
              </p>
            </div>
          </div>

          <div className="sca-tabs">
            {tabs.map((tab) => {
              const Icon = tab.icon;

              return (
                <button
                  key={tab.id}
                  type="button"
                  className={
                    activeTab === tab.id
                      ? "sca-tab active"
                      : "sca-tab"
                  }
                  onClick={() => {
                    setActiveTab(tab.id);
                    setSearch("");
                  }}
                >
                  <Icon size={17} />
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="sca-list-header">
            <div>
              <h3>
                {tabs.find((tab) => tab.id === activeTab)
                  ?.label}
              </h3>

              <p>{visibleRows.length} matching records</p>
            </div>
          </div>

          {loading ? (
            <div className="sca-loading">
              Loading inventory records...
            </div>
          ) : visibleRows.length === 0 ? (
            <EmptyState
              title="No records found"
              description={
                activeTab === "counts"
                  ? "Physical stock counts will appear here when they are submitted."
                  : "There are no matching records for this selection."
              }
            />
          ) : (
            <div className="sca-table-scroll">
              {activeTab === "counts" && (
                <table className="sca-table">
                  <thead>
                    <tr>
                      <th>Product</th>
                      <th>Location</th>
                      <th>Expected</th>
                      <th>Counted</th>
                      <th>Variance</th>
                      <th>Status</th>
                      <th>Requested By</th>
                      <th>Date</th>
                    </tr>
                  </thead>

                  <tbody>
                    {filteredCounts.map((count) => (
                      <tr key={count.id}>
                        <td>
                          <strong>{count.productName}</strong>
                          <small>{count.sku}</small>
                        </td>

                        <td>{count.branchName}</td>

                        <td>
                          {formatNumber(count.expectedQty)}
                        </td>

                        <td>
                          {formatNumber(count.countedQty)}
                        </td>

                        <td>
                          <QuantityChange
                            value={count.variance}
                          />
                        </td>

                        <td>
                          <StatusBadge
                            status={count.status}
                          />
                        </td>

                        <td>
                          {count.requestedBy || "—"}
                        </td>

                        <td>
                          {formatDate(count.createdAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {activeTab === "audit" && (
                <table className="sca-table">
                  <thead>
                    <tr>
                      <th>Operation</th>
                      <th>Entity Type</th>
                      <th>Actor</th>
                      <th>Location</th>
                      <th>Date</th>
                    </tr>
                  </thead>

                  <tbody>
                    {filteredAudits.map((event) => (
                      <tr key={event.id}>
                        <td>
                          <strong>
                            {formatLabel(event.operation)}
                          </strong>
                        </td>

                        <td>
                          {formatLabel(event.entityType)}
                        </td>

                        <td>
                          {event.actorName || "System"}
                        </td>

                        <td>
                          {event.branchName ||
                            event.branchCode ||
                            "—"}
                        </td>

                        <td>
                          {formatDate(event.createdAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {activeTab === "movements" && (
                <table className="sca-table">
                  <thead>
                    <tr>
                      <th>Product</th>
                      <th>Location</th>
                      <th>Movement</th>
                      <th>Quantity</th>
                      <th>Reason</th>
                      <th>Date</th>
                    </tr>
                  </thead>

                  <tbody>
                    {filteredMovements.map((movement) => (
                      <tr key={movement.id}>
                        <td>
                          <strong>
                            {movement.productName}
                          </strong>
                          <small>{movement.sku}</small>
                        </td>

                        <td>
                          {movement.branchName}
                        </td>

                        <td>
                          {formatLabel(
                            movement.movementType
                          )}
                        </td>

                        <td>
                          <QuantityChange
                            value={movement.quantityDelta}
                          />
                        </td>

                        <td>
                          {movement.reason || "—"}
                        </td>

                        <td>
                          {formatDate(movement.createdAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {activeTab === "damaged" && (
                <table className="sca-table">
                  <thead>
                    <tr>
                      <th>Product</th>
                      <th>Location</th>
                      <th>Movement</th>
                      <th>Quantity</th>
                      <th>Actor</th>
                      <th>Date</th>
                    </tr>
                  </thead>

                  <tbody>
                    {filteredDamaged.map((movement) => (
                      <tr key={movement.id}>
                        <td>
                          <strong>
                            {movement.productName}
                          </strong>
                          <small>{movement.sku}</small>
                        </td>

                        <td>
                          {movement.branchName}
                        </td>

                        <td>
                          {formatLabel(
                            movement.movementKind
                          )}
                        </td>

                        <td>
                          <QuantityChange
                            value={movement.quantityDelta}
                          />
                        </td>

                        <td>
                          {movement.actorName || "—"}
                        </td>

                        <td>
                          {formatDate(movement.createdAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}
        </section>

        {countDialogOpen && (
          <NewStockCountDialog
            locations={data.locations}
            locationsLoading={loading}
            locationsError={error}
            initialBranchCode={data.locations.some((location) => location.code === branchCode) ? branchCode : ""}
            getAccessToken={getAccessToken}
            onDismiss={() => setCountDialogOpen(false)}
            onSubmitted={handleCountSubmitted}
          />
        )}
      </main>
    </div>
  );
}
