import Icon from '../../ui/Icon.jsx';
import { greeting } from '../../../pages/dashboards/CashierDashboard/cashierDashboard.js';
import DashboardHeader from '../DashboardHeader.jsx';

const ROLE_NAMES = { CASHIER: 'Cashier' };

// Name, role and shop come from the signed-in account. The shop is set by the Owner and cannot be changed here.
export default function CashierHeader({ cashier, shop, day, updatedAt, refreshing, onRefresh }) {
  return (
    <DashboardHeader
      label="Cashier dashboard"
      title={greeting(cashier.name)}
      role={ROLE_NAMES[cashier.role] ?? cashier.role}
      date={day.date}
      timeZone={day.timezone}
      updatedAt={updatedAt}
      refreshing={refreshing}
      onRefresh={onRefresh}
    >
      <li className="flex items-center gap-2 rounded-xl bg-white/10 px-3.5 py-2">
        <Icon name="store" className="size-5 text-marigold" />
        <span><span className="text-white/75">Assigned shop: </span><span className="font-semibold">{shop.name}</span></span>
        <Icon name="lock" className="size-4 text-white/60" />
        <span className="sr-only">(set by the Owner, cannot be changed)</span>
      </li>
    </DashboardHeader>
  );
}
