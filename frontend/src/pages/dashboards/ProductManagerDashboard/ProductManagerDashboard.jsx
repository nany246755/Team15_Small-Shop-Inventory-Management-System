import {
  Boxes,
  ClipboardList,
  FileClock,
  ListChecks,
  PackageCheck,
  PackageSearch,
  ShieldAlert,
  Tags,
  TriangleAlert,
  Truck,
  Warehouse
} from "lucide-react";

import DashboardHeader from "../../../components/dashboards/DashboardHeader.jsx";

import { useProductDashboard } from "../../../hooks/useProductDashboard.js";

import {
  DashboardBadge,
  DashboardKpi,
  DashboardLink,
  DashboardPanel,
  DashboardProductStatusNotice,
  PendingModule
} from "../shared/DashboardUi.jsx";

export default function ProductManagerDashboard() {
  const products = useProductDashboard();
  const catalogue = products.catalogue;

  return (
    <main className="space-y-6 text-brand-ink">

      {/* Dashboard connection status */}
      <DashboardProductStatusNotice
        status={products.status}
        error={products.error}
      />

      {/* Dashboard header */}
      <DashboardHeader
        label="Product Manager dashboard"
        title="Keep every shelf ready."
        description="Review live company-wide catalogue health and your own pricing tasks. Inventory and purchasing are separate protected services."
        role="Product Manager"
        updatedAt={products.updatedAt}
        lastRefreshAt={products.lastRefreshAt}
        refreshing={products.status === "loading"}
        onRefresh={products.refresh}
      />

      {/* Product operations */}
      <div className="rounded-2xl border border-brand-border bg-white p-4 shadow-sm sm:p-5">
        <p className="text-sm font-bold text-brand-navy">
          Your product operations
        </p>

        <p className="mt-1 text-xs text-brand-muted">
          Catalogue figures are company-wide. The Inventory Lambda
          will supply location-scoped stock figures when its
          authenticated read API is integrated.
        </p>
      </div>

      {/* Product management KPIs */}
      <section
        className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
        aria-label="Product management key performance indicators"
      >

        <DashboardKpi
          title="Active products"
          value={catalogue?.activeProducts ?? "—"}
          caption={`${
            products.status === "live"
              ? "Neon · "
              : products.status === "preview"
                ? "Sample · "
                : "Unavailable · "
          }${catalogue?.categories ?? "—"} active categories · company-wide`}
          icon={Boxes}
          accent="blue"
        />

        <DashboardKpi
          title="Awaiting first price"
          value={catalogue?.unpricedProducts ?? "—"}
          caption={`${
            products.status === "live"
              ? "Neon · "
              : products.status === "preview"
                ? "Sample · "
                : "Unavailable · "
          }Requires receipt, cost and approval before sale`}
          icon={Tags}
          accent="amber"
        />

        <DashboardKpi
          title="Stock alerts"
          value="—"
          caption="Awaiting protected Inventory API · no sample counts"
          icon={TriangleAlert}
          accent="coral"
        />

        <DashboardKpi
          title="Incoming orders"
          value="—"
          caption="Awaiting protected Purchasing API · no sample counts"
          icon={Truck}
          accent="teal"
        />

      </section>

      {/* Quick navigation */}
      <section
        aria-label="Quick navigation"
        className="rounded-2xl border border-brand-border bg-white p-5 shadow-sm sm:p-6"
      >

        <div className="flex flex-wrap items-center justify-between gap-3">

          <div>
            <p className="text-lg font-extrabold text-brand-navy">
              Quick actions
            </p>

            <p className="mt-1 text-xs text-brand-muted">
              Continue work in the modules your team has built.
            </p>
          </div>

          <DashboardBadge tone="blue">
            3 product pages available
          </DashboardBadge>

        </div>

        <div className="mt-4 flex flex-wrap gap-2.5">

          <DashboardLink to="/products/catalogue">
            Manage catalogue
          </DashboardLink>

          <DashboardLink to="/products/details">
            Individual pricing
          </DashboardLink>

          <DashboardLink to="/products/repricing">
            Create repricing proposal
          </DashboardLink>

          <PendingModule>
            Inventory & Reorder
          </PendingModule>

          <PendingModule>
            Purchase Orders
          </PendingModule>

          <PendingModule>
            Stock Transfers
          </PendingModule>

        </div>

      </section>

      {/* Stock watchlist and priorities */}
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.7fr)_minmax(300px,1fr)]">

        {/* Stock watchlist */}
        <DashboardPanel
          title="Stock watchlist"
          subtitle="Available when Inventory API reads are authenticated and integrated"
          icon={Warehouse}
        >

          <div className="flex flex-col items-center gap-3 p-10 text-center">

            <ShieldAlert
              size={30}
              className="text-brand-muted"
              aria-hidden="true"
            />

            <p className="text-sm font-bold text-brand-navy">
              Live inventory not connected yet
            </p>

            <p className="max-w-md text-sm text-brand-muted">
              Stock balances and reorder alerts must come from the
              Inventory Lambda. This dashboard does not substitute
              sample shop quantities for Neon records.
            </p>

            <PendingModule>
              Inventory & Reorder integration
            </PendingModule>

          </div>

        </DashboardPanel>

        {/* Today's priorities */}
        <DashboardPanel
          title="Today's priorities"
          subtitle="A practical starting point for Product Managers"
          icon={ListChecks}
        >

          <div className="space-y-3 p-5">

            {/* Pricing priority */}
            <div className="rounded-xl border border-amber-100 bg-amber-50 p-4">

              <div className="flex items-start justify-between gap-3">

                <Tags
                  size={20}
                  className="shrink-0 text-amber-700"
                />

                <DashboardBadge tone="yellow">
                  Pricing
                </DashboardBadge>

              </div>

              <p className="mt-3 text-sm font-extrabold text-brand-navy">
                {catalogue?.unpricedProducts ?? "—"} products need a first price
              </p>

              <p className="mt-1 text-xs leading-5 text-slate-600">
                Wait for confirmed receipt and positive cost before
                submitting pricing proposals.
              </p>

              <div className="mt-3">
                <DashboardLink to="/products/details" subtle>
                  Open pricing
                </DashboardLink>
              </div>

            </div>

            {/* Inventory priority */}
            <div className="rounded-xl border border-rose-100 bg-rose-50 p-4">

              <div className="flex items-start justify-between gap-3">

                <ShieldAlert
                  size={20}
                  className="shrink-0 text-rose-700"
                />

                <DashboardBadge tone="red">
                  Inventory
                </DashboardBadge>

              </div>

              <p className="mt-3 text-sm font-extrabold text-brand-navy">
                Stock alerts unavailable
              </p>

              <p className="mt-1 text-xs leading-5 text-slate-600">
                Await authenticated stock alerts from the Inventory
                Lambda before reporting shortages.
              </p>

              <div className="mt-3">
                <PendingModule>
                  Replenishment planning
                </PendingModule>
              </div>

            </div>

            {/* Receiving priority */}
            <div className="rounded-xl border border-teal-100 bg-teal-50 p-4">

              <div className="flex items-start justify-between gap-3">

                <PackageCheck
                  size={20}
                  className="shrink-0 text-teal-700"
                />

                <DashboardBadge tone="green">
                  Receiving
                </DashboardBadge>

              </div>

              <p className="mt-3 text-sm font-extrabold text-brand-navy">
                Receiving status unavailable
              </p>

              <p className="mt-1 text-xs leading-5 text-slate-600">
                Receipt and moving-average cost updates belong to
                the protected Inventory Lambda.
              </p>

            </div>

          </div>

        </DashboardPanel>

      </div>

      {/* Pricing and purchasing */}
      <div className="grid gap-5 xl:grid-cols-2">

        {/* Pricing work queue */}
        <DashboardPanel
          title="Pricing work queue"
          subtitle={
            products.status === "live"
              ? "Live Neon · repricing drafts and unpriced products"
              : products.status === "preview"
                ? "Sample drafts and products needing price review"
                : "Waiting for live repricing tasks"
          }
          icon={FileClock}
          action={
            <DashboardLink to="/products/repricing" subtle>
              Bulk repricing
            </DashboardLink>
          }
        >

          <ul className="divide-y divide-brand-border">

            {products.priceTasks.map((task) => (

              <li
                key={task.id}
                className="flex flex-wrap items-center justify-between gap-3 px-5 py-4"
              >

                <div className="min-w-0 flex-1">

                  <p className="text-sm font-bold text-brand-navy">
                    {task.product}
                  </p>

                  <p className="mt-1 text-xs text-brand-muted">
                    {task.sku} · {task.task}
                  </p>

                </div>

                <DashboardBadge tone="yellow">
                  {task.state}
                </DashboardBadge>

              </li>

            ))}

          </ul>

          {products.priceTasks.length === 0 && (

            <p className="p-6 text-sm text-brand-muted">

              {products.status === "live"
                ? "No pricing tasks requiring attention."
                : "Pricing tasks will appear when the Products Lambda is connected."}

            </p>

          )}

          <div className="border-t border-brand-border p-4">

            <DashboardLink to="/products/details" subtle>
              Go to Product Details & Pricing
            </DashboardLink>

          </div>

        </DashboardPanel>

        {/* Purchase and receiving pipeline */}
        <DashboardPanel
          title="Purchase & receiving pipeline"
          subtitle="Live purchase orders require Inventory API integration"
          icon={ClipboardList}
        >

          <div className="flex flex-col items-center gap-3 p-10 text-center">

            <Truck
              size={30}
              className="text-brand-muted"
              aria-hidden="true"
            />

            <p className="text-sm font-bold text-brand-navy">
              No connected purchase-order feed
            </p>

            <p className="max-w-sm text-sm text-brand-muted">
              Supplier names, order dates, and progress cannot be
              shown until the Inventory team exposes a protected
              read endpoint.
            </p>

            <PendingModule>
              Purchase Orders & Receiving
            </PendingModule>

          </div>

        </DashboardPanel>

      </div>

      {/* Authorization reminder */}
      <p className="flex items-start gap-2 rounded-xl bg-slate-100 px-4 py-3 text-xs leading-5 text-slate-600">

        <PackageSearch
          size={16}
          className="mt-0.5 shrink-0"
        />

        Price proposals are reviewed by the Owner. Product Managers
        may prepare and submit them, but cannot approve their own
        changes or bypass stock cost requirements.

      </p>

    </main>
  );
}