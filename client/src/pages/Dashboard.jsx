import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity, ArrowLeft, ArrowRight, ArrowUpRight, BadgeIndianRupee,
  CalendarDays, Check, CheckCircle2, ChevronDown, ChevronRight, CircleHelp,
  ClipboardList, Download, Filter, LayoutDashboard, LoaderCircle,
  LogOut, Menu, Package, PackageCheck, Plus, Search, Settings2, ShieldCheck, Shirt,
  ShoppingBag, Sparkles, Truck, UserRound, Users, WashingMachine, Waves, X
} from 'lucide-react';
import { api, SUPPORT_EMAIL } from '../api.js';
import { useAuth } from '../auth.jsx';
import Brand from '../components/Brand.jsx';

const STATUSES = ['Pending', 'Confirmed', 'Picked Up', 'Processing', 'Ready for Delivery', 'Out for Delivery', 'Delivered', 'Cancelled'];
const ORDER_TRANSITIONS = {
  Pending: ['Confirmed', 'Cancelled'],
  Confirmed: ['Cancelled'],
  'Picked Up': ['Processing'],
  Processing: ['Ready for Delivery'],
  'Ready for Delivery': ['Out for Delivery'],
  'Out for Delivery': ['Delivered'],
  Delivered: [],
  Cancelled: []
};
const money = (value) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(Number(value || 0));
const asArray = (payload) => Array.isArray(payload?.data) ? payload.data : Array.isArray(payload?.data?.orders) ? payload.data.orders : [];
const unwrap = (payload) => payload?.data;
const refId = (ref) => typeof ref === 'string' ? ref : ref?._id || ref?.id || '';
const idOf = (item) => String(item?._id || item?.id || '');
const categoryOf = (price) => price.category || 'Clothing';
const dateKey = (value) => value ? new Date(value).toISOString().slice(0, 10) : '';
const shortDate = (value) => value ? new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(value)) : '—';
const isDeliveryRole = (role) => role === 'delivery' || role === 'delivery_staff';
const roleName = (role) => isDeliveryRole(role) ? 'Delivery staff' : role === 'admin' ? 'Administrator' : role === 'customer' ? 'Customer' : 'Unknown role';

async function allOrders(token) {
  const first = await api('/api/orders?page=1&limit=100', { token });
  const firstData = unwrap(first);
  const orders = Array.isArray(firstData) ? firstData : firstData?.orders || [];
  const pages = Number(firstData?.pagination?.totalPages || 1);
  if (pages > 50) throw new Error('More than 5,000 orders are available. Narrow the dataset before loading client-side analytics.');
  for (let page = 2; page <= pages; page += 1) {
    const response = await api(`/api/orders?page=${page}&limit=100`, { token });
    const data = unwrap(response);
    orders.push(...(Array.isArray(data) ? data : data?.orders || []));
  }
  return orders;
}

const navByRole = {
  admin: [
    { label: 'OVERVIEW', items: [['Dashboard', '/app', LayoutDashboard], ['Orders', '/app/orders', ClipboardList], ['Reports & insights', '/app/reports', Activity]] },
    { label: 'MANAGE', items: [['Staff management', '/app/users', Users], ['Services', '/app/services', WashingMachine], ['Garment pricing', '/app/prices', Shirt], ['Pickup slots', '/app/slots', CalendarDays], ['Deliveries', '/app/deliveries', Truck]] }
  ],
  customer: [
    { label: 'YOUR LAUNDRY', items: [['Overview', '/app', LayoutDashboard], ['My orders', '/app/orders', ClipboardList], ['Book a pickup', '/app/new-order', Plus], ['Your profile', '/app/profile', UserRound]] }
  ],
  delivery: [
    { label: 'DELIVERY DESK', items: [['My route', '/app', LayoutDashboard], ['Assigned deliveries', '/app/deliveries', Truck], ['My profile', '/app/profile', UserRound]] }
  ]
};

export default function Dashboard({ onToast }) {
  const { user, token, logout, updateProfile } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileNav, setMobileNav] = useState(false);
  const [profileMenu, setProfileMenu] = useState(false);
  const [busy, setBusy] = useState(true);
  const [data, setData] = useState({});
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const role = user?.role;
  const path = location.pathname.replace(/\/+$/, '') || '/app';
  const page = path === '/app' ? 'overview' : path.split('/')[2] || 'overview';
  const detailId = page === 'orders' ? new URLSearchParams(location.search).get('id') : null;
  const titleByPage = {
    overview: role === 'admin' ? 'Dashboard overview' : role === 'customer' ? 'Your laundry space' : 'Delivery staff workspace',
    orders: detailId ? 'Order details' : role === 'customer' ? 'My orders' : 'All orders',
    'new-order': 'Book a pickup', deliveries: role === 'admin' ? 'Delivery management' : 'Assigned deliveries',
    users: 'Staff management', services: 'Laundry services', prices: 'Garment pricing', slots: 'Pickup slots',
    reports: 'Reports & insights', profile: 'Your profile'
  };
  const title = titleByPage[page] || 'Dashboard overview';

  const loadPage = useCallback(async () => {
    setBusy(true);
    setError('');
    try {
      let result = {};
      if (page === 'overview') {
        if (role === 'admin') {
          const [users, orders, deliveries] = await Promise.all([
            api('/api/users', { token }),
            allOrders(token),
            api('/api/deliveries', { token })
          ]);
          result = { users: asArray(users), orders, deliveries: asArray(deliveries) };
        } else if (role === 'delivery') {
          result.deliveries = asArray(await api('/api/deliveries', { token }));
        } else {
          result.orders = await allOrders(token);
          result.prices = asArray(await api('/api/garment-prices/details'));
          result.slots = asArray(await api('/api/pickup-slots'));
        }
      } else if (page === 'orders') {
        if (detailId) result.detail = unwrap(await api(`/api/orders/${detailId}/details`, { token }));
        else {
          result.orders = await allOrders(token);
          if (role === 'admin') result.services = asArray(await api('/api/services'));
        }
      } else if (page === 'new-order') {
        const [prices, slots] = await Promise.all([
          api('/api/garment-prices/details'),
          api('/api/pickup-slots/available')
        ]);
        result.prices = asArray(prices);
        result.slots = asArray(slots);
        if (role === 'admin') result.users = asArray(await api('/api/users', { token }));
      } else if (page === 'users') {
        result.users = asArray(await api('/api/users', { token }));
      } else if (page === 'services') {
        result.services = asArray(await api('/api/services'));
      } else if (page === 'prices') {
        const [prices, services] = await Promise.all([
          api('/api/garment-prices/manage', { token }),
          api('/api/services')
        ]);
        result.prices = asArray(prices);
        result.services = asArray(services);
      } else if (page === 'slots') {
        result.slots = asArray(await api('/api/pickup-slots/manage', { token }));
      } else if (page === 'deliveries') {
        result.deliveries = asArray(await api('/api/deliveries', { token }));
        if (role === 'admin') {
          const [users, orders] = await Promise.all([api('/api/users', { token }), allOrders(token)]);
          result.users = asArray(users);
          result.orders = orders;
        }
      } else if (page === 'reports') {
        const [orders, items, users] = await Promise.all([
          allOrders(token), api('/api/order-items', { token }), api('/api/users', { token })
        ]);
        result.orders = orders;
        result.items = asArray(items);
        result.users = asArray(users);
      }
      setData(result);
    } catch (requestError) {
      setError(requestError.message);
      setData({});
    } finally {
      setBusy(false);
    }
  }, [page, detailId, role, token, reload]);

  useEffect(() => { loadPage(); }, [loadPage]);
  const notify = (message, type = 'success') => onToast?.({ message, type });
  const refresh = () => setReload((value) => value + 1);
  const doLogout = async () => {
    try { await logout(); } catch (logoutError) { notify(logoutError.message, 'error'); }
    navigate('/', { replace: true });
  };
  const navGroups = navByRole[role] || [];

  return <div className={`dashboard-app role-${role}`}>
    <aside className={`sidebar ${mobileNav ? 'sidebar-open' : ''}`}>
      <div className="sidebar-brand"><Brand /></div>
      <div className="workspace-chip"><span className="workspace-mark">{role === 'admin' ? <ShieldCheck size={16} /> : role === 'delivery' ? <Truck size={16} /> : <Sparkles size={16} />}</span><span><small>WORKSPACE</small><strong>{roleName(role)}</strong></span><ChevronDown size={14} /></div>
      <nav className="side-nav" aria-label="Workspace navigation">
        {navGroups.map((group) => <div className="nav-group" key={group.label}><div className="nav-group-label">{group.label}</div>{group.items.map(([label, href, Icon]) => {
          const active = href === '/app' ? page === 'overview' : path === href || (href === '/app/orders' && page === 'orders') || (href === '/app/deliveries' && page === 'deliveries');
          return <Link key={href} to={href} onClick={() => setMobileNav(false)} className={`side-link ${active ? 'side-link-active' : ''}`}><Icon size={17} strokeWidth={active ? 2.2 : 1.8} /><span>{label}</span>{href === '/app/orders' && role === 'customer' && <span className="nav-count">{data.orders?.length || ''}</span>}</Link>;
        })}</div>)}
      </nav>
      <div className="sidebar-bottom"><div className="help-card"><span className="help-icon"><CircleHelp size={17} /></span><strong>Need a hand?</strong><p>Our team is happy to help with your laundry.</p>{SUPPORT_EMAIL ? <a href={`mailto:${SUPPORT_EMAIL}`}>Contact support <ArrowRight size={13} /></a> : <span className="contact-unconfigured">Support contact not configured</span>}</div><button className="side-link signout-link" onClick={doLogout}><LogOut size={17} /><span>Sign out</span></button><div className="sidebar-version">LG-6 LAUNDRY <span>·</span> 1.0</div></div>
    </aside>

    {mobileNav && <button className="sidebar-backdrop" onClick={() => setMobileNav(false)} aria-label="Close menu" />}
    <div className="workspace">
      <header className="workspace-topbar">
        <button className="icon-button mobile-menu" onClick={() => setMobileNav(true)} aria-label="Open menu"><Menu size={20} /></button>
        <div className="breadcrumb"><span>Workspace</span><ChevronRight size={14} /><strong>{title}</strong></div>
        <div className="topbar-actions"><span className="today-label"><CalendarDays size={14} /> {new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }).format(new Date())}</span><div className="topbar-divider" /><button className="profile-trigger" onClick={() => setProfileMenu((open) => !open)}><span className="avatar">{user?.name?.charAt(0)?.toUpperCase() || 'U'}</span><span className="profile-trigger-copy"><strong>{user?.name || 'User'}</strong><small>{roleName(role)}</small></span><ChevronDown size={15} /></button>{profileMenu && <div className="profile-menu"><Link to="/app/profile" onClick={() => setProfileMenu(false)}><UserRound size={15} /> Account profile</Link><button onClick={doLogout}><LogOut size={15} /> Sign out</button></div>}</div>
      </header>

      <main className="workspace-main">
        <div className="page-title-row"><div><div className="eyebrow">LG-6 LAUNDRY SERVICE <span className="eyebrow-separator">/</span> {roleName(role).toUpperCase()}</div><h1>{title}</h1>{page === 'overview' && <p className="page-subtitle">{role === 'admin' ? 'Here’s what’s happening across your laundry service.' : role === 'delivery' ? 'Your assigned pickups and deliveries, all in one place.' : `Welcome back, ${user?.name?.split(' ')[0] || 'there'}. Ready for a fresher day?`}</p>}</div><div className="page-head-actions">{role === 'customer' && <Link to="/app/new-order" className="button button-primary"><Plus size={16} /> Book a pickup</Link>}{role === 'admin' && page === 'orders' && !detailId && <button className="button button-primary" onClick={() => navigate('/app/new-order')}><Plus size={16} /> Place an order</button>}</div></div>
        {error && <div className="error-banner"><span>!</span><div><strong>Couldn’t load this view</strong><p>{error}</p></div><button className="button button-outline button-small" onClick={loadPage}>Try again</button></div>}
        {busy ? <div className="content-loading"><span className="spinner spinner-blue" /><span>Loading your workspace…</span></div> : !error && <DashboardContent page={page} role={role} user={user} token={token} data={data} notify={notify} refresh={refresh} onNavigate={navigate} updateProfile={updateProfile} />}
      </main>
    </div>
  </div>;
}

function DashboardContent({ page, role, user, token, data, notify, refresh, onNavigate, updateProfile }) {
  if (page === 'overview') return role === 'admin'
    ? <AdminOverview data={data} onNavigate={onNavigate} />
    : role === 'delivery'
      ? <StaffOverview deliveries={data.deliveries || []} onNavigate={onNavigate} />
      : <CustomerOverview orders={data.orders || []} onNavigate={onNavigate} />;
  if (page === 'orders') return data.detail
    ? <OrderDetails detail={data.detail} token={token} role={role} notify={notify} onNavigate={onNavigate} />
    : <OrderList orders={data.orders || []} services={data.services || []} role={role} onNavigate={onNavigate} token={token} notify={notify} refresh={refresh} />;
  if (page === 'new-order') return <NewOrder prices={data.prices || []} slots={data.slots || []} users={data.users || []} token={token} role={role} notify={notify} onNavigate={onNavigate} />;
  if (page === 'users') return <UsersPage users={data.users || []} token={token} notify={notify} refresh={refresh} />;
  if (page === 'services') return <ServicesPage services={data.services || []} token={token} notify={notify} refresh={refresh} />;
  if (page === 'prices') return <PricesPage prices={data.prices || []} services={data.services || []} token={token} notify={notify} refresh={refresh} />;
  if (page === 'slots') return <SlotsPage slots={data.slots || []} token={token} notify={notify} refresh={refresh} />;
  if (page === 'deliveries') return <DeliveriesPage deliveries={data.deliveries || []} users={data.users || []} orders={data.orders || []} token={token} role={role} notify={notify} refresh={refresh} />;
  if (page === 'reports') return <ReportsPage orders={data.orders || []} items={data.items || []} users={data.users || []} token={token} />;
  if (page === 'profile') return <ProfilePage user={user} onNavigate={onNavigate} updateProfile={updateProfile} notify={notify} />;
  return <EmptyState icon={LayoutDashboard} title="This page isn’t available" text="Choose a section from the workspace navigation." />;
}

function AdminOverview({ data, onNavigate }) {
  const orders = data.orders || [];
  const users = data.users || [];
  const deliveries = data.deliveries || [];
  const delivered = orders.filter((order) => order.status === 'Delivered');
  const open = orders.filter((order) => !['Delivered', 'Cancelled'].includes(order.status));
  const volume = orders.reduce((sum, order) => sum + Number(order.totalAmount || 0), 0);
  const chartDays = getDailyCounts(orders, 7);
  const maxCount = Math.max(1, ...chartDays.map((day) => day.count));
  return <>
    <div className="stat-grid">
      <StatCard label="Total orders" value={orders.length} icon={ClipboardList} tone="blue" note="All recorded orders" />
      <StatCard label="In progress" value={open.length} icon={Activity} tone="amber" note="Not yet completed" />
      <StatCard label="Delivered" value={delivered.length} icon={Package} tone="green" note="Successfully completed" />
      <StatCard label="Order value" value={money(volume)} icon={BadgeIndianRupee} tone="violet" note="Total value of listed orders" />
    </div>
    <div className="dashboard-grid dashboard-grid-main">
      <section className="panel chart-panel"><PanelHeading title="Order activity" subtitle="Orders created over the last 7 days" action={<button className="text-action" onClick={() => onNavigate('/app/reports')}>View reports <ArrowRight size={14} /></button>} />
        <div className="bar-chart" aria-label="Orders created over the last 7 days">{chartDays.map((day) => <div className="bar-column" key={day.label}><div className="bar-track"><span className={`bar-fill ${day.count ? '' : 'bar-empty'}`} style={{ height: `${Math.max(day.count ? 8 : 3, (day.count / maxCount) * 100)}%` }} title={`${day.count} orders`} /></div><span>{day.label}</span></div>)}</div>
        <div className="chart-foot"><span><i className="legend-dot" /> Orders</span><span>Based on order creation date</span></div>
      </section>
      <section className="panel panel-activity"><PanelHeading title="At a glance" subtitle="Your operations today" />
        <div className="quick-metric"><span className="quick-icon"><Users size={17} /></span><div><small>Customer accounts</small><strong>{users.filter((entry) => entry.role === 'customer').length}</strong></div><ArrowUpRight size={15} className="metric-trend" /></div>
        <div className="quick-metric"><span className="quick-icon quick-icon-lilac"><Truck size={17} /></span><div><small>Delivery team</small><strong>{users.filter((entry) => isDeliveryRole(entry.role)).length} <small>accounts</small></strong></div><ArrowUpRight size={15} className="metric-trend" /></div>
        <div className="quick-metric"><span className="quick-icon quick-icon-mint"><CheckCircle2 size={17} /></span><div><small>Active deliveries</small><strong>{deliveries.filter((entry) => !['delivered', 'failed'].includes(entry.status)).length}</strong></div><ArrowUpRight size={15} className="metric-trend" /></div>
        <div className="data-note"><CircleHelp size={14} /> Payment status is not tracked by the current API. Order value is based on saved order totals.</div>
      </section>
    </div>
    <section className="panel table-panel"><PanelHeading title="Recent orders" subtitle="The latest customer bookings" action={<button className="text-action" onClick={() => onNavigate('/app/orders')}>All orders <ArrowRight size={14} /></button>} />
      {orders.length ? <OrdersTable orders={[...orders].sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0)).slice(0, 5)} role="admin" onNavigate={onNavigate} /> : <EmptyTable text="No orders have been placed yet." />}
    </section>
    <div className="dashboard-note"><ShieldCheck size={15} /> Dashboard totals reflect all orders returned by the API. Financial figures are order values, not payment records.</div>
  </>;
}

function CustomerOverview({ orders, onNavigate }) {
  const openOrders = orders.filter((order) => !['Delivered', 'Cancelled'].includes(order.status));
  const latest = [...orders].sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0)).slice(0, 3);
  return <>
    <div className="customer-welcome"><div><span className="welcome-kicker"><Sparkles size={15} /> A FRESHER DAY STARTS HERE</span><h2>Your wardrobe, <span>well looked after.</span></h2><p>Book a pickup, keep track of your order, and let us take laundry off your list.</p><Link className="button button-primary" to="/app/new-order"><Plus size={16} /> Schedule a pickup</Link></div><div className="welcome-art"><div className="welcome-towel towel-one" /><div className="welcome-towel towel-two" /><div className="welcome-bubble"><Waves size={24} /></div></div></div>
    <div className="stat-grid stat-grid-customer"><StatCard label="All your orders" value={orders.length} icon={ShoppingBag} tone="blue" note="Since you joined" /><StatCard label="Currently in care" value={openOrders.length} icon={Activity} tone="amber" note="Orders in progress" /><StatCard label="Ready for you" value={orders.filter((order) => order.status === 'Ready for Delivery' || order.status === 'Out for Delivery').length} icon={Package} tone="green" note="On their way back" /></div>
    <section className="panel table-panel"><PanelHeading title="Your recent orders" subtitle="A little update on your laundry" action={<button className="text-action" onClick={() => onNavigate('/app/orders')}>Order history <ArrowRight size={14} /></button>} />{latest.length ? <OrdersTable orders={latest} role="customer" onNavigate={onNavigate} /> : <EmptyTable text="No orders yet. Your first pickup is just a few clicks away." action={<Link className="button button-primary button-small" to="/app/new-order"><Plus size={15} /> Book now</Link>} />}</section>
  </>;
}

function StaffOverview({ deliveries, onNavigate }) {
  const active = deliveries.filter((delivery) => !['delivered', 'failed'].includes(delivery.status));
  const completed = deliveries.filter((delivery) => delivery.status === 'delivered');
  return <>
    <div className="staff-welcome"><span className="staff-welcome-icon"><Truck size={22} /></span><div><span className="welcome-kicker">DELIVERY DESK</span><h2>Your route, <span>ready when you are.</span></h2><p>Only deliveries assigned to your account appear here.</p></div><button className="button button-primary" onClick={() => onNavigate('/app/deliveries')}>View my route <ArrowRight size={15} /></button></div>
    <div className="stat-grid stat-grid-customer"><StatCard label="Assigned to you" value={deliveries.length} icon={ClipboardList} tone="blue" note="Your delivery records" /><StatCard label="In progress" value={active.length} icon={Activity} tone="amber" note="Pickups and drop-offs" /><StatCard label="Completed" value={completed.length} icon={CheckCircle2} tone="green" note="Delivered successfully" /></div>
    <section className="panel table-panel"><PanelHeading title="Your current assignments" subtitle="Customer and order information for your route" action={<button className="text-action" onClick={() => onNavigate('/app/deliveries')}>All assignments <ArrowRight size={14} /></button>} />{active.length ? <DeliveriesTable deliveries={active.slice(0, 5)} role="delivery" /> : <EmptyTable text="No active deliveries are assigned to you right now." />}</section>
  </>;
}

function StatCard({ label, value, icon: Icon, tone, note }) {
  return <article className="stat-card"><div className="stat-card-top"><span>{label}</span><span className={`stat-icon stat-${tone}`}><Icon size={18} /></span></div><strong className={`stat-value ${String(value).length > 10 ? 'stat-value-small' : ''}`}>{value}</strong><div className="stat-note"><span className="stat-note-dot" />{note}</div></article>;
}

function PanelHeading({ title, subtitle, action }) {
  return <div className="panel-heading"><div><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>{action}</div>;
}

function OrdersTable({ orders, role, onNavigate }) {
  return <div className="table-scroll"><table className="data-table"><thead><tr><th>Order</th>{role === 'admin' && <th>Customer</th>}<th>Pickup</th><th>Order date</th><th>Total</th><th>Status</th><th><span className="sr-only">Open</span></th></tr></thead><tbody>{orders.map((order) => <tr key={idOf(order)}><td><button className="order-number-link" onClick={() => onNavigate(`/app/orders?id=${idOf(order)}`)}>{order.orderNumber || `Order ${idOf(order).slice(-6)}`}</button></td>{role === 'admin' && <td><div className="table-person"><span className="mini-avatar">{order.customer?.name?.charAt(0)?.toUpperCase() || 'C'}</span><span>{order.customer?.name || 'Customer'}</span></div></td>}<td>{order.pickupTime ? shortDate(order.pickupTime) : order.pickupSlot?.slotDate ? shortDate(order.pickupSlot.slotDate) : '—'}</td><td>{shortDate(order.createdAt)}</td><td className="table-money">{money(order.totalAmount)}</td><td><StatusBadge status={order.status} /></td><td><button className="table-open" onClick={() => onNavigate(`/app/orders?id=${idOf(order)}`)} aria-label="View order"><ArrowRight size={16} /></button></td></tr>)}</tbody></table></div>;
}

function StatusBadge({ status }) {
  const slug = String(status || 'Pending').toLowerCase().replace(/[^a-z]+/g, '-').replace(/(^-|-$)/g, '');
  return <span className={`status-badge status-${slug}`}><i />{status || 'Pending'}</span>;
}

function EmptyTable({ text, action }) {
  return <div className="empty-table"><span><Package size={22} /></span><p>{text}</p>{action}</div>;
}

function EmptyState({ icon: Icon, title, text }) {
  return <div className="empty-state"><span><Icon size={24} /></span><h2>{title}</h2><p>{text}</p></div>;
}

function OrderList({ orders, services, role, onNavigate, token, notify, refresh }) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [serviceFilter, setServiceFilter] = useState('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [sortBy, setSortBy] = useState('createdAt');
  const [sortDirection, setSortDirection] = useState('desc');
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 15;
  const filtered = useMemo(() => orders.filter((order) => {
    const term = search.toLowerCase();
    const matchesTerm = !term ||
      String(order.orderNumber || '').toLowerCase().includes(term) ||
      String(order.customer?.name || '').toLowerCase().includes(term) ||
      String(order.customer?.email || '').toLowerCase().includes(term);
    const matchesStatus = statusFilter === 'all' || order.status === statusFilter;
    const serviceNames = (order.items || []).map(
      (item) => item.garmentPrice?.service?.serviceName
    ).filter(Boolean);
    const matchesService = role !== 'admin' || serviceFilter === 'all' ||
      serviceNames.some((name) => name.toLowerCase() === serviceFilter.toLowerCase());
    const pickupDate = dateKey(order.pickupTime || order.pickupSlot?.slotDate);
    const matchesDate = role !== 'admin' ||
      ((!startDate || pickupDate >= startDate) &&
        (!endDate || pickupDate <= endDate));
    return matchesTerm && matchesStatus && matchesService && matchesDate;
  }).sort((left, right) => {
    const leftValue = sortBy === 'totalAmount'
      ? Number(left.totalAmount || 0)
      : new Date(sortBy === 'pickupTime'
        ? left.pickupTime || left.pickupSlot?.slotDate
        : left.createdAt || left.created_at || 0).getTime();
    const rightValue = sortBy === 'totalAmount'
      ? Number(right.totalAmount || 0)
      : new Date(sortBy === 'pickupTime'
        ? right.pickupTime || right.pickupSlot?.slotDate
        : right.createdAt || right.created_at || 0).getTime();
    return (leftValue - rightValue) * (sortDirection === 'asc' ? 1 : -1);
  }), [orders, search, statusFilter, role, serviceFilter, startDate, endDate, sortBy, sortDirection]);
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const visibleOrders = filtered.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize
  );
  useEffect(() => { setCurrentPage(1); }, [
    search, statusFilter, serviceFilter, startDate, endDate, sortBy, sortDirection
  ]);
  const updateStatus = async (order, status) => {
    try {
      await api(`/api/orders/${idOf(order)}`, { method: 'PUT', token, body: { status } });
      notify(`Order status changed to ${status}.`);
      refresh();
    } catch (error) { notify(error.message, 'error'); }
  };
  return <section className="panel table-panel"><div className="table-toolbar"><div className="search-box"><Search size={16} /><input aria-label="Search orders" placeholder="Search by order or customer" value={search} onChange={(event) => setSearch(event.target.value)} /></div><div className="toolbar-filters"><span><Filter size={14} /> Filter</span><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} aria-label="Filter by order status"><option value="all">All statuses</option>{STATUSES.map((status) => <option key={status}>{status}</option>)}</select>{role === 'admin' && <><select value={serviceFilter} onChange={(event) => setServiceFilter(event.target.value)} aria-label="Filter by service type"><option value="all">All services</option>{services.map((service) => { const name = service.serviceName || service.service_name; return <option key={idOf(service)} value={name}>{name}</option>; })}</select><label className="order-date-filter">From<input type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} aria-label="Filter pickup start date" /></label><label className="order-date-filter">To<input type="date" value={endDate} onChange={(event) => setEndDate(event.target.value)} aria-label="Filter pickup end date" /></label><select value={sortBy} onChange={(event) => setSortBy(event.target.value)} aria-label="Sort orders by"><option value="createdAt">Sort: newest</option><option value="pickupTime">Sort: pickup time</option><option value="totalAmount">Sort: order amount</option></select><select value={sortDirection} onChange={(event) => setSortDirection(event.target.value)} aria-label="Sort direction"><option value="desc">Descending</option><option value="asc">Ascending</option></select></>}</div></div>
    {filtered.length ? <><div className="table-scroll"><table className="data-table"><thead><tr><th>Order</th>{role === 'admin' && <th>Customer</th>}<th>Pickup date</th><th>Placed</th><th>Total</th><th>Status</th>{role === 'admin' && <th>Update</th>}<th /></tr></thead><tbody>{visibleOrders.map((order) => { const nextStatuses = ORDER_TRANSITIONS[order.status] || []; return <tr key={idOf(order)}><td><button className="order-number-link" onClick={() => onNavigate(`/app/orders?id=${idOf(order)}`)}>{order.orderNumber || `Order ${idOf(order).slice(-6)}`}</button></td>{role === 'admin' && <td><div>{order.customer?.name || 'Customer'}<small className="muted-text">{order.customer?.email || ''}</small></div></td>}<td>{order.pickupTime ? shortDate(order.pickupTime) : order.pickupSlot?.slotDate ? shortDate(order.pickupSlot.slotDate) : '—'}</td><td>{shortDate(order.createdAt || order.created_at)}</td><td className="table-money">{money(order.totalAmount)}</td><td><StatusBadge status={order.status} /></td>{role === 'admin' && <td>{nextStatuses.length ? <select className="table-select" value="" onChange={(event) => updateStatus(order, event.target.value)} aria-label={`Update ${order.orderNumber} status`}><option value="">Change status…</option>{nextStatuses.map((status) => <option key={status} value={status}>{status}</option>)}</select> : <span className="muted-text">Final status</span>}</td>}<td><button className="table-open" onClick={() => onNavigate(`/app/orders?id=${idOf(order)}`)} aria-label="View order"><ArrowRight size={16} /></button></td></tr>; })}</tbody></table></div><div className="table-pagination"><span>Showing {(currentPage - 1) * pageSize + 1}–{Math.min(currentPage * pageSize, filtered.length)} of {filtered.length}</span><div><button type="button" className="button button-outline button-small" disabled={currentPage === 1} onClick={() => setCurrentPage((page) => page - 1)}>Previous</button><span>Page {currentPage} of {pageCount}</span><button type="button" className="button button-outline button-small" disabled={currentPage === pageCount} onClick={() => setCurrentPage((page) => page + 1)}>Next</button></div></div></> : <EmptyTable text={orders.length ? 'No orders match those filters.' : 'There are no orders to show yet.'} />}</section>;
}

function OrderDetails({ detail, role, token, notify, onNavigate }) {
  const order = detail?.order || detail;
  const delivery = detail?.delivery || order?.delivery;
  const items = order?.items || detail?.items || [];
  const downloadInvoice = async () => {
    try {
      const blob = await api(`/api/orders/${idOf(order)}/invoice`, { token, responseType: 'blob' });
      const href = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = href;
      anchor.download = `invoice-${order.orderNumber || idOf(order)}.pdf`;
      anchor.click();
      URL.revokeObjectURL(href);
      notify('Invoice downloaded.');
    } catch (error) { notify(error.message, 'error'); }
  };
  const cancelOrder = async () => {
    if (!window.confirm('Cancel this pending order?')) return;
    try {
      await api(`/api/orders/${idOf(order)}/cancel`, { method: 'POST', token });
      notify('Order cancelled.');
      onNavigate('/app/orders');
    } catch (error) { notify(error.message, 'error'); }
  };
  const deleteOrder = async () => {
    if (!window.confirm('Permanently delete this order and its related records?')) return;
    try {
      await api(`/api/orders/${idOf(order)}`, { method: 'DELETE', token });
      notify('Order deleted.');
      onNavigate('/app/orders');
    } catch (error) { notify(error.message, 'error'); }
  };
  if (!order) return <EmptyState icon={Package} title="Order not found" text="This order may no longer be available to your account." />;
  return <div className="details-layout"><div className="details-main"><section className="panel detail-order-head"><button className="back-link" onClick={() => history.back()}><ArrowLeft size={15} /> Back to orders</button><div className="detail-order-top"><div><span className="eyebrow">ORDER REFERENCE</span><h2>{order.orderNumber || idOf(order)}</h2><span className="muted-text">Placed {shortDate(order.createdAt)}</span></div><StatusBadge status={order.status} /></div><div className="progress-track">{STATUSES.filter((status) => status !== 'Cancelled').map((status, index) => <div className={`progress-step ${STATUSES.indexOf(order.status) >= index ? 'progress-step-done' : ''}`} key={status}><span>{STATUSES.indexOf(order.status) > index ? <Check size={13} /> : index + 1}</span><small>{status}</small></div>)}</div></section>
      <section className="panel"><PanelHeading title="Garments & services" subtitle="Itemized order details" /><div className="detail-items">{items.map((item, index) => { const price = item.garmentPrice || item.price || {}; const service = price.service || {}; return <div className="detail-item" key={idOf(item) || index}><span className="garment-thumb"><Shirt size={18} /></span><div className="detail-item-name"><strong>{price.garmentName || item.garmentName || 'Garment'}</strong><small>{service.serviceName || item.serviceName || 'Laundry service'}</small></div><span className="detail-item-qty">× {item.quantity || 1}</span><span className="detail-item-unit">{money(item.unitPrice || price.price)}</span></div>; })}</div><div className="detail-total-row"><span>Order total</span><strong>{money(order.totalAmount)}</strong></div></section>
      <section className="panel"><PanelHeading title="Pickup & delivery" subtitle="Collection details" /><div className="address-card"><span className="address-icon"><Truck size={18} /></span><div><strong>Pickup address</strong><p>{order.pickupAddress || 'No address available'}</p><small>{order.pickupTime ? shortDate(order.pickupTime) : order.pickupSlot?.slotDate ? `${shortDate(order.pickupSlot.slotDate)} · ${order.pickupSlot.startTime || ''}–${order.pickupSlot.endTime || ''}` : 'Pickup time to be confirmed'}</small></div></div>{delivery && <div className="delivery-info-row"><span className="address-icon address-icon-mint"><PackageCheck size={18} /></span><div><strong>Delivery progress</strong><p>{String(delivery.status || 'pending').replaceAll('_', ' ')}</p><small>{delivery.deliveryStaff?.name ? `Assigned to ${delivery.deliveryStaff.name}` : 'A delivery partner will be assigned'}</small></div></div>}</section>
    </div><aside className="details-aside"><section className="panel order-summary"><span className="eyebrow">ORDER SUMMARY</span><h3>Everything in<br />one tidy place.</h3><div className="summary-line"><span>Items</span><strong>{items.length}</strong></div><div className="summary-line"><span>Order status</span><StatusBadge status={order.status} /></div><div className="summary-line"><span>Payment</span><strong className="muted-text">Not tracked online</strong></div><button className="button button-primary button-full" onClick={downloadInvoice}><Download size={16} /> Download invoice</button>{role === 'customer' && order.status === 'Pending' && <button className="button button-danger button-full" onClick={cancelOrder}>Cancel pending order</button>}{role === 'admin' && <button className="button button-danger button-full" onClick={deleteOrder}>Delete order</button>}<p className="summary-note"><CircleHelp size={14} /> Payment status is not part of the current online service.</p></section><section className="need-help-card"><span><CircleHelp size={18} /></span><strong>Need help with this order?</strong><p>Reach our team and share your order reference.</p>{SUPPORT_EMAIL ? <a href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(`Help with ${order.orderNumber || idOf(order)}`)}`}>Contact support <ArrowRight size={14} /></a> : <span className="contact-unconfigured">Support contact not configured</span>}</section></aside></div>;
}

function NewOrder({ prices, slots, users, token, role, notify, onNavigate }) {
  const [slot, setSlot] = useState('');
  const [selectedDate, setSelectedDate] = useState('');
  const [address, setAddress] = useState('');
  const [lines, setLines] = useState([{ category: '', garmentPrice: '', quantity: 1 }]);
  const [busy, setBusy] = useState(false);
  const [customer, setCustomer] = useState('');
  const availableSlots = slots.filter((item) => {
    if (item.isActive === false || Number(item.remainingCapacity ?? item.capacity) < 1) return false;
    const start = new Date(`${dateKey(item.slotDate)}T${item.startTime}:00+05:30`);
    return !Number.isNaN(start.getTime()) && start > new Date();
  });
  const availableDates = [...new Set(availableSlots.map((item) => dateKey(item.slotDate)))];
  const dateSlots = availableSlots.filter((item) => dateKey(item.slotDate) === selectedDate);
  const categories = [...new Set(prices.map(categoryOf))].sort();
  useEffect(() => {
    if (!availableDates.includes(selectedDate)) {
      setSelectedDate(availableDates[0] || '');
    }
  }, [availableDates, selectedDate]);
  useEffect(() => {
    if (!dateSlots.some((item) => idOf(item) === slot)) setSlot('');
  }, [dateSlots, slot]);
  const addLine = () => setLines((current) => [...current, { category: '', garmentPrice: '', quantity: 1 }]);
  const updateLine = (index, key, value) => setLines((current) => current.map((line, itemIndex) => itemIndex === index ? { ...line, [key]: value } : line));
  const removeLine = (index) => setLines((current) => current.length > 1 ? current.filter((_, itemIndex) => itemIndex !== index) : current);
  const subtotal = lines.reduce((sum, line) => sum + Number(prices.find((price) => idOf(price) === line.garmentPrice)?.price || 0) * Number(line.quantity || 0), 0);
  const submit = async (event) => {
    event.preventDefault();
    if (lines.some((line) => !line.garmentPrice || Number(line.quantity) < 1)) return notify('Choose a garment and positive quantity for each item.', 'error');
    if (new Set(lines.map((line) => line.garmentPrice)).size !== lines.length) return notify('Each garment/service can only appear once. Adjust its quantity instead.', 'error');
    if (!dateSlots.some((item) => idOf(item) === slot)) return notify('Choose an available pickup date and time.', 'error');
    setBusy(true);
    try {
      const body = { pickupSlot: slot, pickupAddress: address.trim(), items: lines.map(({ garmentPrice, quantity }) => ({ garmentPrice, quantity: Number(quantity) })) };
      if (role === 'admin') body.customer = customer;
      const response = await api('/api/orders', { method: 'POST', token, body });
      notify('Your order has been placed.');
      onNavigate(`/app/orders?id=${idOf(response.data?.order || response.data)}`);
    } catch (error) { notify(error.message, 'error'); }
    finally { setBusy(false); }
  };
  const customersNeeded = role === 'admin' && !customer;
  return <div className="order-form-layout"><form className="panel order-form" onSubmit={submit}>
    <PanelHeading title="Build your order" subtitle="Choose your care, pickup time, and address." />
    {role === 'admin' && <label className="field-label">Customer account<select className="form-control" value={customer} onChange={(event) => setCustomer(event.target.value)} required><option value="">Select a customer</option>{users.filter((entry) => entry.role === 'customer').map((entry) => <option key={idOf(entry)} value={idOf(entry)}>{entry.name} · {entry.email}</option>)}</select></label>}
    <div className="order-form-section"><div className="form-section-heading"><span>01</span><div><h3>What needs care?</h3><p>Choose a garment and service. Prices come from the live catalog.</p></div></div>
      {prices.length === 0 ? <div className="inline-alert">No active garment prices are available yet. Please contact the laundry team.</div> : lines.map((line, index) => {
        const categoryPrices = prices.filter((price) => categoryOf(price) === line.category);
        const selectedPrice = prices.find((price) => idOf(price) === line.garmentPrice);
        return <div className="order-line" key={index}>
          <label className="field-label">Category<select className="form-control" value={line.category} onChange={(event) => { updateLine(index, 'category', event.target.value); updateLine(index, 'garmentPrice', ''); }} required><option value="">Choose a category</option>{categories.map((category) => <option key={category} value={category}>{category}</option>)}</select></label>
          <label className="field-label">Garment & service<select className="form-control" value={line.garmentPrice} onChange={(event) => updateLine(index, 'garmentPrice', event.target.value)} required disabled={!line.category}><option value="">Choose a garment type</option>{categoryPrices.map((price) => <option key={idOf(price)} value={idOf(price)}>{price.garmentName} · {price.service?.serviceName || 'Service'} — {money(price.price)}</option>)}</select>{selectedPrice && <small className="form-hint">{money(selectedPrice.price)} per item</small>}</label>
          <label className="field-label quantity-label">Qty<input className="form-control" min="1" step="1" type="number" value={line.quantity} onChange={(event) => updateLine(index, 'quantity', event.target.value)} required /></label>
          <button type="button" className="remove-line" onClick={() => removeLine(index)} aria-label="Remove item" disabled={lines.length === 1}><X size={16} /></button>
        </div>;
      })}
      {prices.length > 0 && <button type="button" className="add-line-button" onClick={addLine}><Plus size={15} /> Add another garment</button>}
    </div>
    <div className="order-form-section"><div className="form-section-heading"><span>02</span><div><h3>Choose a pickup window</h3><p>Select an available date and time that works for you.</p></div></div>
      {availableDates.length > 0 ? <>
        <label className="field-label">Pickup date <small className="form-hint">Times are shown in India Standard Time (IST).</small><select className="form-control" value={selectedDate} onChange={(event) => { setSelectedDate(event.target.value); setSlot(''); }} required><option value="">Choose a date</option>{availableDates.map((date) => <option value={date} key={date}>{shortDate(date)}</option>)}</select></label>
        <div className="slot-picker">{dateSlots.map((pickupSlot) => <label className={`slot-option ${slot === idOf(pickupSlot) ? 'slot-selected' : ''}`} key={idOf(pickupSlot)}><input type="radio" name="pickupSlot" value={idOf(pickupSlot)} checked={slot === idOf(pickupSlot)} onChange={() => setSlot(idOf(pickupSlot))} required /><CalendarDays size={17} /><span><strong>{pickupSlot.startTime}–{pickupSlot.endTime}</strong><small>{pickupSlot.remainingCapacity ?? pickupSlot.capacity} pickups available</small></span><span className="slot-radio" /></label>)}</div>
      </> : <div className="empty-inline">No future pickup dates or times are available right now. Please try again later.</div>}
    </div>
    <div className="order-form-section"><div className="form-section-heading"><span>03</span><div><h3>Where should we meet you?</h3><p>Enter the pickup address for this order.</p></div></div><label className="field-label">Pickup address<textarea className="form-control textarea-control" rows="3" value={address} onChange={(event) => setAddress(event.target.value)} required minLength="5" placeholder="House / apartment, street, area, city, postal code" /></label></div>
    <div className="form-action-row"><Link className="text-action" to="/app">Cancel</Link><button type="submit" className="button button-primary" disabled={busy || !prices.length || !availableSlots.length || !slot || customersNeeded}>{busy ? <LoaderCircle className="spin" size={17} /> : <Check size={16} />} {busy ? 'Placing order…' : 'Place order'}</button></div>
  </form><aside className="order-aside"><section className="panel order-summary"><span className="eyebrow">YOUR ESTIMATE</span><h3>A little care goes<br />a long way.</h3>{lines.map((line, index) => { const price = prices.find((item) => idOf(item) === line.garmentPrice); return price ? <div className="summary-line" key={index}><span>{price.garmentName} · {price.service?.serviceName} × {line.quantity}</span><strong>{money(Number(price.price) * Number(line.quantity))}</strong></div> : null; })}<div className="summary-line summary-total"><span>Estimated total</span><strong>{money(subtotal)}</strong></div><p className="summary-note"><ShieldCheck size={14} /> Final total is calculated and validated by the server using current catalog prices.</p></section></aside></div>;
}

function ResourceManager({ title, description, items, columns, fields, token, endpoint, notify, refresh, emptyText }) {
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({});
  const [saving, setSaving] = useState(false);
  const start = (item = null) => {
    setEditing(item || {});
    const next = {};
    fields.forEach((field) => {
      let value = item?.[field.name] ?? field.default ?? (field.type === 'checkbox' ? false : '');
      if (field.name === 'role' && value === 'delivery_staff') value = 'delivery';
      if (field.type === 'date' && value) value = String(value).slice(0, 10);
      if (field.type === 'time' && value) value = String(value).slice(0, 5);
      next[field.name] = value;
    });
    setForm(next);
  };
  const close = () => { setEditing(null); setForm({}); };
  const save = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      const body = {};
      fields.forEach((field) => {
        const value = form[field.name];
        if (field.type === 'number') body[field.name] = Number(value);
        else if (field.type === 'checkbox') body[field.name] = Boolean(value);
        else if ((field.name === 'password' || field.optionalOnEdit) && !value && idOf(editing)) return;
        else body[field.name] = value;
      });
      const id = idOf(editing);
      await api(id ? `${endpoint}/${id}` : endpoint, { method: id ? 'PUT' : 'POST', token, body });
      notify(`${title.replace(/s$/, '')} ${id ? 'updated' : 'added'} successfully.`);
      close();
      refresh();
    } catch (error) { notify(error.message, 'error'); }
    finally { setSaving(false); }
  };
  const remove = async (item) => {
    if (!window.confirm(`Delete this ${title.toLowerCase().replace(/s$/, '')}? This action cannot be undone.`)) return;
    try {
      await api(`${endpoint}/${idOf(item)}`, { method: 'DELETE', token });
      notify('Record deleted.');
      refresh();
    } catch (error) { notify(error.message, 'error'); }
  };
  const setValue = (name, value) => setForm((current) => ({ ...current, [name]: value }));
  return <>
    <section className="panel table-panel"><div className="resource-toolbar"><div><h2>{title}</h2><p>{description}</p></div><button className="button button-primary" onClick={() => start()}><Plus size={16} /> Add new</button></div>
      {items.length ? <div className="table-scroll"><table className="data-table"><thead><tr>{columns.map((column) => <th key={column.label}>{column.label}</th>)}<th>Actions</th></tr></thead><tbody>{items.map((item) => <tr key={idOf(item)}>{columns.map((column) => <td key={column.label}>{column.render ? column.render(item) : item[column.key] || '—'}</td>)}<td><div className="row-actions"><button className="table-open" onClick={() => start(item)} aria-label="Edit"><Settings2 size={15} /></button><button className="table-open table-delete" onClick={() => remove(item)} aria-label="Delete"><X size={15} /></button></div></td></tr>)}</tbody></table></div> : <EmptyTable text={emptyText} action={<button className="button button-outline button-small" onClick={() => start()}><Plus size={14} /> Add the first record</button>} />}
    </section>
    {editing !== null && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) close(); }}><form className="modal-card" onSubmit={save}><div className="modal-heading"><div><span className="eyebrow">{idOf(editing) ? 'EDIT RECORD' : 'NEW RECORD'}</span><h2>{idOf(editing) ? 'Update' : 'Add'} {title.replace(/s$/, '').toLowerCase()}</h2></div><button type="button" className="icon-button" onClick={close} aria-label="Close"><X size={18} /></button></div><div className="modal-fields">{fields.map((field) => <label className={`field-label ${field.type === 'checkbox' ? 'checkbox-field' : ''}`} key={field.name}>{field.type === 'checkbox' ? <><input type="checkbox" checked={Boolean(form[field.name])} onChange={(event) => setValue(field.name, event.target.checked)} /> {field.label}</> : <>{field.label}{field.type === 'select' ? <select className="form-control" value={form[field.name]} onChange={(event) => setValue(field.name, event.target.value)} required={field.required !== false}><option value="">Choose…</option>{field.options?.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select> : <input className="form-control" type={field.type || 'text'} value={form[field.name]} onChange={(event) => setValue(field.name, event.target.value)} required={field.required !== false && !(field.name === 'password' && idOf(editing))} min={field.min} minLength={field.minLength} placeholder={field.placeholder} />}</>}</label>)}</div><div className="modal-actions"><button type="button" className="button button-quiet" onClick={close}>Cancel</button><button className="button button-primary" disabled={saving}>{saving ? <LoaderCircle className="spin" size={16} /> : <Check size={15} />}{saving ? 'Saving…' : 'Save changes'}</button></div></form></div>}
  </>;
}

function UsersPage({ users, token, notify, refresh }) {
  const fields = [
    { name: 'name', label: 'Full name', required: true },
    { name: 'email', label: 'Email address', type: 'email', required: true },
    { name: 'phone', label: 'Phone number', type: 'tel', required: true, optionalOnEdit: true },
    { name: 'password', label: 'Password', type: 'password', minLength: 8, required: true, placeholder: 'Only enter to set or reset' },
    { name: 'role', label: 'Account role', type: 'select', required: true, default: 'customer', options: [{ value: 'customer', label: 'Customer' }, { value: 'delivery', label: 'Delivery staff' }, { value: 'admin', label: 'Administrator' }] },
    { name: 'isActive', label: 'Account is active', type: 'checkbox', default: true, required: false }
  ];
  return <ResourceManager title="Staff management & accounts" description="Create and manage delivery staff, customers, and account access. Deactivate accounts to revoke access without deleting their history." items={users} endpoint="/api/users" token={token} notify={notify} refresh={refresh} emptyText="No user accounts were returned." fields={fields} columns={[{ label: 'Person', render: (item) => <div className="table-person"><span className="mini-avatar">{item.name?.charAt(0)?.toUpperCase() || 'U'}</span><span>{item.name}</span></div> }, { label: 'Email', key: 'email' }, { label: 'Phone', key: 'phone' }, { label: 'Role', render: (item) => <span className="role-pill">{roleName(item.role)}</span> }, { label: 'Status', render: (item) => <StatusBadge status={item.isActive === false ? 'Inactive' : 'Active'} /> }, { label: 'Joined', render: (item) => shortDate(item.createdAt || item.created_at) }]} />;
}

function ServicesPage({ services, token, notify, refresh }) {
  return <ResourceManager title="Service catalog" description="These active services are displayed to customers when they book." items={services} endpoint="/api/services" token={token} notify={notify} refresh={refresh} emptyText="No active services found. Add a service to make it available." fields={[{ name: 'serviceName', label: 'Service name' }, { name: 'description', label: 'Description', required: false }, { name: 'isActive', label: 'Service is active', type: 'checkbox', default: true, required: false }]} columns={[{ label: 'Service', render: (item) => <strong>{item.serviceName}</strong> }, { label: 'Description', key: 'description' }, { label: 'Availability', render: (item) => <StatusBadge status={item.isActive === false ? 'Inactive' : 'Active'} /> }]} />;
}

function PricesPage({ prices, services, token, notify, refresh }) {
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({});
  const [saving, setSaving] = useState(false);
  const serviceOptions = services.map((service) => ({ value: idOf(service), label: service.serviceName }));
  const start = (item = null) => { setEditing(item || {}); setForm({ category: categoryOf(item || {}), garmentName: item?.garmentName || '', service: refId(item?.service), price: item?.price ?? '', isActive: item?.isActive !== false }); };
  const save = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      const body = { category: form.category.trim(), garmentName: form.garmentName.trim(), service: form.service, price: Number(form.price), isActive: form.isActive };
      await api(editing?._id ? `/api/garment-prices/${idOf(editing)}` : '/api/garment-prices', { method: editing?._id ? 'PUT' : 'POST', token, body });
      notify(`Garment price ${editing?._id ? 'updated' : 'added'}.`);
      setEditing(null);
      refresh();
    } catch (error) { notify(error.message, 'error'); }
    finally { setSaving(false); }
  };
  const toggleActive = async (item) => {
    try {
      await api(`/api/garment-prices/${idOf(item)}`, {
        method: 'PUT',
        token,
        body: { isActive: item.isActive === false }
      });
      notify(`Garment price ${item.isActive === false ? 'activated' : 'deactivated'}.`);
      refresh();
    } catch (error) { notify(error.message, 'error'); }
  };
  const remove = async (item) => {
    if (!window.confirm(`Delete the ${item.garmentName} price?`)) return;
    try { await api(`/api/garment-prices/${idOf(item)}`, { method: 'DELETE', token }); notify('Price removed.'); refresh(); }
    catch (error) { notify(error.message, 'error'); }
  };
  return <>
    <section className="panel table-panel"><div className="resource-toolbar"><div><h2>Garment price list</h2><p>Prices are fetched live and used by the order calculator.</p></div><button className="button button-primary" onClick={() => start()}><Plus size={16} /> Add a price</button></div>
      {prices.length ? <div className="table-scroll"><table className="data-table"><thead><tr><th>Category</th><th>Garment</th><th>Service</th><th>Price / item</th><th>Status</th><th>Actions</th></tr></thead><tbody>{prices.map((item) => <tr key={idOf(item)}><td>{categoryOf(item)}</td><td><strong>{item.garmentName}</strong></td><td>{item.service?.serviceName || '—'}</td><td className="table-money">{money(item.price)}</td><td><StatusBadge status={item.isActive === false ? 'Inactive' : 'Active'} /></td><td><div className="row-actions"><button className="table-open" onClick={() => start(item)} aria-label="Edit price"><Settings2 size={15} /></button><button className="table-open" onClick={() => toggleActive(item)}>{item.isActive === false ? 'Activate' : 'Deactivate'}</button><button className="table-open table-delete" onClick={() => remove(item)} aria-label="Delete price"><X size={15} /></button></div></td></tr>)}</tbody></table></div> : <EmptyTable text="No garment prices found. Add prices so customers can build orders." />}</section>
    {editing !== null && <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setEditing(null); }}><form className="modal-card" onSubmit={save}><div className="modal-heading"><div><span className="eyebrow">{editing?._id ? 'EDIT PRICE' : 'NEW PRICE'}</span><h2>{editing?._id ? 'Update' : 'Add'} garment price</h2></div><button type="button" className="icon-button" onClick={() => setEditing(null)} aria-label="Close"><X size={18} /></button></div><label className="field-label">Garment category<input className="form-control" value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })} required /></label><label className="field-label">Garment type<input className="form-control" value={form.garmentName} onChange={(event) => setForm({ ...form, garmentName: event.target.value })} required /></label><label className="field-label">Service<select className="form-control" value={form.service} onChange={(event) => setForm({ ...form, service: event.target.value })} required><option value="">Choose a service</option>{serviceOptions.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}</select></label><label className="field-label">Price per item (₹)<input className="form-control" type="number" min="0" step="0.01" value={form.price} onChange={(event) => setForm({ ...form, price: event.target.value })} required /></label><label className="field-label checkbox-field"><input type="checkbox" checked={form.isActive} onChange={(event) => setForm({ ...form, isActive: event.target.checked })} /> Price is active and available for bookings</label><div className="modal-actions"><button className="button button-quiet" type="button" onClick={() => setEditing(null)}>Cancel</button><button className="button button-primary" disabled={saving}>{saving ? 'Saving…' : 'Save price'}</button></div></form></div>}
  </>;
}

function SlotsPage({ slots, token, notify, refresh }) {
  const fields = [
    { name: 'slotDate', label: 'Pickup date', type: 'date' },
    { name: 'startTime', label: 'Start time', type: 'time' },
    { name: 'endTime', label: 'End time', type: 'time' },
    { name: 'capacity', label: 'Pickup capacity', type: 'number', min: 1 },
    { name: 'isActive', label: 'Slot is active', type: 'checkbox', default: true, required: false }
  ];
  return <ResourceManager title="Pickup windows" description="Configure future pickup dates, times, capacity, and availability." items={[...slots].sort((a, b) => new Date(a.slotDate) - new Date(b.slotDate))} endpoint="/api/pickup-slots" token={token} notify={notify} refresh={refresh} emptyText="No pickup windows available. Add a future time slot." fields={fields} columns={[{ label: 'Date', render: (item) => shortDate(item.slotDate) }, { label: 'Window', render: (item) => `${item.startTime}–${item.endTime}` }, { label: 'Capacity', render: (item) => `${item.bookingCount || 0} / ${item.capacity}` }, { label: 'Availability', render: (item) => <StatusBadge status={item.isActive === false ? 'Inactive' : 'Active'} /> }]} />;
}

function DeliveriesPage({ deliveries, users, orders, token, role, notify, refresh }) {
  const staff = users.filter((entry) => isDeliveryRole(entry.role) && entry.isActive !== false);
  const availableOrders = orders.filter((order) => !deliveries.some((delivery) => refId(delivery.order) === idOf(order)));
  const [selectedOrder, setSelectedOrder] = useState('');
  const [selectedStaff, setSelectedStaff] = useState('');
  const [assigning, setAssigning] = useState(false);
  const assign = async (event) => {
    event.preventDefault();
    setAssigning(true);
    try {
      await api('/api/deliveries', { method: 'POST', token, body: { order: selectedOrder, deliveryStaff: selectedStaff || undefined } });
      notify('Delivery assignment created.');
      setSelectedOrder(''); setSelectedStaff('');
      refresh();
    } catch (error) { notify(error.message, 'error'); }
    finally { setAssigning(false); }
  };
  return <>
    {role === 'admin' && <form className="panel assignment-panel" onSubmit={assign}><div><span className="eyebrow">DISPATCH</span><h2>Assign a delivery</h2><p>Choose an order and a delivery partner.</p></div><label className="field-label">Order<select className="form-control" value={selectedOrder} onChange={(event) => setSelectedOrder(event.target.value)} required><option value="">Choose an order</option>{availableOrders.map((order) => <option value={idOf(order)} key={idOf(order)}>{order.orderNumber} · {order.customer?.name || 'Customer'}</option>)}</select></label><label className="field-label">Delivery staff<select className="form-control" value={selectedStaff} onChange={(event) => setSelectedStaff(event.target.value)}><option value="">Assign later</option>{staff.map((person) => <option value={idOf(person)} key={idOf(person)}>{person.name}</option>)}</select></label><button className="button button-primary" disabled={assigning || !availableOrders.length}>{assigning ? 'Assigning…' : <><Plus size={15} /> Create assignment</>}</button>{availableOrders.length === 0 && <small className="form-hint">All current orders already have a delivery record.</small>}</form>}
    <section className="panel table-panel"><PanelHeading title={role === 'admin' ? 'All deliveries' : 'My assigned deliveries'} subtitle={role === 'admin' ? 'Assign and track delivery progress.' : 'Only deliveries assigned to your account are shown.'} />{deliveries.length ? <DeliveriesTable deliveries={deliveries} role={role} token={token} notify={notify} refresh={refresh} /> : <EmptyTable text={role === 'admin' ? 'No delivery assignments yet.' : 'No deliveries have been assigned to you.'} />}</section>
  </>;
}

function DeliveriesTable({ deliveries, role, token, notify, refresh, users = [] }) {
  const [updating, setUpdating] = useState('');
  const [staffChoices, setStaffChoices] = useState({});
  const [statusChoices, setStatusChoices] = useState({});
  const updateStatus = async (delivery, status, deliveryStaff) => {
    setUpdating(idOf(delivery));
    try { await api(`/api/deliveries/${idOf(delivery)}`, { method: 'PUT', token, body: { status, ...(deliveryStaff ? { deliveryStaff } : {}) } }); notify('Delivery progress updated.'); refresh(); }
    catch (error) { notify(error.message, 'error'); }
    finally { setUpdating(''); }
  };
  const next = { pending: ['assigned'], assigned: ['picked_up', 'failed'], picked_up: ['in_transit', 'failed'], in_transit: ['delivered', 'failed'], failed: ['assigned'], delivered: [] };
  return <div className="table-scroll"><table className="data-table"><thead><tr><th>Order</th><th>Customer</th><th>Pickup window</th><th>Pickup address</th>{role === 'admin' && <th>Delivery partner</th>}<th>Progress</th>{(role === 'admin' || role === 'delivery') && <th>Update progress</th>}</tr></thead><tbody>{deliveries.map((delivery) => {
    const order = delivery.order || {
      orderNumber: delivery.order_number,
      status: delivery.order_status,
      customer: { name: delivery.customer_name, phone: delivery.customer_phone },
      pickupAddress: delivery.pickup_address,
      pickupSlot: delivery.slot_date ? {
        slotDate: delivery.slot_date,
        startTime: delivery.start_time,
        endTime: delivery.end_time
      } : null
    };
    const deliveryId = idOf(delivery);
    const statusOptions = (next[delivery.status] || []).filter((status) => status === 'failed' || status === 'assigned' || (status === 'picked_up' && order.status === 'Confirmed') || (status === 'in_transit' && order.status === 'Ready for Delivery') || (status === 'delivered' && order.status === 'Out for Delivery'));
    const selectedStatus = statusChoices[deliveryId] || statusOptions[0] || '';
    const needsStaff = role === 'admin' && ['pending', 'failed'].includes(delivery.status);
    const pickup = order.pickupSlot;
    const customerPhone = order.customer?.phone;
    return <tr key={deliveryId}><td><strong>{order.orderNumber || (typeof delivery.order === 'string' ? delivery.order.slice(-7) : '—')}</strong></td><td><div>{order.customer?.name || '—'}</div>{customerPhone && <a className="muted-text" href={`tel:${customerPhone}`}>{customerPhone}</a>}</td><td>{pickup?.slotDate ? `${shortDate(pickup.slotDate)} · ${pickup.startTime || ''}` : order.pickupTime ? shortDate(order.pickupTime) : '—'}</td><td className="address-cell">{order.pickupAddress || '—'}</td>{role === 'admin' && <td>{delivery.deliveryStaff?.name || delivery.delivery_staff_name || 'Unassigned'}</td>}<td><StatusBadge status={String(delivery.status || 'pending').replaceAll('_', ' ')} /></td><td>{needsStaff ? <div className="delivery-action-controls"><select className="table-select" value={staffChoices[deliveryId] || refId(delivery.deliveryStaff)} onChange={(event) => setStaffChoices((current) => ({ ...current, [deliveryId]: event.target.value }))} aria-label="Choose delivery staff"><option value="">Choose staff</option>{users.filter((person) => isDeliveryRole(person.role) && person.isActive !== false).map((person) => <option key={idOf(person)} value={idOf(person)}>{person.name}</option>)}</select><button className="button button-primary button-small" disabled={!(staffChoices[deliveryId] || refId(delivery.deliveryStaff)) || updating === deliveryId} onClick={() => updateStatus(delivery, 'assigned', staffChoices[deliveryId] || refId(delivery.deliveryStaff))}>{updating === deliveryId ? 'Saving…' : delivery.status === 'failed' ? 'Reassign' : 'Assign'}</button></div> : statusOptions.length ? <select className="table-select" disabled={updating === deliveryId} value={selectedStatus} onChange={(event) => { setStatusChoices((current) => ({ ...current, [deliveryId]: event.target.value })); updateStatus(delivery, event.target.value); }} aria-label="Update delivery status">{statusOptions.map((status) => <option key={status} value={status}>{status.replaceAll('_', ' ')}</option>)}</select> : <span className="muted-text">{delivery.status === 'assigned' && order.status !== 'Confirmed' ? 'Waiting for order confirmation' : delivery.status === 'picked_up' && order.status !== 'Ready for Delivery' ? 'Waiting for processing' : delivery.status === 'in_transit' && order.status !== 'Out for Delivery' ? 'Waiting for dispatch' : 'No further updates'}</span>}</td></tr>;
  })}</tbody></table></div>;
}

function ReportsPage({ orders, items, users, token }) {
  const [workloadDate, setWorkloadDate] = useState(
    new Date(Date.now() + 19800000).toISOString().slice(0, 10)
  );
  const [workload, setWorkload] = useState(null);
  const [workloadError, setWorkloadError] = useState('');
  const [workloadBusy, setWorkloadBusy] = useState(true);
  useEffect(() => {
    let active = true;
    setWorkloadBusy(true);
    setWorkloadError('');
    api(`/api/reports/daily-workload?date=${encodeURIComponent(workloadDate)}`, { token })
      .then((response) => {
        if (active) setWorkload(unwrap(response));
      })
      .catch((error) => {
        if (active) {
          setWorkload(null);
          setWorkloadError(error.message);
        }
      })
      .finally(() => {
        if (active) setWorkloadBusy(false);
      });
    return () => { active = false; };
  }, [token, workloadDate]);

  const monthRows = getMonthlyCounts(orders, 6);
  const maxCount = Math.max(1, ...monthRows.map((row) => row.count));
  const serviceTotals = new Map();
  items.forEach((item) => { const name = item.garmentPrice?.service?.serviceName || item.service?.serviceName || 'Other'; serviceTotals.set(name, (serviceTotals.get(name) || 0) + Number(item.quantity || 0)); });
  const services = [...serviceTotals.entries()].sort((a, b) => b[1] - a[1]);
  const delivered = orders.filter((order) => order.status === 'Delivered');
  const active = orders.filter((order) => !['Delivered', 'Cancelled'].includes(order.status));
  const orderValue = orders.reduce((sum, order) => sum + Number(order.totalAmount || 0), 0);
  return <>
    <div className="report-intro"><div><span className="eyebrow">OPERATIONAL SNAPSHOT</span><h2>See the bigger picture.</h2><p>Insights calculated from live orders, order items, and user records.</p></div><span className="live-data-tag"><i /> LIVE DATA</span></div>
    <div className="stat-grid"><StatCard label="Total orders" value={orders.length} icon={ClipboardList} tone="blue" note="All returned orders" /><StatCard label="Pending & active" value={active.length} icon={Activity} tone="amber" note="Not delivered or cancelled" /><StatCard label="Completed orders" value={delivered.length} icon={CheckCircle2} tone="green" note="Marked delivered" /><StatCard label="Order value" value={money(orderValue)} icon={BadgeIndianRupee} tone="violet" note="Not payment revenue" /></div>
    <div className="dashboard-grid report-grid"><section className="panel"><PanelHeading title="Orders by month" subtitle="Based on the order created date" /><div className="monthly-chart">{monthRows.map((row) => <div className="month-row" key={row.label}><span>{row.label}</span><div><i style={{ width: `${(row.count / maxCount) * 100}%` }} /></div><strong>{row.count}</strong></div>)}</div></section><section className="panel"><PanelHeading title="Popular services" subtitle="Garment quantities grouped by service" />{services.length ? <div className="service-ranking">{services.slice(0, 6).map(([name, count], index) => <div className="ranking-row" key={name}><span className="ranking-number">{String(index + 1).padStart(2, '0')}</span><div><strong>{name}</strong><div className="ranking-meter"><i style={{ width: `${Math.max(6, (count / services[0][1]) * 100)}%` }} /></div></div><span className="ranking-count">{count}<small> items</small></span></div>)}</div> : <EmptyTable text="Service mix appears after orders include garment items." />}</section></div>
    <section className="panel table-panel"><PanelHeading title="Washing-unit workload" subtitle="Live quantities for orders scheduled on the selected pickup day" action={<label className="field-label">Pickup day<input className="form-control" type="date" value={workloadDate} onChange={(event) => setWorkloadDate(event.target.value)} aria-label="Workload pickup day" /></label>} />{workloadBusy ? <div className="content-loading"><span className="spinner spinner-blue" /><span>Loading workload…</span></div> : workloadError ? <div className="error-banner"><span>!</span><div><strong>Couldn’t load workload</strong><p>{workloadError}</p></div></div> : workload?.summary?.length ? <div className="table-scroll"><table className="data-table"><thead><tr><th>Service type</th><th>Total garments</th></tr></thead><tbody>{workload.summary.map((row) => <tr key={row.service}><td>{row.service}</td><td>{row.totalGarments}</td></tr>)}</tbody></table></div> : <EmptyTable text={`No active orders or garment workload is scheduled for ${workloadDate}.`} />}</section>
    <section className="panel table-panel"><PanelHeading title="Team overview" subtitle="Current account counts from the user directory" /><div className="team-stats"><div><span className="quick-icon"><Users size={17} /></span><small>Customers</small><strong>{users.filter((user) => user.role === 'customer').length}</strong></div>    <div><span className="quick-icon quick-icon-lilac"><Truck size={17} /></span><small>Delivery staff</small><strong>{users.filter((user) => isDeliveryRole(user.role)).length}</strong></div><div><span className="quick-icon quick-icon-mint"><ShieldCheck size={17} /></span><small>Administrators</small><strong>{users.filter((user) => user.role === 'admin').length}</strong></div></div></section>
    <div className="dashboard-note"><CircleHelp size={15} /> The API does not track payments. “Order value” sums saved order totals and must not be interpreted as paid revenue. Results reflect records returned by existing resource APIs.</div>
  </>;
}

function ProfilePage({ user, onNavigate, updateProfile, notify }) {
  const [name, setName] = useState(user?.name || '');
  const [email, setEmail] = useState(user?.email || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    setName(user?.name || '');
    setEmail(user?.email || '');
    setPhone(user?.phone || '');
  }, [user?.id, user?.name, user?.email, user?.phone]);

  const save = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      await updateProfile({
        name,
        email,
        ...(phone.trim() ? { phone: phone.trim() } : {})
      });
      notify('Profile updated.');
    } catch (updateError) {
      setError(updateError.message);
    } finally {
      setSaving(false);
    }
  };

  return <div className="profile-layout"><section className="panel profile-card"><div className="profile-large-avatar">{user?.name?.charAt(0)?.toUpperCase() || 'U'}</div><span className="eyebrow">ACCOUNT PROFILE</span><h2>{user?.name}</h2><p>{user?.email}</p><span className="role-pill">{roleName(user?.role)}</span><form className="profile-edit-form" onSubmit={save}><label className="field-label">Name<input className="form-control" autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} required /></label><label className="field-label">Email<input className="form-control" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required /></label><label className="field-label">Phone<input className="form-control" type="tel" autoComplete="tel" value={phone} onChange={(event) => setPhone(event.target.value)} /></label>{error && <p className="form-error" role="alert">{error}</p>}<button className="button button-primary button-full" type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save profile'}</button></form><div className="profile-detail-list"><div><span>Account type</span><strong>{roleName(user?.role)}</strong></div><div><span>Account ID</span><strong>{user?.id || user?._id || '—'}</strong></div><div><span>Member since</span><strong>{shortDate(user?.createdAt || user?.created_at)}</strong></div></div><button className="button button-outline button-full" onClick={() => onNavigate('/app')}>Back to dashboard <ArrowRight size={15} /></button></section><section className="profile-side-note"><span><ShieldCheck size={19} /></span><h3>Your account, protected.</h3><p>Your session is secured by a signed access token. You can update your name, email, and contact phone here; role and credentials remain restricted.</p></section></div>;
}

function getDailyCounts(orders, days) {
  const results = [];
  for (let index = days - 1; index >= 0; index -= 1) {
    const date = new Date();
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() - index);
    const key = date.toDateString();
    results.push({ label: new Intl.DateTimeFormat('en-IN', { weekday: 'short' }).format(date), count: orders.filter((order) => new Date(order.createdAt).toDateString() === key).length });
  }
  return results;
}

function getMonthlyCounts(orders, months) {
  const result = [];
  const now = new Date();
  for (let index = months - 1; index >= 0; index -= 1) {
    const date = new Date(now.getFullYear(), now.getMonth() - index, 1);
    const count = orders.filter((order) => {
      const created = new Date(order.createdAt);
      return created.getMonth() === date.getMonth() && created.getFullYear() === date.getFullYear();
    }).length;
    result.push({ label: new Intl.DateTimeFormat('en-IN', { month: 'short' }).format(date), count });
  }
  return result;
}
