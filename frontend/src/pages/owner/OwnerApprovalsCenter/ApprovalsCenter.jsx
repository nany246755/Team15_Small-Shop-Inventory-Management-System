import { useEffect, useMemo, useState } from "react";
import {
  ArrowRight, BadgeCheck, CheckCircle2, Clock3, ClipboardCheck,
  FileClock, RotateCcw, Search, ShieldCheck, Tags, Warehouse, X, XCircle
} from "lucide-react";
import { Link } from "react-router";
import { usePricingAccess } from "../../../context/PricingAccessContext.jsx";
import { makeOwnerApi } from "../../../services/ownerApi.js";
import { DashboardPanel } from "../../dashboards/shared/DashboardUi.jsx";
import { PREVIEW_APPROVALS } from "../ownerPreviewData.js";
import { decidePreviewApproval, filterPreviewApprovals, previewApprovalSummary } from "../ownerPreviewRules.js";
import { mapOwnerApprovals, mapOwnerBatch, validateLiveReview } from "../ownerApiView.js";
import {
  OwnerPreviewNotice, OwnerRoleWarning, OwnerStatCard, OwnerStatusBadge, ownerFieldClass
} from "../OwnerPreviewUi.jsx";

const STATUS_TABS = [
  { id: "ALL", label: "All requests" },
  { id: "SUBMITTED", label: "Pending" },
  { id: "APPROVED", label: "Approved" },
  { id: "REJECTED", label: "Rejected" },
  { id: "APPLIED", label: "Applied" }
];

const RELATED_APPROVALS = [
  {
    title: "Stock & purchasing",
    icon: Warehouse,
    description: "Review submitted purchase orders and stock transfers.",
    links: [
      { to: "/inventory/purchase-orders?status=SUBMITTED", label: "Open purchase order approvals" },
      { to: "/inventory/transfers", label: "Open stock transfers" }
    ]
  },
  {
    title: "Returns & sales",
    icon: RotateCcw,
    description: "Approve or reject customer returns sent by cashiers. Approving updates stock at once.",
    links: [{ to: "/owner/returns", label: "Open return approvals" }]
  }
];

const primaryButton = "inline-flex items-center justify-center gap-2 rounded-xl bg-brand-navy px-4 py-3 text-sm font-bold text-white hover:bg-brand-navy-light disabled:cursor-not-allowed disabled:opacity-40";
const secondaryButton = "inline-flex items-center justify-center gap-2 rounded-xl border border-brand-border bg-white px-4 py-3 text-sm font-bold text-brand-navy hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40";

function ReviewDialog({ request, decision, reason, setReason, error, onCancel, onConfirm, live, busy }) {
  const action = decision === "APPROVED" ? "approval" : decision === "REJECTED" ? "rejection" : "price application";
  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-brand-navy/60 p-4" role="presentation" onMouseDown={(event) => { if (!busy && event.target === event.currentTarget) onCancel(); }}>
      <div role="dialog" aria-modal="true" aria-labelledby="preview-review-title" className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-[11px] font-extrabold uppercase tracking-[0.17em] text-brand-blue">{live ? "Live Owner decision" : "Preview decision"}</p>
            <h2 id="preview-review-title" className="mt-2 text-xl font-black text-brand-navy">{live ? `Confirm ${action}` : `Simulate ${action}`}</h2>
            <p className="mt-1 text-sm text-brand-muted">{request.id} · {request.title}</p>
          </div>
          <button type="button" disabled={busy} onClick={onCancel} aria-label="Close review dialog" className="rounded-lg p-2 text-brand-muted hover:bg-slate-100"><X size={19} /></button>
        </div>
        <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-900">
          {live ? decision === "APPLIED"
            ? "This applies approved prices in Neon and records price history. It cannot be undone from this page. The backend will recheck price versions, costs and margins."
            : "This records a real Owner decision in Neon with an audit trail. Approving does not apply new prices; that requires a separate Apply action."
            : <>This changes the sample queue on this page only. It does <strong>not</strong> approve prices, update Neon or create an audit record.</>}
        </div>
        {(decision === "REJECTED" || !live) && <>
        <label htmlFor="approval-review-reason" className="mt-5 block text-xs font-bold text-brand-navy">
          {decision === "REJECTED" ? "Rejection reason (required)" : "Owner note (optional)"}
        </label>
        <textarea id="approval-review-reason" rows={3} maxLength={500} value={reason} onChange={(event) => setReason(event.target.value)} placeholder={decision === "REJECTED" ? "Explain why this pricing proposal should be revised..." : "Add an optional review note..."} className={`${ownerFieldClass} mt-2`} />
        </>}
        {error && <p role="alert" className="mt-2 text-xs font-semibold text-rose-700">{error}</p>}
        <div className="mt-6 flex flex-wrap justify-end gap-2">
          <button type="button" disabled={busy} onClick={onCancel} className={secondaryButton}>Cancel</button>
          <button type="button" disabled={busy} onClick={onConfirm} className={primaryButton}>{busy ? "Saving…" : live ? `Confirm ${action}` : `Confirm sample ${action}`}</button>
        </div>
      </div>
    </div>
  );
}

function PriceReviewTable({ items, live = false }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[540px] text-left text-xs">
        <thead className="bg-slate-50 uppercase tracking-wide text-brand-muted">
          <tr><th className="px-4 py-3">Product</th><th className="px-4 py-3 text-right">Current</th><th className="px-4 py-3 text-right">Proposed</th><th className="px-4 py-3 text-right">Gross margin</th></tr>
        </thead>
        <tbody className="divide-y divide-brand-border">
          {items.map((item) => {
            const margin = Number(item.proposed) > 0 && item.cost !== null && item.cost !== undefined
              ? (1 - Number(item.cost) / Number(item.proposed)) * 100 : NaN;
            const meetsMinimum = Number.isFinite(margin) && margin + 0.000001 >= item.minMargin;
            return (
              <tr key={item.sku}>
                <td className="px-4 py-3"><p className="font-bold text-brand-navy">{item.name}</p><p className="mt-1 font-mono text-[10px] text-brand-muted">{item.sku}</p></td>
                <td className="px-4 py-3 text-right tabular-nums text-brand-muted">EGP {item.current}</td>
                <td className="px-4 py-3 text-right font-extrabold tabular-nums text-brand-navy">EGP {item.proposed}</td>
                <td className="px-4 py-3 text-right"><span className={`font-bold tabular-nums ${live ? "text-brand-navy" : meetsMinimum ? "text-teal-700" : "text-rose-700"}`}>{Number.isFinite(margin) ? `${margin.toFixed(1)}%` : "Unavailable"}</span><p className="mt-1 text-[10px] text-brand-muted">{live ? `Target snapshot: ${item.targetMargin ?? "—"}%` : `Sample minimum: ${item.minMargin}%`}</p></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default function ApprovalsCenter() {
  const { authenticated, role, getAccessToken } = usePricingAccess();
  const live = authenticated && role === "OWNER";
  const api = useMemo(() => makeOwnerApi(getAccessToken), [getAccessToken]);
  const [requests, setRequests] = useState(() => PREVIEW_APPROVALS.map((item) => ({ ...item })));
  const [filter, setFilter] = useState("SUBMITTED");
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState(PREVIEW_APPROVALS[0].id);
  const [decision, setDecision] = useState(null);
  const [reason, setReason] = useState("");
  const [reviewError, setReviewError] = useState("");
  const [notice, setNotice] = useState("");
  const [offset, setOffset] = useState(0);
  const [reload, setReload] = useState(0);
  const [queue, setQueue] = useState({ loading: true, error: "", requests: [], count: 0, summary: null });
  const [details, setDetails] = useState({ loading: true, error: "", data: null });
  const [saving, setSaving] = useState(false);
  const requestKey = JSON.stringify([filter, search, offset, reload]);
  const visibleQueue = queue.key === requestKey ? queue : { loading: true, error: "", requests: [], count: 0, summary: null };
  const summary = live ? (visibleQueue.summary ?? { pending: "—", pendingProducts: "—", approved: "—", rejected: "—" }) : previewApprovalSummary(requests);
  const filtered = useMemo(() => live ? (visibleQueue.loading || visibleQueue.error ? [] : visibleQueue.requests) : filterPreviewApprovals(requests, { status: filter, search }), [live, visibleQueue.loading, visibleQueue.error, visibleQueue.requests, requests, filter, search]);
  const selected = filtered.find((item) => item.id === selectedId) ?? filtered[0] ?? null;
  const selectedDetails = details.id === selected?.id ? details : { loading: true, error: "", data: null };

  useEffect(() => {
    if (!live) return;
    const controller = new AbortController();
    setQueue({ key: requestKey, loading: true, error: "", requests: [], count: 0, summary: null });
    api.approvals({ status: filter, search, limit: 50, offset }, controller.signal)
      .then((result) => { if (!controller.signal.aborted) setQueue({ ...mapOwnerApprovals(result), key: requestKey, loading: false, error: "" }); })
      .catch((error) => { if (!controller.signal.aborted) setQueue({ key: requestKey, loading: false, error: error.message, requests: [], count: 0, summary: null }); });
    return () => controller.abort();
  }, [api, live, filter, search, offset, reload]);

  useEffect(() => {
    if (!live || !selected) { setDetails({ loading: false, error: "", data: null, id: null }); return; }
    const controller = new AbortController();
    setDetails({ id: selected.id, loading: true, error: "", data: null });
    api.batch(selected.id, controller.signal)
      .then((result) => { if (!controller.signal.aborted) setDetails({ id: selected.id, loading: false, error: "", data: mapOwnerBatch(result) }); })
      .catch((error) => { if (!controller.signal.aborted) setDetails({ id: selected.id, loading: false, error: error.message, data: null }); });
    return () => controller.abort();
  }, [api, live, selected?.id, reload]);

  if (authenticated && role !== "OWNER") return <OwnerRoleWarning />;

  async function confirmDecision() {
    if (live) {
      const invalid = validateLiveReview({ decision, reason, status: selected?.status });
      if (invalid) { setReviewError(invalid); return; }
      setSaving(true);
      try {
        if (decision === "APPROVED") await api.approve(selected.id);
        else if (decision === "REJECTED") await api.reject(selected.id, reason.trim());
        else await api.apply(selected.id);
        setNotice(`Owner ${decision === "APPLIED" ? "price application" : decision.toLowerCase()} saved for ${selected.id}. The protected backend recorded the change.`);
        setDecision(null); setReason(""); setReviewError(""); setReload((value) => value + 1);
      } catch (error) { setReviewError(error.message); }
      finally { setSaving(false); }
      return;
    }
    const result = decidePreviewApproval(requests, { id: selected?.id, decision, reason });
    if (result.error) { setReviewError(result.error); return; }
    setRequests(result.records);
    setNotice(`${selected.id} marked ${decision.toLowerCase()} in this preview only. No data was saved.`);
    setDecision(null);
    setReason("");
    setReviewError("");
  }

  return (
    <main className="space-y-6 text-brand-ink">
      <h1 className="sr-only">Approvals Center</h1>
      {!live && <OwnerPreviewNotice>All request IDs, prices, costs and decisions are sample data. Actual review and application require an authenticated Owner and the pricing backend's validation and audit workflow.</OwnerPreviewNotice>}

      <section aria-label="Approval summary" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <OwnerStatCard icon={Clock3} color="amber" label="Pending review" value={summary.pending} note={`${live ? "Neon" : "Sample"} requests needing an Owner decision`} />
        <OwnerStatCard icon={Tags} color="blue" label="Products in review" value={summary.pendingProducts} note={`${live ? "Neon" : "Sample"} product lines in pending requests`} />
        <OwnerStatCard icon={CheckCircle2} color="teal" label="Approved" value={summary.approved} note={`${live ? "Neon" : "Sample"} requests already reviewed`} />
        <OwnerStatCard icon={XCircle} color="purple" label="Rejected" value={summary.rejected} note={`${live ? "Neon" : "Sample"} requests returned for revision`} />
      </section>

      {notice && <div role="status" className="flex items-center justify-between gap-3 rounded-xl border border-teal-200 bg-teal-50 p-4 text-sm font-semibold text-teal-900"><span>{notice}</span><button type="button" onClick={() => setNotice("")} aria-label="Dismiss notification"><X size={17} /></button></div>}

      <section className="rounded-2xl border border-brand-border bg-white p-4 shadow-sm sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><p className="font-extrabold text-brand-navy">Approval workspace</p><p className="mt-1 text-xs text-brand-muted">Filter the {live ? "Neon" : "sample"} queue; selecting a request opens its review details.</p></div>
          <button type="button" onClick={() => { if (live) { setReload((value) => value + 1); setNotice(""); } else { setRequests(PREVIEW_APPROVALS.map((item) => ({ ...item }))); setFilter("SUBMITTED"); setSearch(""); setSelectedId(PREVIEW_APPROVALS[0].id); setNotice("Sample requests restored. No backend data was changed."); } }} className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-bold text-brand-blue hover:bg-blue-50"><RotateCcw size={15} /> {live ? "Refresh" : "Reset preview"}</button>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2" role="group" aria-label="Filter by review status">
          {STATUS_TABS.map((tab) => <button key={tab.id} type="button" aria-pressed={filter === tab.id} onClick={() => { setFilter(tab.id); setOffset(0); setNotice(""); }} className={`rounded-xl px-3.5 py-2 text-xs font-bold transition ${filter === tab.id ? "bg-brand-navy text-white" : "bg-slate-100 text-brand-muted hover:bg-slate-200"}`}>{tab.label}</button>)}
        </div>
        <label className="relative mt-4 block max-w-xl"><span className="sr-only">Search approval requests</span><Search size={17} className="pointer-events-none absolute left-3.5 top-3 text-slate-400" /><input className={`${ownerFieldClass} pl-10`} type="search" maxLength={120} value={search} onChange={(event) => { setSearch(event.target.value); setOffset(0); }} placeholder="Search request ID, reason or requester..." /></label>
      </section>

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(300px,0.85fr)_minmax(0,1.4fr)]">
        <DashboardPanel title="Review queue" subtitle={live ? `${visibleQueue.count} Neon requests match your filters` : `${filtered.length} sample requests match your filters`} icon={FileClock}>
          <div className="divide-y divide-brand-border">
            {live && visibleQueue.loading && <p role="status" className="p-6 text-sm text-brand-muted">Loading approval requests from Neon…</p>}
            {live && visibleQueue.error && <p role="alert" className="p-6 text-sm font-bold text-rose-700">{visibleQueue.error}</p>}
            {filtered.map((item) => (
              <button key={item.id} type="button" onClick={() => setSelectedId(item.id)} aria-pressed={selected?.id === item.id} className={`block w-full px-5 py-4 text-left transition ${selected?.id === item.id ? "border-l-4 border-l-brand-orange bg-amber-50/60" : "border-l-4 border-l-transparent hover:bg-slate-50"}`}>
                <div className="flex flex-wrap items-center justify-between gap-2"><span className="font-mono text-xs font-extrabold text-brand-blue">{item.id}</span><OwnerStatusBadge status={item.status} /></div>
                <p className="mt-2 text-sm font-extrabold text-brand-navy">{item.title}</p>
                <p className="mt-1 text-xs leading-5 text-brand-muted">{live ? item.type : item.category} · {live ? item.itemCount : item.items.length} product{(live ? item.itemCount : item.items.length) === 1 ? "" : "s"}</p>
                <p className="mt-2 text-[11px] text-brand-muted">{live ? new Date(item.submittedAt).toLocaleString("en-EG", { timeZone: "Africa/Cairo" }) : item.submittedAt}</p>
              </button>
            ))}
            {!filtered.length && !(live && (visibleQueue.loading || visibleQueue.error)) && <p className="px-6 py-12 text-center text-sm text-brand-muted">No requests match these filters.</p>}
          </div>
          {live && <div className="flex items-center justify-between border-t border-brand-border p-4 text-xs text-brand-muted"><span>{visibleQueue.count ? `${offset + 1}–${Math.min(offset + 50, visibleQueue.count)} of ${visibleQueue.count}` : "No records"}</span><div className="flex gap-2"><button type="button" disabled={offset === 0 || visibleQueue.loading} onClick={() => setOffset((v) => Math.max(v - 50, 0))} className={secondaryButton}>Previous</button><button type="button" disabled={offset + 50 >= visibleQueue.count || visibleQueue.loading || offset >= 10000} onClick={() => setOffset((v) => Math.min(v + 50, 10000))} className={secondaryButton}>Next</button></div></div>}
        </DashboardPanel>

        <DashboardPanel title="Request details" subtitle="Review proposed prices; the backend enforces the authoritative margin rules" icon={ClipboardCheck}>
          {selected ? <>
            <div className="space-y-5 p-5 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div><p className="font-mono text-xs font-bold text-brand-blue">{selected.id}</p><h2 className="mt-2 text-xl font-black text-brand-navy">{selected.title}</h2><p className="mt-1 text-xs text-brand-muted">{selected.type}{selected.category ? ` · ${selected.category}` : ""}</p></div>
                <OwnerStatusBadge status={selected.status} />
              </div>
              <div className="grid grid-cols-2 gap-3 rounded-xl bg-brand-canvas p-4 text-sm">
                <div><p className="text-xs text-brand-muted">Requested by</p><p className="mt-1 font-bold text-brand-navy">{selected.requester}</p></div>
                <div><p className="text-xs text-brand-muted">Submitted</p><p className="mt-1 font-bold text-brand-navy">{live ? new Date(selected.submittedAt).toLocaleString("en-EG", { timeZone: "Africa/Cairo" }) : selected.submittedAt}</p></div>
              </div>
              <div><p className="text-sm font-extrabold text-brand-navy">Reason for the request</p><p className="mt-2 text-sm leading-6 text-slate-600">{selected.rationale}</p></div>
              <div className="rounded-xl border border-blue-100 bg-blue-50 p-4 text-xs leading-5 text-blue-900"><ShieldCheck size={17} className="mb-2" />{live ? "Repricing decisions and applications run through the authenticated pricing service. Product versions and category margin limits are checked on application." : selected.note}</div>
            </div>
            {live && selectedDetails.loading && <p role="status" className="p-5 text-sm text-brand-muted">Loading pricing line details…</p>}
            {live && selectedDetails.error && <p role="alert" className="p-5 text-sm font-bold text-rose-700">{selectedDetails.error}</p>}
            {(!live || selectedDetails.data) && <div className="border-y border-brand-border"><PriceReviewTable live={live} items={live ? selectedDetails.data.items : selected.items} /></div>}
            <div className="space-y-3 p-5 sm:p-6">
              <p className="text-xs leading-5 text-brand-muted">{live ? "Live gross margin is an illustration computed from submitted cost snapshots; target margin is not the minimum. The backend validates current costs, permissions, margins and stale prices when applying." : "Margin indicators above are for visual demonstration only. The backend must perform authoritative cost, margin, receipt, permission and stale-price checks at approval/application time."}</p>
              {selected.reviewedInPreview && !live && <p className="rounded-lg bg-teal-50 p-3 text-xs font-semibold text-teal-800">Review state changed locally. Reloading the page restores the original preview.</p>}
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={selected.status !== "SUBMITTED" || (live && !selectedDetails.data)} onClick={() => { setDecision("APPROVED"); setReason(""); setReviewError(""); }} className={primaryButton}><BadgeCheck size={17} /> {live ? "Approve" : "Simulate approval"}</button>
                <button type="button" disabled={selected.status !== "SUBMITTED" || (live && !selectedDetails.data)} onClick={() => { setDecision("REJECTED"); setReason(""); setReviewError(""); }} className={secondaryButton}><XCircle size={17} /> {live ? "Reject" : "Simulate rejection"}</button>
                {live && selected.status === "APPROVED" && <button type="button" disabled={!selectedDetails.data} onClick={() => { setDecision("APPLIED"); setReviewError(""); }} className={primaryButton}><CheckCircle2 size={17} /> Apply approved prices</button>}
              </div>
            </div>
          </> : <p className="p-10 text-center text-sm text-brand-muted">Choose a request from the queue to view details.</p>}
        </DashboardPanel>
      </div>

      <section className="grid gap-4 lg:grid-cols-3" aria-label="Approval workflows">
        {[
          { title: "Pricing approvals", icon: Tags, description: "Review price proposals in the queue above." },
          ...RELATED_APPROVALS
        ].map(({ title, icon: Icon, description, links }) => <div key={title} className="rounded-2xl border border-brand-border bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2"><span className="rounded-lg bg-blue-50 p-2 text-brand-blue"><Icon size={18} aria-hidden="true" /></span><h2 className="font-bold text-brand-navy">{title}</h2></div>
          <p className="mt-2 text-xs leading-5 text-brand-muted">{description}</p>
          {links && <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2">
            {links.map(({ to, label }) => <Link key={to} to={to} className="text-xs font-semibold text-brand-blue hover:underline">{label} <ArrowRight size={12} className="inline" aria-hidden="true" /></Link>)}
          </div>}
        </div>)}
      </section>

      {decision && selected && <ReviewDialog request={selected} decision={decision} reason={reason} setReason={setReason} error={reviewError} live={live} busy={saving} onCancel={() => { setDecision(null); setReviewError(""); }} onConfirm={confirmDecision} />}
    </main>
  );
}
