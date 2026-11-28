import { useId } from 'react';
import Icon from '../ui/Icon.jsx';
import { clockTime, dayOf, longDate } from './dashboardDateTime.js';

export default function DashboardHeader({
  label, title, description, role, children, date, timeZone = 'Africa/Cairo',
  updatedAt, lastRefreshAt, refreshing, onRefresh,
}) {
  const titleId = useId();
  const displayDate = date ?? dayOf(Date.now(), timeZone);
  const refreshTime = updatedAt ?? lastRefreshAt;

  return (
    <section aria-labelledby={titleId} className="relative isolate overflow-hidden rounded-3xl bg-midnight px-6 py-7 text-white sm:px-9 sm:py-8">
      <span aria-hidden="true" className="absolute -top-24 -right-16 -z-10 size-72 rounded-full bg-marigold/15" />
      <span aria-hidden="true" className="absolute -right-28 -bottom-32 -z-10 size-72 rounded-full border-[14px] border-marigold/40" />
      <div className="flex flex-wrap items-start justify-between gap-5">
        <div className="min-w-0">
          <p className="font-semibold text-marigold">{label}</p>
          <h1 id={titleId} className="mt-1 text-3xl font-extrabold tracking-tight break-words sm:text-4xl">{title}</h1>
          {description && <p className="mt-2 max-w-2xl text-white/80">{description}</p>}
          <ul className="mt-5 flex flex-wrap gap-2.5">
            {children}
            <li className="flex items-center gap-2 rounded-xl bg-white/10 px-3.5 py-2">
              <Icon name="calendar" className="size-5 text-marigold" />
              <time dateTime={displayDate} className="font-semibold">{longDate(displayDate)}</time>
            </li>
            <li className="flex items-center gap-2 rounded-xl bg-marigold px-3.5 py-2 font-bold text-midnight">
              <Icon name="user" className="size-5" />{role}
            </li>
          </ul>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {refreshTime != null && (
            <p className="text-sm text-white/70" aria-live="polite">Updated {clockTime(refreshTime, timeZone)}</p>
          )}
          <button type="button" onClick={onRefresh} disabled={refreshing}
            className="press flex min-h-11 items-center gap-2 rounded-xl border border-white/25 px-4 font-semibold hover:bg-white/10 disabled:opacity-60">
            <Icon name="refresh" className={`size-5 ${refreshing ? 'motion-safe:animate-spin' : ''}`} />{refreshing ? 'Refreshing…' : 'Refresh'}
          </button>
        </div>
      </div>
    </section>
  );
}
