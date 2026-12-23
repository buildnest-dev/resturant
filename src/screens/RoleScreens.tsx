import { LiveCashierControls } from './LivePay';
import { DeliveryEntry, PaidToday } from './LiveCashierExtras';
import { LiveManagerScreen } from './LiveManager';
import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  AlertTriangle,
  Award,
  BarChart3,
  ChefHat,
  Clock,
  Cloud,
  ExternalLink,
  LogIn,
  LogOut,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  Send,
  UserCheck,
  Users,
  Volume2,
  VolumeX,
  XCircle,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import {
  Category,
  OrderStatus,
  fmt,
  getDefaultQrBaseOrigin,
  orderTotal,
  useRestaurant,
} from '../lib/store';
import { playKitchenChime } from '../lib/sound';
import { VegBadge } from '../components/VegBadge';
import { DishPhoto } from '../components/DishPhoto';

const Plate: React.FC<{ menuItemId?: string; name?: string }> = ({ menuItemId, name = '' }) => {
  const { menu } = useRestaurant();
  const dish = menu.find((m) => m.id === menuItemId || m.name === name);
  return <DishPhoto src={dish?.image} alt={name} category={dish?.category} rounded="rounded-full" className="w-14 h-14 shrink-0 overflow-hidden [&_span]:hidden [&_svg]:mb-0" />;
};

/* ---------------- STAFF SCREEN (Floor & Requests, NO payment actions) ---------------- */
export const StaffScreen: React.FC = () => {
  const {
    tables,
    menu,
    orders,
    requests,
    tableRequests,
    messages,
    carts,
    addToCart,
    placeOrder,
    setOrderStatus,
    resolveRequest,
    sendMessage,
    seatTable,
    allocateRequestToTable,
    cancelTableRequest,
    closeAndResetTable,
    openTableByQrInput,
  } = useRestaurant();

  const [selectedTable, setSelectedTable] = useState<number>(1);
  const [tab, setTab] = useState<'floor' | 'requests' | 'messages'>('floor');
  const [reply, setReply] = useState('');
  const [walkInName, setWalkInName] = useState('');
  const [walkInParty, setWalkInParty] = useState<number>(2);
  const [allocPickByReq, setAllocPickByReq] = useState<Record<string, number>>({});

  const tableCart = carts[selectedTable] ?? [];
  const tableMessages = messages.filter((m) => m.tableNumber === selectedTable);
  const readyOrders = orders.filter((o) => o.status === 'ready');
  const waitingRequests = tableRequests.filter((r) => r.status === 'waiting');
  const openTables = tables.filter((t) => !t.occupied);
  const currentTableState = tables.find((t) => t.number === selectedTable) ?? tables[0];
  const selectedTableHasOrders = orders.some(
    (o) => o.tableNumber === selectedTable && o.status !== 'declined'
  );

  const suggestTableFor = (partySize: number): number | null => {
    const exact = openTables
      .filter((t) => t.seats >= partySize)
      .sort((a, b) => a.seats - b.seats || a.number - b.number);
    return exact[0]?.number ?? openTables[0]?.number ?? null;
  };

  return (
    <div className="bg-white text-[#231a26] min-h-[calc(100vh-64px)] px-4 sm:px-6 lg:px-10 py-8">
      <div className="max-w-[1240px] mx-auto">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-[#4b1d52]/12">
          <div>
            <h1 className="font-display text-3xl font-semibold">Staff floor console</h1>
            <p className="text-sm text-[#75697a]">
              Take table orders, serve ready dishes, and respond to guest requests
            </p>
          </div>
          <div className="flex items-center gap-2">
            {(['floor', 'requests', 'messages'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t)}
                className={`px-4 py-2 rounded-full text-xs font-semibold capitalize cursor-pointer transition-colors inline-flex items-center gap-1.5 ${
                  tab === t
                    ? 'bg-[#4b1d52] text-white'
                    : 'bg-[#f4eef5] border border-[#4b1d52]/15 text-[#231a26]'
                }`}
              >
                <span>{t}</span>
                {t === 'floor' && waitingRequests.length > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full text-[10px] font-mono-nums font-bold bg-[#4b1d52] text-white">
                    {waitingRequests.length}
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>

        {tab === 'floor' && (
          <div className="mt-6 grid grid-cols-1 lg:grid-cols-3 gap-8 items-start">
            {/* Tables Drawn With Chairs + Pending Allocation Queue */}
            <div className="lg:col-span-2 space-y-6">
              {(readyOrders.length > 0 || requests.some((r) => r.status !== 'resolved')) && (
                <div>
                  <h2 className="text-xl font-bold mb-2">To do</h2>
                  <ul className="space-y-2">
                    {readyOrders.map((o) => (
                      <li key={o.id} className="flex items-center gap-3 bg-[#f4eef5] rounded-[26px] p-2 pr-3">
                        <Plate menuItemId={o.items[0]?.menuItemId} name={o.items[0]?.name} />
                        <div className="flex-1 min-w-0">
                          <p className="font-bold text-sm">{o.label ?? `Table ${o.tableNumber}`} is ready</p>
                          <p className="text-xs text-[#75697a]">{o.items.map((i) => `${i.quantity}× ${i.name}`).join(', ')}</p>
                        </div>
                        <button type="button" onClick={() => setOrderStatus(o.id, 'served')} className="px-4 py-2 rounded-full bg-[#17804f] text-white text-sm font-bold whitespace-nowrap cursor-pointer">Mark served</button>
                      </li>
                    ))}
                    {requests.filter((r) => r.status !== 'resolved').map((r) => (
                      <li key={r.id} className="flex items-center gap-3 bg-[#f4eef5] rounded-[26px] p-2 pr-3">
                        <span className="w-14 h-14 rounded-full bg-[#f0a500] flex items-center justify-center text-xl font-extrabold shrink-0">{r.tableNumber}</span>
                        <p className="flex-1 min-w-0 font-bold text-sm">Table {r.tableNumber}: {r.label}</p>
                        <button type="button" onClick={() => resolveRequest(r.id, 'resolved')} className="px-4 py-2 rounded-full bg-[#4b1d52] text-white text-sm font-bold cursor-pointer">Done</button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {waitingRequests.length > 0 && (
                <div className="bg-white border-2 border-[#f0a500] rounded-2xl p-5 shadow-sm">
                  <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#4b1d52]/10">
                    <h2 className="font-display text-xl font-semibold flex items-center gap-2">
                      <Users className="w-5 h-5 text-[#f0a500]" />
                      <span>Guests waiting for table allocation</span>
                    </h2>
                    <span className="text-xs font-mono-nums font-bold px-2.5 py-0.5 rounded-full bg-[#f0a500]/25 text-[#4b1d52]">
                      {waitingRequests.length} waiting
                    </span>
                  </div>
                  <div className="mt-3 divide-y divide-[#4b1d52]/10">
                    {waitingRequests.map((req) => {
                      const fallbackTable = suggestTableFor(req.partySize);
                      const pickedTable = allocPickByReq[req.id] ?? fallbackTable ?? tables[0]?.number ?? 1;
                      const minsAgo = Math.max(0, Math.round((Date.now() - req.createdAt) / 60000));
                      return (
                        <div
                          key={req.id}
                          className="py-3 flex flex-wrap items-center justify-between gap-3"
                        >
                          <div>
                            <p className="text-sm font-semibold">
                              {req.guestName} · Party of {req.partySize}
                            </p>
                            <p className="text-xs text-[#75697a]">
                              {req.id.length > 12 ? "Request" : `#${req.id}`} · {minsAgo === 0 ? 'Just now' : `${minsAgo}m ago`}
                              {req.note ? ` · "${req.note}"` : ''}
                            </p>
                          </div>

                          <div className="flex items-center gap-2">
                            {openTables.length > 0 ? (
                              <>
                                <select
                                  aria-label={`Select table for ${req.guestName}`}
                                  value={pickedTable}
                                  onChange={(e) =>
                                    setAllocPickByReq((prev) => ({
                                      ...prev,
                                      [req.id]: Number(e.target.value),
                                    }))
                                  }
                                  className="bg-white border border-[#4b1d52]/20 rounded-lg px-2.5 py-1.5 text-xs font-semibold"
                                >
                                  {openTables.map((ot) => (
                                    <option key={ot.number} value={ot.number}>
                                      Table {ot.number} ({ot.seats} seats)
                                    </option>
                                  ))}
                                </select>
                                <button
                                  type="button"
                                  onClick={() => allocateRequestToTable(req.id, pickedTable)}
                                  className="px-3.5 py-1.5 rounded-lg bg-[#4b1d52] hover:bg-[#381540] text-white text-xs font-semibold cursor-pointer"
                                >
                                  Allocate Table {pickedTable}
                                </button>
                              </>
                            ) : (
                              <span className="text-xs text-amber-800 font-medium">
                                All tables occupied
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => cancelTableRequest(req.id)}
                              className="px-2.5 py-1.5 rounded-lg border border-[#4b1d52]/15 text-xs text-[#75697a] hover:text-red-700 cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-3 sm:grid-cols-4 gap-4 justify-items-center">
                {tables.map((t) => {
                  const active = orders.filter((o) => o.tableNumber === t.number && o.status !== 'served' && o.status !== 'declined').length;
                  const calling = requests.some((r) => r.tableNumber === t.number && r.status !== 'resolved');
                  return (
                    <button
                      key={t.number}
                      type="button"
                      aria-pressed={selectedTable === t.number}
                      onClick={() => setSelectedTable(t.number)}
                      className={`w-24 h-24 sm:w-28 sm:h-28 rounded-full flex flex-col items-center justify-center cursor-pointer ${
                        calling ? 'bg-[#f0a500] text-[#231a26]' : t.occupied ? 'bg-[#4b1d52] text-white' : 'bg-[#f4eef5] text-[#231a26]'
                      } ${selectedTable === t.number ? 'ring-4 ring-offset-2 ring-[#4b1d52]' : ''}`}
                    >
                      <span className="text-3xl font-extrabold leading-none">{t.number}</span>
                      <span className="text-xs px-2 truncate max-w-full">{calling ? 'Calling' : active ? `${active} active` : t.occupied ? 'Seated' : 'Free'}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Right Column: Table Seating + Staff Quick Table Order Taking (strictly no payment actions) */}
            <div className="space-y-5">
              <div className="bg-[#f4eef5] border border-[#4b1d52]/12 rounded-2xl p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-lg font-semibold flex items-center gap-2">
                    <UserCheck className="w-4 h-4 text-[#4b1d52]" />
                    <span>Table {selectedTable} status</span>
                  </h2>
                  <span
                    className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                      currentTableState.occupied
                        ? 'bg-[#4b1d52] text-[#f0a500]'
                        : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                    }`}
                  >
                    {currentTableState.occupied ? 'Seated' : 'Open'}
                  </span>
                </div>

                {currentTableState.occupied ? (
                  <div className="space-y-2.5 text-xs">
                    <p className="text-[#75697a]">
                      Guest:{' '}
                      <strong className="text-[#231a26]">
                        {currentTableState.guestName || 'Guest'}
                      </strong>{' '}
                      · Party of {currentTableState.partySize ?? currentTableState.seats}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => openTableByQrInput(String(selectedTable))}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#4b1d52] text-white font-semibold cursor-pointer"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Open Guest Menu</span>
                      </button>
                      {!selectedTableHasOrders && (
                        <button
                          type="button"
                          onClick={() => closeAndResetTable(selectedTable)}
                          className="px-3 py-1.5 rounded-lg border border-[#4b1d52]/20 hover:bg-white font-semibold cursor-pointer"
                        >
                          Free table
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      seatTable(selectedTable, {
                        guestName: walkInName || 'Walk-in Guest',
                        partySize: Math.min(currentTableState.seats, walkInParty),
                        enterGuest: false,
                      });
                      setWalkInName('');
                    }}
                    className="space-y-2.5"
                  >
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={walkInName}
                        onChange={(e) => setWalkInName(e.target.value)}
                        placeholder="Guest name"
                        className="flex-1 bg-white border border-[#4b1d52]/15 rounded-lg px-3 py-1.5 text-xs"
                      />
                      <select
                        aria-label="Party size"
                        value={Math.min(currentTableState.seats, walkInParty)}
                        onChange={(e) => setWalkInParty(Number(e.target.value))}
                        className="bg-white border border-[#4b1d52]/15 rounded-lg px-2 py-1.5 text-xs font-mono-nums"
                      >
                        {Array.from({ length: currentTableState.seats }, (_, i) => i + 1).map((n) => (
                          <option key={n} value={n}>
                            {n}p
                          </option>
                        ))}
                      </select>
                    </div>
                    <button
                      type="submit"
                      className="w-full py-2 rounded-lg bg-[#4b1d52] hover:bg-[#381540] text-white text-xs font-semibold cursor-pointer"
                    >
                      Seat walk-in at Table {selectedTable}
                    </button>
                  </form>
                )}
              </div>

              <div className="bg-[#f4eef5] border border-[#4b1d52]/12 rounded-2xl p-5 space-y-4">
                <div className="flex items-center justify-between pb-3 border-b border-[#4b1d52]/10">
                  <h2 className="font-display text-xl font-semibold">
                    Order for Table {selectedTable}
                  </h2>
                  <span className="text-xs text-[#75697a]">{tableCart.length} items</span>
                </div>

                <div className="max-h-72 overflow-y-auto space-y-2 pr-1">
                  {menu.filter((m) => !m.soldOut).map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-2 py-1.5 border-b border-[#4b1d52]/8"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <VegBadge veg={item.veg} />
                        <span className="text-xs font-medium truncate">{item.name}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => addToCart(selectedTable, item.id)}
                        className="px-2.5 py-1 rounded bg-white hover:bg-[#4b1d52] hover:text-white text-xs font-semibold cursor-pointer"
                      >
                        + {fmt(item.price)}
                      </button>
                    </div>
                  ))}
                </div>

                <button
                  type="button"
                  disabled={tableCart.length === 0}
                  onClick={() => placeOrder(selectedTable, undefined, 'staff')}
                  className="w-full py-2.5 rounded-lg bg-[#4b1d52] hover:bg-[#381540] text-white font-semibold text-sm disabled:opacity-40 cursor-pointer"
                >
                  Send order to kitchen
                </button>
              </div>
            </div>
          </div>
        )}

        {tab === 'requests' && (
          <div className="mt-6 bg-[#f4eef5] border border-[#4b1d52]/12 rounded-2xl p-6">
            <h2 className="font-display text-2xl font-semibold">Guest requests</h2>
            {requests.length === 0 ? (
              <p className="text-sm text-[#75697a] mt-3">No guest requests.</p>
            ) : (
              <div className="mt-4 divide-y divide-[#4b1d52]/10">
                {requests.map((r) => (
                  <div key={r.id} className="py-3 flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <span className="font-semibold text-sm">
                        Table {r.tableNumber} — {r.label}
                      </span>
                      <span className="ml-3 text-xs text-[#75697a] capitalize">{r.status}</span>
                    </div>
                    <div className="flex gap-2">
                      {r.status === 'open' && (
                        <button
                          type="button"
                          onClick={() => resolveRequest(r.id, 'assigned')}
                          className="px-3 py-1.5 rounded-lg border border-[#4b1d52]/20 text-xs font-semibold cursor-pointer"
                        >
                          Assign to me
                        </button>
                      )}
                      {r.status !== 'resolved' && (
                        <button
                          type="button"
                          onClick={() => resolveRequest(r.id, 'resolved')}
                          className="px-3 py-1.5 rounded-lg bg-[#4b1d52] text-white text-xs font-semibold cursor-pointer"
                        >
                          Mark resolved
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'messages' && (
          <div className="mt-6 bg-[#f4eef5] border border-[#4b1d52]/12 rounded-2xl p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-display text-2xl font-semibold">
                Table {selectedTable} chat
              </h2>
              <div className="flex gap-1.5">
                {tables.map((t) => (
                  <button
                    key={t.number}
                    type="button"
                    onClick={() => setSelectedTable(t.number)}
                    className={`px-2.5 py-1 rounded text-xs font-semibold cursor-pointer ${
                      selectedTable === t.number
                        ? 'bg-[#4b1d52] text-white'
                        : 'bg-white text-[#231a26]'
                    }`}
                  >
                    T{t.number}
                  </button>
                ))}
              </div>
            </div>

            <div className="h-64 overflow-y-auto space-y-2 p-4 bg-white rounded-xl">
              {tableMessages.length === 0 ? (
                <p className="text-sm text-[#75697a]">No messages for this table yet.</p>
              ) : (
                tableMessages.map((m) => (
                  <div
                    key={m.id}
                    className={`p-3 rounded-xl max-w-md text-sm ${
                      m.sender === 'staff'
                        ? 'ml-auto bg-[#4b1d52] text-white'
                        : 'bg-[#f4eef5] border border-[#4b1d52]/10'
                    }`}
                  >
                    <p className="text-[11px] opacity-70 mb-0.5">{m.senderName}</p>
                    <p>{m.text}</p>
                  </div>
                ))
              )}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!reply.trim()) return;
                sendMessage(selectedTable, 'staff', reply);
                setReply('');
              }}
              className="mt-3 flex gap-2"
            >
              <input
                type="text"
                value={reply}
                onChange={(e) => setReply(e.target.value)}
                placeholder={`Reply to Table ${selectedTable}...`}
                className="flex-1 bg-white border border-[#4b1d52]/15 rounded-lg px-3.5 py-2 text-sm"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-[#4b1d52] text-white font-semibold text-sm flex items-center gap-1.5 cursor-pointer"
              >
                <Send className="w-4 h-4" />
                <span>Send</span>
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
};

const LANES: { title: string; bg: string; has: OrderStatus[] }[] = [
  { title: 'New', bg: 'bg-[#fff0cc]', has: ['received'] },
  { title: 'Cooking', bg: 'bg-[#f4eef5]', has: ['accepted', 'preparing'] },
  { title: 'Ready', bg: 'bg-[#dcf1e5]', has: ['ready'] },
];

/* ---------------- KITCHEN CHEF SCREEN (Simple Tickets + Sound Alert + Overdue Timer + Sold out toggles) ---------------- */
export const ChefScreen: React.FC = () => {
  const {
    orders,
    menu,
    soundEnabled,
    setSoundEnabled,
    setOrderStatus,
    toggleSoldOut,
    kitchenScreen,
  } = useRestaurant();

  const knownIdsRef = useRef<Set<string> | null>(null);

  useEffect(() => {
    const receivedIds = orders
      .filter((o) => o.status === 'received')
      .map((o) => o.id);

    if (knownIdsRef.current === null) {
      knownIdsRef.current = new Set(receivedIds);
      return;
    }

    const hasNew = receivedIds.some((id) => !knownIdsRef.current?.has(id));
    if (hasNew && soundEnabled) {
      playKitchenChime();
    }
    knownIdsRef.current = new Set(receivedIds);
  }, [orders, soundEnabled]);

  const activeTickets = orders.filter(
    (o) => o.status !== 'served' && o.status !== 'declined'
  );

  const nextAction = (status: OrderStatus): { label: string; next: OrderStatus } | null => {
    if (status === 'received') return { label: 'Accept', next: 'accepted' };
    if (status === 'accepted') return { label: 'Start preparing', next: 'preparing' };
    if (status === 'preparing') return { label: 'Mark ready', next: 'ready' };
    return null;
  };

  return (
    <div className="bg-white text-[#231a26] min-h-[calc(100vh-64px)] px-4 sm:px-6 lg:px-10 py-8">
      <div className="max-w-[1440px] mx-auto grid grid-cols-1 xl:grid-cols-4 gap-6 items-start">
        <div className="xl:col-span-3 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="font-display text-3xl font-semibold flex items-center gap-2.5">
                <ChefHat className="w-7 h-7 text-[#4b1d52]" />
                <span>Kitchen tickets</span>
              </h1>
              <p className="text-sm text-[#75697a]">
                {activeTickets.length} active {activeTickets.length === 1 ? 'ticket' : 'tickets'}
              </p>
            </div>

            <button
              type="button"
              onClick={() => setSoundEnabled(!soundEnabled)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#f4eef5] border border-[#4b1d52]/15 text-xs font-semibold text-[#4b1d52] hover:bg-[#4b1d52] hover:text-white transition-colors cursor-pointer"
            >
              {soundEnabled ? (
                <>
                  <Volume2 className="w-4 h-4" />
                  <span>Chime alert on</span>
                </>
              ) : (
                <>
                  <VolumeX className="w-4 h-4" />
                  <span>Muted</span>
                </>
              )}
            </button>
          </div>

          {activeTickets.length === 0 ? (
            <div className="bg-[#f4eef5] border border-[#4b1d52]/12 rounded-2xl p-10 text-center">
              <p className="font-display text-xl">All caught up</p>
              <p className="text-sm text-[#75697a] mt-1">No pending kitchen tickets right now.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-start">
              {LANES.map((lane) => (
                <section key={lane.title} className={`rounded-[26px] p-3 space-y-3 ${lane.bg}`}>
                  <h2 className="text-lg font-bold px-1">
                    {lane.title} · {activeTickets.filter((o) => lane.has.includes(o.status)).length}
                  </h2>
                  {activeTickets.filter((o) => lane.has.includes(o.status)).map((ticket) => {
                const action = nextAction(ticket.status);
                const mins = Math.max(1, Math.round((Date.now() - ticket.createdAt) / 60000));
                const maxPrep = Math.max(
                  ...ticket.items.map(
                    (i) => menu.find((m) => m.id === i.menuItemId)?.prepMinutes ?? 10
                  ),
                  8
                );
                const overdue = mins > maxPrep && ticket.status !== 'ready';

                return (
                  <div
                    key={ticket.id}
                    className={`bg-white rounded-[22px] p-3 border-2 ${overdue ? 'border-[#c8332b]' : 'border-transparent'}`}
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2 pb-2 border-b border-[#4b1d52]/10">
                        <Plate menuItemId={ticket.items[0]?.menuItemId} name={ticket.items[0]?.name} />
                        <div className="flex-1">
                          <span className="font-display text-lg font-bold text-[#4b1d52]">
                            {ticket.label ?? `Table ${ticket.tableNumber}`}
                          </span>
                          <span className="block font-mono-nums text-xs text-[#75697a]">
                            {ticket.kotNumber ? `#${ticket.kotNumber}` : ticket.id}
                          </span>
                        </div>
                        {overdue ? (
                          <span className="inline-flex items-center gap-1 text-xs font-mono-nums font-bold text-amber-800 bg-amber-50 px-2 py-0.5 rounded">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            Overdue · {mins}m
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs font-mono-nums text-[#75697a]">
                            <Clock className="w-3.5 h-3.5" />
                            {mins}m / {maxPrep}m
                          </span>
                        )}
                      </div>

                      <div className="my-4 space-y-2">
                        {ticket.items.map((item, idx) => (
                          <div key={idx} className="text-sm flex items-start gap-2">
                            <VegBadge veg={item.veg} size="md" />
                            <div>
                              <span className="font-mono-nums font-bold mr-1.5">
                                {item.quantity}×
                              </span>
                              <span className="font-medium">{item.name}</span>
                              {item.customization && (
                                <p className="text-xs text-[#75697a]">{item.customization}</p>
                              )}
                              {item.note && (
                                <p className="text-xs text-amber-800 mt-0.5">Note: {item.note}</p>
                              )}
                            </div>
                          </div>
                        ))}
                        {ticket.note && (
                          <p className="text-xs bg-amber-50 border border-amber-200 rounded-lg p-2 text-amber-900">
                            {ticket.note}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="pt-3 border-t border-[#4b1d52]/10 flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold capitalize text-[#75697a]">
                        {ticket.status === 'ready' ? 'Waiting for waiter' : ticket.status}
                      </span>
                      <div className="flex gap-2">
                        {ticket.status === 'received' && (
                          <button
                            type="button"
                            onClick={() => setOrderStatus(ticket.id, 'declined')}
                            aria-label={`Decline ${ticket.id}`}
                            className="p-2 rounded-lg border border-red-200 text-red-700 hover:bg-red-50 cursor-pointer"
                          >
                            <XCircle className="w-4 h-4" />
                          </button>
                        )}
                        {action && (
                          <button
                            type="button"
                            onClick={() => setOrderStatus(ticket.id, action.next)}
                            className="px-4 py-2 rounded-lg bg-[#4b1d52] hover:bg-[#381540] text-white text-xs font-semibold cursor-pointer"
                          >
                            {action.label}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
                  })}
                </section>
              ))}
            </div>
          )}
        </div>

        {/* Stock & Sold Out Toggles */}
        {!kitchenScreen && <div className="bg-[#f4eef5] border border-[#4b1d52]/12 rounded-2xl p-5">
          <h2 className="font-display text-xl font-semibold">Stock &amp; Sold out</h2>
          <p className="text-xs text-[#75697a] mt-1">
            Changes sync immediately to the guest menu book
          </p>
          <div className="mt-4 divide-y divide-[#4b1d52]/10">
            {menu.map((item) => (
              <div key={item.id} className="py-2.5 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <VegBadge veg={item.veg} />
                  <span className="text-sm font-medium truncate">{item.name}</span>
                </div>
                <button
                  type="button"
                  onClick={() => toggleSoldOut(item.id)}
                  className={`px-3 py-1 rounded-md text-xs font-semibold cursor-pointer transition-colors ${
                    item.soldOut
                      ? 'bg-red-100 text-red-800 border border-red-200'
                      : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                  }`}
                >
                  {item.soldOut ? 'Sold out' : 'Available'}
                </button>
              </div>
            ))}
          </div>
        </div>}
      </div>
    </div>
  );
};

/* ---------------- CASHIER SCREEN ---------------- */
export const CashierScreen: React.FC = () => {
  const {
    tables,
    platformOrders,
    tableBill,
    approveBill,
    markTablePaid,
    closeAndResetTable,
    setPlatformOrderStatus,
    live,
  } = useRestaurant();
  const [picked, setPicked] = useState<number | null>(null);
  const t =
    tables.find((x) => x.number === picked) ??
    tables.find((x) => x.billStatus === 'bill_requested') ??
    tables.find((x) => x.occupied) ??
    tables[0];
  const bill = t ? tableBill(t.number) : null;

  return (
    <div className="bg-white text-[#231a26] min-h-[calc(100vh-64px)] px-4 sm:px-6 lg:px-10 py-8">
      <div className="max-w-[1240px] mx-auto grid grid-cols-1 lg:grid-cols-3 gap-8 items-start">
        <div className="lg:col-span-2 space-y-5">
          <h1 className="font-display text-3xl font-semibold">Cashier</h1>
          <div className="grid md:grid-cols-2 gap-6 items-start">
            <div className="grid grid-cols-3 gap-4 justify-items-center">
              {tables.map((x) => {
                const due = tableBill(x.number).total;
                const asked = x.billStatus === 'bill_requested';
                return (
                  <button
                    key={x.number}
                    type="button"
                    aria-pressed={x.number === t?.number}
                    onClick={() => setPicked(x.number)}
                    className={`w-24 h-24 rounded-full flex flex-col items-center justify-center cursor-pointer ${
                      asked ? 'bg-[#f0a500] text-[#231a26]' : x.occupied || due > 0 ? 'bg-[#4b1d52] text-white' : 'bg-[#f4eef5] text-[#231a26]'
                    } ${x.number === t?.number ? 'ring-4 ring-offset-2 ring-[#4b1d52]' : ''}`}
                  >
                    <span className="text-3xl font-extrabold leading-none">{x.number}</span>
                    <span className="text-xs tabular-nums">{due > 0 ? fmt(due) : x.occupied ? 'Seated' : 'Free'}</span>
                  </button>
                );
              })}
            </div>
            {t && bill && (
              <div className="bg-[#f4eef5] rounded-[28px] p-5">
                <div className="flex items-baseline justify-between">
                  <h2 className="text-2xl font-bold">Table {t.number}</h2>
                  <span className="text-xs font-semibold capitalize text-[#4b1d52]">{t.billStatus.replace('_', ' ')}</span>
                </div>
                <ul className="mt-3 space-y-2">
                  {bill.items.map((item, n) => (
                    <li key={n} className="flex items-center gap-3 bg-white rounded-full p-1.5 pr-4 text-sm">
                      <Plate name={item.name} />
                      <span className="flex-1 min-w-0 font-semibold">{item.quantity} × {item.name}</span>
                      <span className="tabular-nums">{fmt(item.price * item.quantity)}</span>
                    </li>
                  ))}
                </ul>
                <p className="mt-3 flex justify-between text-2xl font-extrabold">
                  <span>Total</span>
                  <span className="tabular-nums">{fmt(bill.total)}</span>
                </p>
                {live && <LiveCashierControls key={t.number} tableNumber={t.number} />}
                <div className="mt-4 flex flex-wrap gap-2">
                    {(t.billStatus === 'bill_requested' || (live && t.billStatus === 'open' && bill.total > 0)) && (
                      <button
                        type="button"
                        onClick={() => approveBill(t.number)}
                        className="px-3 py-1.5 rounded-lg border border-[#4b1d52] text-xs font-semibold cursor-pointer"
                      >
                        Approve bill
                      </button>
                    )}
                    {!live && bill.total > 0 && t.billStatus !== 'paid' && (
                      <button
                        type="button"
                        onClick={() => markTablePaid(t.number)}
                        className="px-3 py-1.5 rounded-lg bg-[#4b1d52] text-white text-xs font-semibold cursor-pointer"
                      >
                        Mark paid
                      </button>
                    )}
                    {(t.occupied || bill.total > 0) && (
                      <button
                        type="button"
                        onClick={() => closeAndResetTable(t.number)}
                        className="px-3 py-1.5 rounded-lg bg-[#4b1d52] text-white text-xs font-semibold cursor-pointer"
                      >
                        Close table
                      </button>
                    )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Separate Delivery Orders (never mixed into table bills) */}
        <div className="space-y-4">
        <div className="bg-[#f4eef5] border border-[#4b1d52]/12 rounded-2xl p-5">
          <h2 className="font-display text-xl font-semibold">Delivery orders</h2>
          <p className="text-xs text-[#75697a] mt-1">
            Tracked separately from dine-in table bills
          </p>
          {live && <DeliveryEntry />}
          <div className="mt-4 space-y-3">
            {platformOrders.map((po) => (
              <div
                key={po.id}
                className="p-3.5 rounded-xl bg-white border border-[#4b1d52]/10"
              >
                <div className="flex items-center justify-between text-xs font-semibold">
                  <span>
                    {live ? po.customerName : `${po.platform} · ${po.id}`}
                  </span>
                  <span className="font-mono-nums">{fmt(orderTotal(po.items))}</span>
                </div>
                {!live && <p className="text-sm font-medium mt-1">{po.customerName}</p>}
                <p className="text-xs text-[#75697a] mt-0.5">
                  {po.items.map((i) => `${i.quantity}× ${i.name}`).join(', ')}
                </p>
                <div className="mt-2.5 flex items-center justify-between">
                  <span className="text-xs capitalize font-semibold text-[#4b1d52]">
                    {po.status}
                  </span>
                  {(live ? po.status === 'ready' : po.status !== 'served') && (
                    <button
                      type="button"
                      onClick={() => setPlatformOrderStatus(po.id, 'served')}
                      className="text-xs font-semibold underline cursor-pointer"
                    >
                      Mark dispatched
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
        {live && <PaidToday />}
        </div>
      </div>
    </div>
  );
};

/* ---------------- MANAGER SCREEN ---------------- */
export const ManagerScreen: React.FC = () => {
  const { live: isLive, liveSlug } = useRestaurant();
  if (isLive && liveSlug) return <LiveManagerScreen slug={liveSlug} />;
  return <DemoManagerScreen />;
};

const DemoManagerScreen: React.FC = () => {
  const {
    tables,
    orders,
    platformOrders,
    menu,
    feedbacks,
    loyaltyMembers,
    gstRate,
    lanOrigin,
    user,
    signInCloud,
    signOutCloud,
    setGstRate,
    addMenuItem,
    toggleSoldOut,
    rotateQrToken,
  } = useRestaurant();

  const [name, setName] = useState('');
  const [price, setPrice] = useState('180');
  const [category, setCategory] = useState<Category>('Meals');
  const [veg, setVeg] = useState(true);
  const [qrBaseOrigin, setQrBaseOrigin] = useState<string>(getDefaultQrBaseOrigin);
  const [customQrEdited, setCustomQrEdited] = useState<boolean>(false);

  useEffect(() => {
    if (!customQrEdited && lanOrigin) {
      setQrBaseOrigin(lanOrigin);
    }
  }, [lanOrigin, customQrEdited]);

  const dineInRevenue = orders
    .filter((o) => o.status !== 'declined')
    .reduce((sum, o) => sum + orderTotal(o.items), 0);

  const deliveryRevenue = platformOrders
    .filter((o) => o.status !== 'declined')
    .reduce((sum, o) => sum + orderTotal(o.items), 0);

  const combinedRevenue = Math.max(1, dineInRevenue + deliveryRevenue);
  const dineInPct = Math.round((dineInRevenue / combinedRevenue) * 100);
  const deliveryPct = 100 - dineInPct;

  const topDishes = useMemo(() => {
    const counts = new Map<string, { name: string; qty: number; rev: number }>();
    for (const o of orders) {
      if (o.status === 'declined') continue;
      for (const item of o.items) {
        const cur = counts.get(item.name) ?? { name: item.name, qty: 0, rev: 0 };
        cur.qty += item.quantity;
        cur.rev += item.price * item.quantity;
        counts.set(item.name, cur);
      }
    }
    for (const po of platformOrders) {
      if (po.status === 'declined') continue;
      for (const item of po.items) {
        const cur = counts.get(item.name) ?? { name: item.name, qty: 0, rev: 0 };
        cur.qty += item.quantity;
        cur.rev += item.price * item.quantity;
        counts.set(item.name, cur);
      }
    }
    return Array.from(counts.values())
      .sort((a, b) => b.qty - a.qty || b.rev - a.rev)
      .slice(0, 5);
  }, [orders, platformOrders]);

  const hourlySlots = useMemo(() => {
    const slots = [
      { label: '12 PM', count: 3 },
      { label: '2 PM', count: 6 },
      { label: '5 PM', count: 2 },
      { label: '8 PM', count: 8 },
      { label: '10 PM', count: 4 },
    ];
    const extra = orders.length;
    slots[3].count += Math.min(6, extra);
    const maxCount = Math.max(...slots.map((s) => s.count), 1);
    return slots.map((s) => ({ ...s, pct: Math.round((s.count / maxCount) * 100) }));
  }, [orders.length]);

  const handleAddDish = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    addMenuItem({
      name: name.trim(),
      price: Math.max(10, Number(price) || 100),
      category,
      veg,
      description: 'Prepared fresh to order.',
      allergens: [],
      prepMinutes: 10,
    });
    setName('');
  };

  const cleanQrOrigin = qrBaseOrigin.trim().replace(/\/+$/, '') || getDefaultQrBaseOrigin();

  return (
    <div className="bg-white text-[#231a26] min-h-[calc(100vh-64px)] px-4 sm:px-6 lg:px-10 py-8">
      <div className="max-w-[1240px] mx-auto space-y-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-3xl font-semibold">Manager overview</h1>
            <p className="text-sm text-[#75697a]">
              Daily analytics, menu management, scannable table QR codes, and guest loyalty
            </p>
          </div>

          <div className="bg-[#f4eef5] border border-[#4b1d52]/12 rounded-xl px-4 py-2.5 flex items-center gap-3">
            <Cloud className="w-4 h-4 text-[#4b1d52]" />
            <div className="text-xs">
              <p className="font-semibold text-[#231a26]">
                {user ? `Cloud synced: ${user.email}` : 'Local guest session'}
              </p>
              <p className="text-[#75697a]">
                {user ? 'Firestore live updates enabled' : 'Sign in to sync orders & menu'}
              </p>
            </div>
            {user ? (
              <button
                type="button"
                onClick={signOutCloud}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white hover:bg-[#4b1d52] hover:text-white text-xs font-semibold cursor-pointer transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign out</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={signInCloud}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#4b1d52] text-white hover:bg-[#381540] text-xs font-semibold cursor-pointer transition-colors"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Google Sync</span>
              </button>
            )}
          </div>
        </div>

        {/* KPI Row */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-[#f4eef5] border border-[#4b1d52]/12 rounded-xl p-5">
            <span className="text-xs text-[#75697a]">Dine-in order value</span>
            <p className="font-mono-nums text-2xl font-bold mt-1">{fmt(dineInRevenue)}</p>
          </div>
          <div className="bg-[#f4eef5] border border-[#4b1d52]/12 rounded-xl p-5">
            <span className="text-xs text-[#75697a]">Delivery order value</span>
            <p className="font-mono-nums text-2xl font-bold mt-1">{fmt(deliveryRevenue)}</p>
          </div>
          <div className="bg-[#f4eef5] border border-[#4b1d52]/12 rounded-xl p-5">
            <span className="text-xs text-[#75697a]">Occupied tables</span>
            <p className="font-mono-nums text-2xl font-bold mt-1">
              {tables.filter((t) => t.occupied).length} / {tables.length}
            </p>
          </div>
          <div className="bg-[#f4eef5] border border-[#4b1d52]/12 rounded-xl p-5">
            <span className="text-xs text-[#75697a]">GST rate</span>
            <div className="flex items-center gap-2 mt-1">
              <span className="font-mono-nums text-2xl font-bold">{gstRate}%</span>
              <button
                type="button"
                onClick={() => setGstRate(gstRate === 5 ? 12 : 5)}
                className="text-xs underline cursor-pointer text-[#4b1d52]"
              >
                Toggle {gstRate === 5 ? '12%' : '5%'}
              </button>
            </div>
          </div>
        </div>

        {/* Table-Wise Scannable QR Codes (Primary Manager Setup) */}
        <div className="bg-[#f4eef5] border border-[#4b1d52]/12 rounded-2xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-2xl font-semibold flex items-center gap-2">
                <QrCode className="w-5 h-5 text-[#4b1d52]" />
                <span>Table-wise QR codes (Customer View)</span>
              </h2>
              <p className="text-xs text-[#75697a] mt-1">
                Scan any table QR from a phone on the same Wi-Fi — it opens only that table&apos;s Customer View.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-2 bg-white border border-[#4b1d52]/15 rounded-lg px-3 py-1.5 text-xs">
                <span className="font-semibold text-[#75697a]">QR URL:</span>
                <input
                  type="text"
                  value={qrBaseOrigin}
                  onChange={(e) => {
                    setCustomQrEdited(true);
                    setQrBaseOrigin(e.target.value);
                  }}
                  className="bg-transparent font-mono-nums text-[#4b1d52] w-52 focus:outline-none"
                />
              </label>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#4b1d52]/15 text-xs font-semibold hover:bg-[#4b1d52] hover:text-white transition-colors cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print QR sheet</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-3">
            {tables.map((t) => {
              const tableUrl = `${cleanQrOrigin}/?table=${t.number}&token=${t.qrToken}`;
              return (
                <div
                  key={t.number}
                  className="p-3.5 rounded-xl bg-white border border-[#4b1d52]/12 flex flex-col items-center text-center gap-2"
                >
                  <div className="bg-[#f4eef5] p-2 rounded-lg border border-[#4b1d52]/10">
                    <QRCodeSVG
                      value={tableUrl}
                      size={104}
                      bgColor="#ffffff"
                      fgColor="#4b1d52"
                      level="M"
                      marginSize={2}
                    />
                  </div>
                  <div>
                    <p className="text-sm font-semibold">Table {t.number}</p>
                    <p className="font-mono-nums text-[11px] text-[#75697a]">
                      {t.seats} seats · {t.qrToken}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => window.open(tableUrl, '_blank', 'noopener,noreferrer')}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#4b1d52] text-white text-[11px] font-semibold cursor-pointer"
                    >
                      <ExternalLink className="w-3 h-3" />
                      <span>Open</span>
                    </button>
                    <button
                      type="button"
                      aria-label={`Rotate QR token for table ${t.number}`}
                      onClick={() => rotateQrToken(t.number)}
                      className="p-1 rounded hover:bg-[#4b1d52]/10 cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}

            {/* Reception / Self Check-in QR */}
            <div className="p-3.5 rounded-xl bg-[#4b1d52] text-white border border-[#f0a500]/50 flex flex-col items-center text-center gap-2">
              <div className="bg-white p-2 rounded-lg">
                <QRCodeSVG
                  value={`${cleanQrOrigin}/?checkin=1`}
                  size={104}
                  bgColor="#ffffff"
                  fgColor="#4b1d52"
                  level="M"
                  marginSize={2}
                />
              </div>
              <div>
                <p className="text-sm font-semibold text-[#4b1d52]">Check-in QR</p>
                <p className="text-[11px] text-white/75">Pick any free table</p>
              </div>
              <button
                type="button"
                onClick={() =>
                  window.open(`${cleanQrOrigin}/?checkin=1`, '_blank', 'noopener,noreferrer')
                }
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#4b1d52] text-white text-[11px] font-semibold cursor-pointer"
              >
                <ExternalLink className="w-3 h-3" />
                <span>Open</span>
              </button>
            </div>
          </div>
        </div>

        {/* Daily Sales & Top-Dishes Analytics */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="bg-[#f4eef5] border border-[#4b1d52]/12 rounded-2xl p-6 space-y-4">
            <h2 className="font-display text-xl font-semibold flex items-center gap-2">
              <BarChart3 className="w-5 h-5 text-[#4b1d52]" />
              <span>Channel split</span>
            </h2>
            <div className="space-y-3">
              <div>
                <div className="flex justify-between text-xs font-semibold mb-1">
                  <span>Dine-in tables</span>
                  <span className="font-mono-nums">
                    {fmt(dineInRevenue)} ({dineInPct}%)
                  </span>
                </div>
                <div className="h-2.5 rounded-full bg-white overflow-hidden">
                  <div
                    className="h-full bg-[#4b1d52] rounded-full"
                    style={{ width: `${dineInPct}%` }}
                  />
                </div>
              </div>
              <div>
                <div className="flex justify-between text-xs font-semibold mb-1">
                  <span>Zomato / Swiggy</span>
                  <span className="font-mono-nums">
                    {fmt(deliveryRevenue)} ({deliveryPct}%)
                  </span>
                </div>
                <div className="h-2.5 rounded-full bg-white overflow-hidden">
                  <div
                    className="h-full bg-[#f0a500] rounded-full"
                    style={{ width: `${deliveryPct}%` }}
                  />
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-[#4b1d52]/10">
              <p className="text-xs font-semibold text-[#75697a] mb-3">Busiest service hours</p>
              <div className="flex items-end justify-between gap-2 h-24">
                {hourlySlots.map((slot) => (
                  <div key={slot.label} className="flex-1 flex flex-col items-center gap-1.5">
                    <div className="w-full bg-white rounded-t-md h-16 flex items-end overflow-hidden">
                      <div
                        className="w-full bg-[#4b1d52] rounded-t-md transition-all"
                        style={{ height: `${slot.pct}%` }}
                      />
                    </div>
                    <span className="text-[10px] font-mono-nums text-[#75697a]">
                      {slot.label}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="bg-[#f4eef5] border border-[#4b1d52]/12 rounded-2xl p-6">
            <h2 className="font-display text-xl font-semibold">Top-selling dishes</h2>
            <p className="text-xs text-[#75697a] mt-0.5">Live order volume across tables &amp; delivery</p>
            {topDishes.length === 0 ? (
              <p className="text-sm text-[#75697a] mt-4">No orders placed yet.</p>
            ) : (
              <ol className="mt-4 grid grid-cols-2 gap-3">
                {topDishes.map((d) => (
                  <li key={d.name} className="bg-white rounded-[22px] p-3 flex flex-col items-center text-center">
                    <Plate name={d.name} />
                    <span className="mt-1 text-sm font-bold">{d.name}</span>
                    <span className="text-xs text-[#75697a] tabular-nums">{d.qty} sold · {fmt(d.rev)}</span>
                  </li>
                ))}
              </ol>
            )}
          </div>

          <div className="bg-[#f4eef5] border border-[#4b1d52]/12 rounded-2xl p-6">
            <h2 className="font-display text-xl font-semibold flex items-center gap-2">
              <Award className="w-5 h-5 text-[#f0a500]" />
              <span>Loyalty members</span>
            </h2>
            <p className="text-xs text-[#75697a] mt-0.5">
              {loyaltyMembers.length} enrolled {loyaltyMembers.length === 1 ? 'guest' : 'guests'}
            </p>
            <div className="mt-4 max-h-56 overflow-y-auto divide-y divide-[#4b1d52]/10">
              {loyaltyMembers.map((m) => (
                <div key={m.id} className="py-2.5 flex items-start justify-between gap-2 text-sm">
                  <div className="min-w-0">
                    <p className="font-semibold truncate">{m.name}</p>
                    <p className="font-mono-nums text-xs text-[#75697a]">{m.phone}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-mono-nums text-xs font-bold text-[#4b1d52]">
                      {m.points} pts
                    </p>
                    <p className="text-[11px] text-[#75697a]">{m.visits} visits</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          {/* Add Dish + Availability */}
          <div className="bg-[#f4eef5] border border-[#4b1d52]/12 rounded-2xl p-6 space-y-5">
            <h2 className="font-display text-xl font-semibold">Menu &amp; stock</h2>
            <form onSubmit={handleAddDish} className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Dish name"
                className="col-span-2 bg-white border border-[#4b1d52]/15 rounded-lg px-3 py-2 text-sm"
              />
              <input
                type="number"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                placeholder="Price"
                className="bg-white border border-[#4b1d52]/15 rounded-lg px-3 py-2 text-sm font-mono-nums"
              />
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as Category)}
                className="bg-white border border-[#4b1d52]/15 rounded-lg px-2 py-2 text-sm"
              >
                <option value="Drinks">Drinks</option>
                <option value="Meals">Meals</option>
                <option value="Desserts">Desserts</option>
              </select>
              <div className="col-span-2 sm:col-span-4 flex items-center justify-between pt-1">
                <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={veg}
                    onChange={(e) => setVeg(e.target.checked)}
                  />
                  <span>Vegetarian dish</span>
                </label>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#4b1d52] text-white text-xs font-semibold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add dish</span>
                </button>
              </div>
            </form>

            <div className="max-h-60 overflow-y-auto divide-y divide-[#4b1d52]/10">
              {menu.map((item) => (
                <div key={item.id} className="py-2 flex items-center justify-between text-sm">
                  <div className="flex items-center gap-2">
                    <VegBadge veg={item.veg} />
                    <span className="font-medium">{item.name}</span>
                    <span className="font-mono-nums text-xs text-[#75697a]">
                      {fmt(item.price)}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => toggleSoldOut(item.id)}
                    className={`text-xs font-semibold px-2.5 py-1 rounded cursor-pointer ${
                      item.soldOut
                        ? 'bg-red-100 text-red-800'
                        : 'bg-emerald-50 text-emerald-800'
                    }`}
                  >
                    {item.soldOut ? 'Sold out' : 'In stock'}
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Recent Guest Feedback */}
          <div className="space-y-6">
            <div className="bg-[#f4eef5] border border-[#4b1d52]/12 rounded-2xl p-6">
              <h2 className="font-display text-xl font-semibold">Recent guest feedback</h2>
              {feedbacks.length === 0 ? (
                <p className="text-sm text-[#75697a] mt-2">
                  Guest ratings submitted after checkout appear here.
                </p>
              ) : (
                <div className="mt-3 space-y-3">
                  {feedbacks.map((fb) => (
                    <div
                      key={fb.id}
                      className="p-3 rounded-xl bg-white border border-[#4b1d52]/10 text-sm"
                    >
                      <div className="flex items-center justify-between font-semibold">
                        <span>
                          {fb.guestName} · Table {fb.tableNumber}
                        </span>
                        <span className="font-mono-nums text-[#f0a500]">{fb.rating} / 5</span>
                      </div>
                      {fb.comment && <p className="text-xs text-[#75697a] mt-1">{fb.comment}</p>}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
