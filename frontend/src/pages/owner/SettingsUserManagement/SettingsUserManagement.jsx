import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft, ArrowRight, Building2, CheckCircle2, CircleHelp, ClipboardCheck,
  KeyRound, LockKeyhole, MailPlus, RotateCcw, Search, Settings,
  ShieldCheck, Store, UserRoundCheck, UserRoundCog, UsersRound, X
} from "lucide-react";
import { Link } from "react-router";
import { usePricingAccess } from "../../../context/PricingAccessContext.jsx";
import { makeOwnerApi } from "../../../services/ownerApi.js";
import { DashboardHeading, DashboardPanel } from "../../dashboards/shared/DashboardUi.jsx";
import { PREVIEW_BRANCHES, PREVIEW_BUSINESS_SETTINGS, PREVIEW_STAFF } from "../ownerPreviewData.js";
import {
  STAFF_ROLES, filterPreviewStaff, previewStaffSummary,
  savePreviewStaff, togglePreviewStaffStatus
} from "../ownerPreviewRules.js";
import { buildStaffAccessPatch, mapOwnerSettings, mapOwnerShops, mapOwnerUsers } from "../ownerApiView.js";
import {
  OwnerPreviewNotice, OwnerRoleWarning, OwnerStatCard, OwnerStatusBadge, ownerFieldClass
} from "../OwnerPreviewUi.jsx";

const primaryButton = "inline-flex items-center justify-center gap-2 rounded-xl bg-brand-navy px-4 py-3 text-sm font-bold text-white hover:bg-brand-navy-light disabled:cursor-not-allowed disabled:opacity-40";
const secondaryButton = "inline-flex items-center justify-center gap-2 rounded-xl border border-brand-border bg-white px-4 py-3 text-sm font-bold text-brand-navy hover:bg-slate-50";
const formDefaults = { name: "", email: "", role: "CASHIER", branchId: "" };

const initialsOf = (value) => value.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase();

function StaffModal({ editing, fields, setFields, error, onSave, onClose, live, shops, saving }) {
  const update = (name, value) => setFields((current) => ({ ...current, [name]: value, ...(name === "role" && value !== "CASHIER" ? { branchId: "" } : {}) }));
  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-brand-navy/60 p-4" role="presentation" onMouseDown={(event) => { if (!saving && event.target === event.currentTarget) onClose(); }}>
      <form onSubmit={(event) => { event.preventDefault(); onSave(); }} role="dialog" aria-modal="true" aria-labelledby="staff-preview-title" className="w-full max-w-xl rounded-2xl bg-white p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div><p className="text-[11px] font-black uppercase tracking-[0.15em] text-brand-blue">Owner access · {live ? "live Neon" : "sample staff"}</p><h2 id="staff-preview-title" className="mt-2 text-xl font-black text-brand-navy">{editing ? "Edit team member" : "Preview staff invitation"}</h2></div>
          <button type="button" disabled={saving} onClick={onClose} aria-label="Close staff form" className="rounded-lg p-2 text-brand-muted hover:bg-slate-100"><X size={19} /></button>
        </div>
        <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-950">{live ? "Saving changes the employee's real role and shop assignment in Neon and records an audit event. Name and email are managed by the identity system, not this API." : "This form updates sample records in your browser only. It never creates a Cognito account, sends an email, or writes to Neon."}</p>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <label className="block text-xs font-bold text-brand-navy">Full name
            <input required readOnly={live} value={fields.name} onChange={(event) => update("name", event.target.value)} className={`${ownerFieldClass} mt-2 ${live ? "bg-slate-50" : ""}`} placeholder="Employee full name" autoComplete="off" />
          </label>
          {!live && <label className="block text-xs font-bold text-brand-navy">Work email
            <input required type="email" value={fields.email} onChange={(event) => update("email", event.target.value)} className={`${ownerFieldClass} mt-2`} placeholder="name@example.com" autoComplete="off" />
          </label>}
          <label className="block text-xs font-bold text-brand-navy">Role
            <select value={fields.role} onChange={(event) => update("role", event.target.value)} className={`${ownerFieldClass} mt-2`}>
              <option value="CASHIER">Cashier</option><option value="PRODUCT_MANAGER">Product Manager</option>
            </select>
          </label>
          <label className="block text-xs font-bold text-brand-navy">Assigned shop
            <select value={fields.branchId} required={fields.role === "CASHIER"} disabled={fields.role !== "CASHIER"} onChange={(event) => update("branchId", event.target.value)} className={`${ownerFieldClass} mt-2 disabled:bg-slate-100 disabled:text-slate-400`}>
              <option value="">{fields.role === "CASHIER" ? "Choose exactly one shop" : "Company-wide access"}</option>
              {shops.map((branch) => <option key={branch.id} value={branch.id}>{branch.name}</option>)}
            </select>
          </label>
        </div>
        <div className="mt-4 flex items-start gap-2 rounded-xl bg-blue-50 p-3 text-xs leading-5 text-blue-900"><CircleHelp size={17} className="shrink-0" />Cashiers are restricted to one Owner-assigned branch. Product Managers work across the catalogue. Owner accounts are managed through a separate protected administrative process.</div>
        {error && <p role="alert" className="mt-3 text-sm font-semibold text-rose-700">{error}</p>}
        <div className="mt-6 flex flex-wrap justify-end gap-2"><button type="button" disabled={saving} onClick={onClose} className={secondaryButton}>Cancel</button><button type="submit" disabled={saving} className={primaryButton}>{saving ? "Saving…" : live ? "Save access changes" : editing ? "Save sample changes" : "Add preview member"}</button></div>
      </form>
    </div>
  );
}

function RolesPanel() {
  return (
    <DashboardPanel title="Role boundaries" subtitle="The authorizations agreed for the three workspaces" icon={ShieldCheck}>
      <div className="divide-y divide-brand-border">
        {[
          ["Owner", "Company-wide reporting, pricing approvals, user roles and shop assignments", "bg-amber-100 text-amber-800"],
          ["Product Manager", "Products, pricing proposals, warehouse/purchasing workflows as permitted", "bg-blue-100 text-blue-800"],
          ["Cashier", "Checkout, assigned-shop stock, sales history and returns", "bg-teal-100 text-teal-800"]
        ].map(([name, description, color]) => <div key={name} className="flex items-start gap-3 px-5 py-4"><span className={`mt-0.5 shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold ${color}`}>{name}</span><p className="text-xs leading-5 text-brand-muted">{description}</p></div>)}
      </div>
      <div className="border-t border-brand-border bg-slate-50 px-5 py-4 text-xs leading-5 text-brand-muted"><LockKeyhole size={15} className="mr-1 inline" /> The backend verifies Cognito identity and the active Neon role on every protected request. UI visibility alone is not authorization.</div>
    </DashboardPanel>
  );
}

function BusinessSettings({ name, setName, savedName, onSave, live, shops, policies, saving }) {
  return (
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.4fr)_minmax(280px,1fr)]">
      <DashboardPanel title="Business profile" subtitle={live ? "Organization settings from Neon" : "Preview the organization information shown across the workspace"} icon={Building2}>
        <form className="space-y-5 p-5 sm:p-6" onSubmit={(event) => { event.preventDefault(); onSave(); }}>
          <label className="block text-xs font-bold text-brand-navy">Business display name
            <input required minLength={2} value={name} onChange={(event) => setName(event.target.value)} maxLength={80} className={`${ownerFieldClass} mt-2`} />
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-xs font-bold text-brand-navy">Currency<input readOnly value={policies.currency} className={`${ownerFieldClass} mt-2 bg-slate-50`} /></label>
            <label className="block text-xs font-bold text-brand-navy">Reporting timezone<input readOnly value={policies.timezone} className={`${ownerFieldClass} mt-2 bg-slate-50`} /></label>
          </div>
          <button type="submit" disabled={saving} className={primaryButton}><CheckCircle2 size={17} /> {saving ? "Saving…" : live ? "Save business name" : "Save display preview"}</button>
          <p className="text-xs text-brand-muted">Current {live ? "Neon" : "preview"} name: <strong>{savedName}</strong>. {live ? "Saving writes an audited business-name setting." : "This is not connected to Neon or deployed settings."}</p>
        </form>
      </DashboardPanel>
      <DashboardPanel title="Shop structure" subtitle="One central warehouse · multiple branches" icon={Store}>
        <div className="p-5 sm:p-6">
          <div className="rounded-xl bg-brand-canvas p-4"><p className="text-xs text-brand-muted">Central Warehouse</p><p className="mt-1 font-bold text-brand-navy">Main supply location</p></div>
          <p className="mt-5 text-xs font-extrabold uppercase tracking-wide text-brand-muted">{live ? "Active shops" : "Sample shop branches"}</p>
          <ul className="mt-3 space-y-2">{shops.map((branch) => <li key={branch.id} className="flex items-center gap-3 rounded-lg border border-brand-border p-3 text-sm font-semibold text-brand-navy"><Store size={15} className="text-brand-blue" /> {branch.name}</li>)}</ul>
          {!shops.length && <p className="mt-2 text-xs text-brand-muted">No active shops found.</p>}
          <p className="mt-4 text-xs leading-5 text-brand-muted">Real branch management will be implemented through the Inventory and identity services; this page does not modify shop records.</p>
        </div>
      </DashboardPanel>
      <DashboardPanel title="Agreed operational policies" subtitle="Reference settings that other Lambdas must enforce" icon={ClipboardCheck} className="xl:col-span-2">
        <div className="grid gap-3 p-5 sm:grid-cols-2 sm:p-6">
          {[
            ["Checkout reservation", `${policies.reservationMinutes} minutes`],
            ["Returns location", policies.returnsLocation],
            ["Damaged returns", policies.damagedReturns],
            ["Pricing decisions", policies.pricingApproval]
          ].map(([label, value]) => <div key={label} className="rounded-xl border border-brand-border p-4"><p className="text-xs text-brand-muted">{label}</p><p className="mt-2 text-sm font-extrabold text-brand-navy">{value}</p></div>)}
        </div>
        <p className="border-t border-brand-border px-5 py-3 text-xs leading-5 text-brand-muted">These policies are displayed as agreed requirements. They are not editable live settings and do not override backend rules.</p>
      </DashboardPanel>
    </div>
  );
}

export default function SettingsUserManagement() {
  const { authenticated, role, getAccessToken } = usePricingAccess();
  const live = authenticated && role === "OWNER";
  const api = useMemo(() => makeOwnerApi(getAccessToken), [getAccessToken]);
  const [tab, setTab] = useState("team");
  const [previewMembers, setPreviewMembers] = useState(() => PREVIEW_STAFF.map((person) => ({ ...person })));
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [editing, setEditing] = useState(null);
  const [fields, setFields] = useState(formDefaults);
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState("");
  const [noticeError, setNoticeError] = useState(false);
  const [businessName, setBusinessName] = useState(PREVIEW_BUSINESS_SETTINGS.name);
  const [savedName, setSavedName] = useState(PREVIEW_BUSINESS_SETTINGS.name);
  const [liveData, setLiveData] = useState({ loading: true, error: "", members: [], shops: [], settings: null });
  const [reload, setReload] = useState(0);
  const [saving, setSaving] = useState(false);
  const [pendingStatus, setPendingStatus] = useState(null);
  const members = live ? liveData.members : previewMembers;
  const shops = live ? liveData.shops : PREVIEW_BRANCHES;
  const summary = useMemo(() => previewStaffSummary(members), [members]);
  const filtered = useMemo(() => filterPreviewStaff(members, { search, role: roleFilter, status: statusFilter }), [members, search, roleFilter, statusFilter]);

  useEffect(() => {
    if (!live) return;
    const controller = new AbortController();
    setLiveData({ loading: true, error: "", members: [], shops: [], settings: null });
    Promise.all([api.users(controller.signal), api.shops(controller.signal), api.settings(controller.signal)])
      .then(([users, ownerShops, settings]) => {
        if (controller.signal.aborted) return;
        const normalized = {
          loading: false, error: "", members: mapOwnerUsers(users),
          shops: mapOwnerShops(ownerShops), settings: mapOwnerSettings(settings)
        };
        setLiveData(normalized);
        setSavedName(normalized.settings.name);
        setBusinessName(normalized.settings.name);
      })
      .catch((error) => {
        if (!controller.signal.aborted) setLiveData({ loading: false, error: error.message, members: [], shops: [], settings: null });
      });
    return () => controller.abort();
  }, [api, live, reload]);

  if (authenticated && role !== "OWNER") return <OwnerRoleWarning />;

  if (live && (liveData.loading || liveData.error)) return (
    <main className="space-y-5 text-brand-ink">
      <DashboardHeading eyebrow="Owner workspace / administration" title="Your team, your control." description="Protected team access and business settings from Neon." role="Owner" />
      <div role={liveData.error ? "alert" : "status"} className={`rounded-2xl border p-6 text-sm ${liveData.error ? "border-rose-200 bg-rose-50 text-rose-800" : "border-blue-200 bg-blue-50 text-brand-navy"}`}>
        {liveData.error ? `Could not load Owner administration: ${liveData.error}` : "Loading Owner users, shops and policies from Neon…"}
      </div>
      {liveData.error && <button type="button" className={primaryButton} onClick={() => setReload((value) => value + 1)}>Retry protected requests</button>}
    </main>
  );

  function openForm(person = null) {
    if (live && (!person || person.role === "OWNER")) return;
    setEditing(person?.id ?? "NEW");
    setFields(person ? { name: person.name, email: person.email, role: person.role, branchId: person.branchId ?? "" } : { ...formDefaults });
    setFormError("");
  }

  async function saveMember() {
    if (live) {
      try {
        const changes = buildStaffAccessPatch(fields, shops);
        setSaving(true);
        await api.updateUser(editing, changes);
        setEditing(null);
        setFormError("");
        setNoticeError(false);
        setNotice(`Access changes for ${fields.name} saved in Neon. The backend recorded an audit event.`);
        setReload((value) => value + 1);
      } catch (error) { setFormError(error.message); }
      finally { setSaving(false); }
      return;
    }
    const result = savePreviewStaff(previewMembers, fields, editing === "NEW" ? null : editing);
    if (result.error) { setFormError(result.error); return; }
    setPreviewMembers(result.records);
    setNoticeError(false);
    setNotice(editing === "NEW" ? `${fields.name} added to the sample team only. No invitation email was sent.` : `${fields.name} updated in the sample team only.`);
    setEditing(null);
  }

  function toggleMember(person) {
    if (live) { setPendingStatus(person); setFormError(""); return; }
    const result = togglePreviewStaffStatus(previewMembers, person.id);
    if (result.error) { setNotice(result.error); return; }
    setPreviewMembers(result.records);
    setNoticeError(false);
    setNotice(`${person.name}'s status changed in the preview only. No real access was changed.`);
  }

  async function confirmStatus() {
    if (!live || !pendingStatus || saving) return;
    setSaving(true);
    setFormError("");
    try {
      await api.updateUser(pendingStatus.id, { is_active: pendingStatus.status !== "ACTIVE" });
      setNoticeError(false);
      setNotice(`Real access status updated for ${pendingStatus.name} and audited in Neon.`);
      setPendingStatus(null);
      setReload((value) => value + 1);
    } catch (error) { setFormError(error.message); }
    finally { setSaving(false); }
  }

  async function saveBusinessName() {
    if (businessName.trim().length < 2 || businessName.trim().length > 80) {
      setNoticeError(true);
      setNotice("Business name must contain 2–80 characters."); return;
    }
    if (!live) {
      setSavedName(businessName.trim());
      setNoticeError(false);
      setNotice("Business name saved in this preview only. Neon settings were not changed.");
      return;
    }
    setSaving(true);
    try {
      const response = mapOwnerSettings(await api.updateBusinessName(businessName.trim()));
      setSavedName(response.name);
      setBusinessName(response.name);
      setLiveData((previous) => ({ ...previous, settings: response }));
      setNoticeError(false);
      setNotice("Business name saved and audited in Neon.");
    } catch (error) { setNoticeError(true); setNotice(`Could not save business name: ${error.message}`); }
    finally { setSaving(false); }
  }

  return (
    <main className="space-y-6 text-brand-ink">
      {!live && <OwnerPreviewNotice>The team records and example.com emails below are fictional. Staff invitations, Cognito accounts, permissions and shop assignments will require authenticated Owner APIs and Neon integration.</OwnerPreviewNotice>}
      <DashboardHeading eyebrow="Owner workspace / administration" title="Your team, your control." description="Organize staff access by role and shop, and review the business policies that keep every branch working consistently." role="Owner">
        <Link to="/dashboard/owner" className="inline-flex items-center gap-2 rounded-xl border border-amber-200 bg-white/90 px-4 py-3 text-xs font-bold text-brand-navy hover:bg-white"><ArrowLeft size={15} /> Owner dashboard</Link>
      </DashboardHeading>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-brand-border bg-white p-3 shadow-sm sm:p-4">
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Owner settings sections">
          <button role="tab" aria-selected={tab === "team"} type="button" onClick={() => setTab("team")} className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold ${tab === "team" ? "bg-brand-navy text-white" : "bg-slate-100 text-brand-muted hover:bg-slate-200"}`}><UsersRound size={17} /> Team & access</button>
          <button role="tab" aria-selected={tab === "business"} type="button" onClick={() => setTab("business")} className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold ${tab === "business" ? "bg-brand-navy text-white" : "bg-slate-100 text-brand-muted hover:bg-slate-200"}`}><Settings size={17} /> Business settings</button>
        </div>
        {tab === "team" && (live ? <span className="rounded-xl border border-dashed border-brand-border bg-slate-50 px-4 py-3 text-xs font-bold text-brand-muted"><LockKeyhole size={15} className="mr-1 inline" /> Invitations await Cognito provisioning</span> : <button type="button" onClick={() => openForm()} className={primaryButton}><MailPlus size={17} /> Add preview member</button>)}
      </div>

      {notice && <div role={noticeError ? "alert" : "status"} className={`flex items-center justify-between gap-3 rounded-xl border p-4 text-sm font-semibold ${noticeError ? "border-rose-200 bg-rose-50 text-rose-900" : "border-teal-200 bg-teal-50 text-teal-900"}`}><span>{notice}</span><button type="button" aria-label="Dismiss notification" onClick={() => setNotice("")}><X size={17} /></button></div>}

      {tab === "team" ? <>
        <section aria-label="User management summary" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <OwnerStatCard icon={UsersRound} label="Team members" value={summary.total} note={live ? "Current users recorded in Neon" : "Fictional accounts in this preview"} color="blue" />
          <OwnerStatCard icon={UserRoundCheck} label="Active members" value={summary.active} note={live ? "Current active users in Neon" : "Sample staff currently marked active"} color="teal" />
          <OwnerStatCard icon={Store} label="Cashiers" value={summary.cashiers} note="Each assigned to one specific shop" color="amber" />
          <OwnerStatCard icon={UserRoundCog} label="Product Managers" value={summary.managers} note="Company-wide product responsibility" color="purple" />
        </section>

        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(280px,0.8fr)]">
          <DashboardPanel title="Staff directory" subtitle={live ? "Review and update existing Neon role, shop and status" : "Search, edit and simulate activation of your preview team"} icon={UsersRound}>
            <div className="grid gap-3 border-b border-brand-border p-4 sm:grid-cols-[minmax(180px,1fr)_160px_140px] sm:p-5">
              <label className="relative"><span className="sr-only">Search team members</span><Search size={17} className="pointer-events-none absolute left-3 top-3 text-slate-400" /><input type="search" value={search} onChange={(event) => setSearch(event.target.value)} className={`${ownerFieldClass} pl-10`} placeholder="Search staff or email..." /></label>
              <label><span className="sr-only">Filter by role</span><select value={roleFilter} onChange={(event) => setRoleFilter(event.target.value)} className={ownerFieldClass}><option value="ALL">All roles</option>{Object.entries(STAFF_ROLES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
              <label><span className="sr-only">Filter by status</span><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className={ownerFieldClass}><option value="ALL">All statuses</option><option value="ACTIVE">Active</option><option value="INACTIVE">Inactive</option>{!live && <option value="INVITED">Invited</option>}</select></label>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[690px] text-left text-xs">
                <thead className="bg-slate-50 uppercase tracking-wide text-brand-muted"><tr><th className="px-4 py-3.5">Member</th><th className="px-4 py-3.5">Role</th><th className="px-4 py-3.5">Assigned shop</th><th className="px-4 py-3.5">Status</th><th className="px-4 py-3.5 text-right">Actions</th></tr></thead>
                <tbody className="divide-y divide-brand-border">
                  {filtered.map((person) => <tr key={person.id} className="hover:bg-slate-50">
                    <td className="px-4 py-4"><div className="flex items-center gap-3"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-xs font-black text-brand-blue">{initialsOf(person.name)}</span><div className="min-w-0"><p className="font-extrabold text-brand-navy">{person.name}</p><p className="mt-1 text-[11px] text-brand-muted">{live ? "Email managed by Cognito" : person.email}</p></div></div></td>
                    <td className="px-4 py-4 font-semibold text-brand-navy">{STAFF_ROLES[person.role]}</td>
                    <td className="px-4 py-4 text-brand-muted">{person.branchId ? shops.find((branch) => branch.id === person.branchId)?.name ?? person.branchName ?? "Unknown" : "Company-wide"}</td>
                    <td className="px-4 py-4"><OwnerStatusBadge status={person.status} /></td>
                    <td className="px-4 py-4"><div className="flex justify-end gap-1.5"><button type="button" disabled={person.role === "OWNER"} onClick={() => openForm(person)} className="rounded-lg px-2.5 py-2 font-bold text-brand-blue hover:bg-blue-50 disabled:cursor-not-allowed disabled:text-slate-300" title={person.role === "OWNER" ? "Owner account locked" : live ? "Edit real role/shop access" : "Edit sample member"}>Edit</button><button type="button" disabled={person.role === "OWNER"} onClick={() => toggleMember(person)} className="rounded-lg px-2.5 py-2 font-bold text-brand-muted hover:bg-slate-100 disabled:cursor-not-allowed disabled:text-slate-300">{person.status === "INACTIVE" ? "Activate" : "Deactivate"}</button></div></td>
                  </tr>)}
                </tbody>
              </table>
              {!filtered.length && <p className="p-9 text-center text-sm text-brand-muted">No team members match the selected filters.</p>}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-brand-border px-5 py-4"><p className="text-xs text-brand-muted">Showing {filtered.length} of {members.length} {live ? "Neon" : "sample"} team members</p><button type="button" onClick={() => { if (live) { setReload((value) => value + 1); setNotice(""); } else { setPreviewMembers(PREVIEW_STAFF.map((person) => ({ ...person }))); setNotice("Sample directory restored; no Cognito accounts changed."); } }} className="inline-flex items-center gap-2 text-xs font-bold text-brand-blue hover:underline"><RotateCcw size={14} /> {live ? "Refresh" : "Reset preview"}</button></div>
          </DashboardPanel>
          <div className="space-y-5"><RolesPanel /><DashboardPanel title="Identity integration" subtitle="Cognito identity and current Neon access" icon={KeyRound}>
            <div className="space-y-4 p-5 text-sm">
              {[
                ["1", "Owner invites a staff member", "The backend validates the role and branch assignment."],
                ["2", "Cognito manages sign-in", "Never store passwords in the frontend or Neon."],
                ["3", "Neon stores authorized access", "app_users links Cognito identity, business role and assigned branch."]
              ].map(([step, title, text]) => <div key={step} className="flex items-start gap-3"><span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-blue-50 text-xs font-extrabold text-brand-blue">{step}</span><div><p className="font-bold text-brand-navy">{title}</p><p className="mt-1 text-xs leading-5 text-brand-muted">{text}</p></div></div>)}
              <div className="rounded-xl border border-dashed border-brand-border bg-slate-50 p-3 text-xs font-semibold text-brand-muted"><LockKeyhole size={14} className="mr-1 inline" /> Cognito invitations, password reset and MFA administration remain pending. Existing staff access changes {live ? "are live" : "will be live after authentication"}.</div>
            </div>
          </DashboardPanel></div>
        </div>
      </> : <BusinessSettings name={businessName} setName={setBusinessName} savedName={savedName} live={live} shops={shops} saving={saving} policies={live ? liveData.settings.policies : { currency: PREVIEW_BUSINESS_SETTINGS.currency, timezone: PREVIEW_BUSINESS_SETTINGS.timezone, reservationMinutes: PREVIEW_BUSINESS_SETTINGS.reserveMinutes, returnsLocation: PREVIEW_BUSINESS_SETTINGS.salesReturnsPolicy, damagedReturns: PREVIEW_BUSINESS_SETTINGS.damagedReturnsPolicy, pricingApproval: PREVIEW_BUSINESS_SETTINGS.pricingApproval }} onSave={saveBusinessName} />}

      <p className="flex items-start gap-2 rounded-xl bg-slate-100 p-4 text-xs leading-5 text-brand-muted"><ShieldCheck size={17} className="mt-0.5 shrink-0" /> Owner management is protected by backend Cognito and Neon authorization. {live ? "Staff role, shop, status and business name changes are real and audited; staff invitations are not available yet." : "Preview controls do not send emails or change accounts."} <Link to="/owner/approvals" className="inline-flex items-center gap-1 font-bold text-brand-blue hover:underline">Review approvals <ArrowRight size={12} /></Link></p>

      {editing && <StaffModal editing={editing !== "NEW"} live={live} shops={shops} saving={saving} fields={fields} setFields={setFields} error={formError} onSave={saveMember} onClose={() => { setEditing(null); setFormError(""); }} />}
      {live && pendingStatus && <div role="presentation" className="fixed inset-0 z-[90] flex items-center justify-center bg-brand-navy/60 p-4"><div role="dialog" aria-modal="true" aria-labelledby="confirm-access-title" className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl"><h2 id="confirm-access-title" className="text-xl font-black text-brand-navy">{pendingStatus.status === "ACTIVE" ? "Deactivate" : "Activate"} real employee access?</h2><p className="mt-3 text-sm leading-6 text-brand-muted">{pendingStatus.name}'s live access will be {pendingStatus.status === "ACTIVE" ? "disabled" : "enabled"} in Neon. The backend records an audit event.</p>{formError && <p role="alert" className="mt-3 text-sm font-bold text-rose-700">{formError}</p>}<div className="mt-6 flex justify-end gap-2"><button type="button" disabled={saving} onClick={() => setPendingStatus(null)} className={secondaryButton}>Cancel</button><button type="button" disabled={saving} onClick={confirmStatus} className={primaryButton}>{saving ? "Saving…" : "Confirm access change"}</button></div></div></div>}
    </main>
  );
}
