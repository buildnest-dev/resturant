import { LivePayPanel } from './LivePay';
import { BillPrinter, PAY_CHOICES } from '../components/BillPrinter';
import React, { useState, useMemo } from 'react';
import {
  Minus,
  Plus,
  ArrowLeft,
  Clock,
  CheckCircle2,
  ChefHat,
  Utensils,
  Send,
  Receipt,
  CreditCard,
  Smartphone,
  Banknote,
  Star,
  Sparkles,
  Users,
  Award,
  Phone,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import {
  LoyaltyMember,
  OrderStatus,
  fmt,
  orderTotal,
  useRestaurant,
} from '../lib/store';
import { saveBill } from '../lib/saveBill';
import { VegBadge } from '../components/VegBadge';
import { DishPhoto } from '../components/DishPhoto';

/* ---------------- CART VIEW ---------------- */
export const CartView: React.FC = () => {
  const {
    activeTable,
    menu,
    carts,
    gstRate,
    addToCart,
    updateCartQty,
    updateCartItemNote,
    placeOrder,
    setGuestTab,
  } = useRestaurant();

  const [kitchenNote, setKitchenNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const tableCart = carts[activeTable] ?? [];
  const items = useMemo(() => {
    return tableCart
      .map((c) => {
        const m = menu.find((x) => x.id === c.menuItemId);
        return m ? { ...c, item: m } : null;
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }, [tableCart, menu]);

  const subtotal = orderTotal(items.map((x) => ({ price: x.unitPrice, quantity: x.quantity })));
  const gst = Math.round((subtotal * gstRate) / 100);
  const total = subtotal + gst;

  const handlePlaceOrder = () => {
    if (items.length === 0) return;
    setSubmitting(true);
    setTimeout(() => {
      placeOrder(activeTable, kitchenNote, 'guest');
      setSubmitting(false);
      setGuestTab('track');
    }, 280);
  };

  return (
    <div className="bg-[#faf7fb] text-[#231a26] min-h-[calc(100vh-64px)] px-4 sm:px-6 lg:px-10 py-10">
      <div className="max-w-[1020px] mx-auto">
        <button
          type="button"
          onClick={() => setGuestTab('menu')}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[#4b1d52] hover:underline cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to menu</span>
        </button>

        <h1 className="font-display text-3xl sm:text-4xl font-semibold mt-4">
          Review your order
        </h1>
        <p className="text-sm text-[#75697a] mt-1">
          Table {activeTable} · Sent straight to the kitchen once confirmed
        </p>

        {items.length === 0 ? (
          <div className="mt-8 bg-white border border-[#4b1d52]/10 rounded-2xl p-10 text-center">
            <p className="font-display text-xl text-[#231a26]">Your table plate is empty</p>
            <p className="text-sm text-[#75697a] mt-2">
              Add drinks, meals, or desserts from the menu to start an order.
            </p>
            <button
              type="button"
              onClick={() => setGuestTab('menu')}
              className="mt-6 px-6 py-2.5 rounded-lg bg-[#4b1d52] text-[#f4eef5] text-sm font-semibold hover:bg-[#5d2a66] cursor-pointer"
            >
              Browse menu
            </button>
          </div>
        ) : (
          <div className="mt-8 grid grid-cols-1 lg:grid-cols-3 gap-8 items-start">
            <div className="lg:col-span-2 space-y-3">
              {items.map(({ cartKey, item, quantity, unitPrice, customization, note, addedBy }) => (
                <div
                  key={cartKey}
                  className="bg-white border border-[#4b1d52]/10 rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="flex items-start gap-3.5 min-w-0 flex-1">
                    <DishPhoto
                      src={item.image}
                      alt={item.name}
                      category={item.category}
                      className="w-16 h-16 shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <VegBadge veg={item.veg} />
                        <h3 className="font-semibold text-[15px] text-[#231a26] truncate">
                          {item.name}
                        </h3>
                      </div>
                      {customization && (
                        <p className="text-xs text-[#4b1d52]/80 mt-0.5">{customization}</p>
                      )}
                      <p className="font-mono-nums text-xs text-[#75697a] mt-0.5">
                        {fmt(unitPrice)} each
                        {addedBy ? ` · Added by ${addedBy}` : ''}
                      </p>
                      <input
                        type="text"
                        value={note ?? ''}
                        onChange={(e) => updateCartItemNote(activeTable, cartKey, e.target.value)}
                        placeholder="Add dish note (e.g. less spicy)"
                        className="mt-2 w-full sm:max-w-xs text-xs bg-[#faf7fb]/70 border border-[#4b1d52]/10 rounded-md px-2.5 py-1.5 focus:outline-none focus:border-[#4b1d52]"
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                    <div className="inline-flex items-center gap-2 bg-[#faf7fb] border border-[#4b1d52]/15 rounded-lg px-2 py-1">
                      <button
                        type="button"
                        onClick={() => updateCartQty(activeTable, cartKey, -1)}
                        aria-label={`Remove ${item.name}`}
                        className="w-7 h-7 rounded flex items-center justify-center hover:bg-[#4b1d52]/10 cursor-pointer"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="font-mono-nums text-sm font-semibold min-w-[18px] text-center">
                        {quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          addToCart(activeTable, item.id, {
                            unitPrice,
                            customization,
                          })
                        }
                        aria-label={`Add ${item.name}`}
                        className="w-7 h-7 rounded flex items-center justify-center hover:bg-[#4b1d52]/10 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <span className="font-mono-nums text-[15px] font-semibold min-w-[64px] text-right">
                      {fmt(unitPrice * quantity)}
                    </span>
                  </div>
                </div>
              ))}

              <div className="bg-white border border-[#4b1d52]/10 rounded-xl p-4 sm:p-5">
                <label className="block text-xs font-semibold text-[#231a26] mb-2">
                  Kitchen instructions for this round
                </label>
                <textarea
                  rows={2}
                  value={kitchenNote}
                  onChange={(e) => setKitchenNote(e.target.value)}
                  placeholder="Allergies, serve drinks first, extra napkins..."
                  className="w-full text-sm bg-[#faf7fb]/60 border border-[#4b1d52]/15 rounded-lg p-3 focus:outline-none focus:border-[#4b1d52]"
                />
              </div>
            </div>

            <div className="bg-[#4b1d52] text-[#f4eef5] rounded-2xl p-6 shadow-xl">
              <h2 className="font-display text-2xl font-semibold">Order summary</h2>
              <div className="mt-5 space-y-2.5 text-sm">
                <div className="flex justify-between text-[#f4eef5]/80">
                  <span>Items subtotal</span>
                  <span className="font-mono-nums">{fmt(subtotal)}</span>
                </div>
                <div className="flex justify-between text-[#f4eef5]/80">
                  <span>Estimated GST ({gstRate}%)</span>
                  <span className="font-mono-nums">{fmt(gst)}</span>
                </div>
                <div className="pt-3 border-t border-white/15 flex justify-between text-base font-bold">
                  <span>Estimated total</span>
                  <span className="font-mono-nums text-[#f0a500]">{fmt(total)}</span>
                </div>
              </div>

              <button
                type="button"
                disabled={submitting}
                onClick={handlePlaceOrder}
                className="mt-6 w-full py-3 rounded-lg bg-[#f0a500] hover:bg-[#d99400] text-[#4b1d52] font-semibold text-sm transition-colors cursor-pointer disabled:opacity-60"
              >
                {submitting ? 'Sending to kitchen…' : 'Place order'}
              </button>
              <p className="mt-3 text-[11px] text-[#f4eef5]/65 text-center">
                Pay anytime at the end of your meal from the Bill tab.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

/* ---------------- TRACK VIEW ---------------- */
const STEPS: { key: OrderStatus; label: string; icon: React.ReactNode }[] = [
  { key: 'received', label: 'Received', icon: <Clock className="w-4 h-4" /> },
  { key: 'accepted', label: 'Accepted', icon: <CheckCircle2 className="w-4 h-4" /> },
  { key: 'preparing', label: 'Preparing', icon: <ChefHat className="w-4 h-4" /> },
  { key: 'ready', label: 'Ready', icon: <Sparkles className="w-4 h-4" /> },
  { key: 'served', label: 'Served', icon: <Utensils className="w-4 h-4" /> },
];

export const TrackView: React.FC = () => {
  const { activeTable, orders, setGuestTab } = useRestaurant();
  const tableOrders = orders.filter((o) => o.tableNumber === activeTable);

  return (
    <div className="bg-[#faf7fb] text-[#231a26] min-h-[calc(100vh-64px)] px-4 sm:px-6 lg:px-10 py-10">
      <div className="max-w-[920px] mx-auto">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-3xl sm:text-4xl font-semibold">
              Live order tracking
            </h1>
            <p className="text-sm text-[#75697a] mt-1">
              Table {activeTable} · Updates automatically as the kitchen prepares your dishes
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setGuestTab('menu')}
              className="px-4 py-2 rounded-lg border border-[#4b1d52]/20 bg-white text-sm font-medium hover:bg-[#4b1d52] hover:text-[#f4eef5] transition-colors cursor-pointer"
            >
              Add more dishes
            </button>
            <button
              type="button"
              onClick={() => setGuestTab('bill')}
              className="px-4 py-2 rounded-lg bg-[#4b1d52] text-[#f4eef5] text-sm font-medium hover:bg-[#5d2a66] transition-colors cursor-pointer"
            >
              View bill
            </button>
          </div>
        </div>

        {tableOrders.length === 0 ? (
          <div className="mt-8 bg-white border border-[#4b1d52]/10 rounded-2xl p-10 text-center">
            <p className="font-display text-xl">No active orders for Table {activeTable}</p>
            <p className="text-sm text-[#75697a] mt-2">
              Once you place an order from your table, its kitchen progress appears here.
            </p>
            <button
              type="button"
              onClick={() => setGuestTab('menu')}
              className="mt-6 px-6 py-2.5 rounded-lg bg-[#f0a500] text-[#4b1d52] text-sm font-semibold hover:bg-[#d99400] cursor-pointer"
            >
              Open menu
            </button>
          </div>
        ) : (
          <div className="mt-8 space-y-6">
            {tableOrders.map((order) => {
              const currentIdx = STEPS.findIndex((s) => s.key === order.status);
              const isDeclined = order.status === 'declined';
              const minsAgo = Math.max(1, Math.round((Date.now() - order.createdAt) / 60000));

              return (
                <div
                  key={order.id}
                  className="bg-white border border-[#4b1d52]/12 rounded-2xl p-6 shadow-sm"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#4b1d52]/10">
                    <div>
                      <span className="font-mono-nums text-sm font-bold text-[#4b1d52]">
                        {order.kotNumber ? `Order #${order.kotNumber}` : order.id}
                      </span>
                      <span className="text-xs text-[#75697a] ml-3">
                        Ordered {minsAgo} min ago
                      </span>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-mono-nums text-sm font-semibold">
                        {fmt(orderTotal(order.items))}
                      </span>
                    </div>
                  </div>

                  {isDeclined ? (
                    <div className="my-5 p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-900">
                      This ticket was declined by the kitchen. Please chat with our table host for assistance.
                    </div>
                  ) : (
                    <div className="my-6 grid grid-cols-5 gap-2">
                      {STEPS.map((step, idx) => {
                        const completed = idx <= currentIdx;
                        const active = idx === currentIdx;
                        return (
                          <div key={step.key} className="flex flex-col items-center text-center">
                            <div
                              className={`w-9 h-9 rounded-full flex items-center justify-center border transition-colors ${
                                active
                                  ? 'bg-[#f0a500] border-[#f0a500] text-[#4b1d52]'
                                  : completed
                                  ? 'bg-[#4b1d52] border-[#4b1d52] text-[#f4eef5]'
                                  : 'bg-[#faf7fb] border-[#4b1d52]/15 text-[#75697a]'
                              }`}
                            >
                              {step.icon}
                            </div>
                            <span
                              className={`mt-2 text-xs font-medium ${
                                completed ? 'text-[#4b1d52]' : 'text-[#75697a]'
                              }`}
                            >
                              {step.label}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <div className="pt-4 border-t border-[#4b1d52]/10 space-y-2">
                    {order.items.map((item, i) => (
                      <div key={i} className="flex items-start justify-between text-sm gap-3">
                        <div className="flex items-start gap-2">
                          <VegBadge veg={item.veg} size="md" />
                          <div>
                            <span className="font-medium">
                              {item.quantity} × {item.name}
                            </span>
                            {item.customization && (
                              <p className="text-xs text-[#75697a]">{item.customization}</p>
                            )}
                            {item.note && (
                              <p className="text-xs text-amber-800">Note: {item.note}</p>
                            )}
                          </div>
                        </div>
                        <span className="font-mono-nums text-[#75697a] shrink-0">
                          {fmt(item.price * item.quantity)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

/* ---------------- CHAT & TABLE REQUESTS VIEW ---------------- */
const QUICK_REQUESTS = [
  'Chilled Water',
  'Extra Cutlery',
  'Napkins',
  'Clean Table',
  'Call Waiter',
];

export const ChatView: React.FC = () => {
  const { activeTable, requests, messages, addRequest, sendMessage } = useRestaurant();
  const [text, setText] = useState('');

  const tableRequests = requests.filter((r) => r.tableNumber === activeTable);
  const tableMessages = messages.filter((m) => m.tableNumber === activeTable);

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    sendMessage(activeTable, 'guest', text);
    setText('');
  };

  return (
    <div className="bg-[#faf7fb] text-[#231a26] min-h-[calc(100vh-64px)] px-4 sm:px-6 lg:px-10 py-10">
      <div className="max-w-[960px] mx-auto grid grid-cols-1 lg:grid-cols-5 gap-8">
        {/* Quick Service Requests */}
        <div className="lg:col-span-2 space-y-5">
          <div>
            <h1 className="font-display text-3xl font-semibold">Table service</h1>
            <p className="text-sm text-[#75697a] mt-1">
              One-tap requests sent directly to your floor host
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {QUICK_REQUESTS.map((label) => (
              <button
                key={label}
                type="button"
                onClick={() => addRequest(activeTable, label)}
                className="px-3.5 py-2 rounded-lg bg-white border border-[#4b1d52]/15 hover:bg-[#4b1d52] hover:text-[#f4eef5] text-xs font-semibold transition-colors cursor-pointer"
              >
                + {label}
              </button>
            ))}
          </div>

          <div className="bg-white border border-[#4b1d52]/10 rounded-xl p-4">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-[#75697a]">
              Active requests
            </h2>
            {tableRequests.length === 0 ? (
              <p className="text-sm text-[#75697a] mt-3">No open requests for Table {activeTable}.</p>
            ) : (
              <div className="mt-3 divide-y divide-[#4b1d52]/10">
                {tableRequests.map((req) => (
                  <div key={req.id} className="py-2.5 flex items-center justify-between text-sm">
                    <span className="font-medium">{req.label}</span>
                    <span
                      className={`text-xs font-semibold capitalize ${
                        req.status === 'resolved'
                          ? 'text-emerald-700'
                          : req.status === 'assigned'
                          ? 'text-amber-700'
                          : 'text-[#4b1d52]'
                      }`}
                    >
                      {req.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Live Chat Thread */}
        <div className="lg:col-span-3 bg-white border border-[#4b1d52]/12 rounded-2xl flex flex-col h-[500px] overflow-hidden shadow-sm">
          <div className="bg-[#4b1d52] text-[#f4eef5] px-5 py-4 flex items-center justify-between">
            <div>
              <h2 className="font-display text-lg font-semibold">Chat with Table Host</h2>
              <p className="text-xs text-[#f4eef5]/70">Table {activeTable} · Direct line</p>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-5 space-y-3 bg-[#faf7fb]/40">
            {tableMessages.map((msg) => {
              const isGuest = msg.sender === 'guest';
              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isGuest ? 'items-end' : 'items-start'}`}
                >
                  <span className="text-[11px] text-[#75697a] mb-1">{msg.senderName}</span>
                  <div
                    className={`max-w-[82%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                      isGuest
                        ? 'bg-[#4b1d52] text-[#f4eef5]'
                        : 'bg-white border border-[#4b1d52]/10 text-[#231a26]'
                    }`}
                  >
                    {msg.text}
                  </div>
                </div>
              );
            })}
          </div>

          <form
            onSubmit={handleSend}
            className="p-3 bg-white border-t border-[#4b1d52]/10 flex items-center gap-2"
          >
            <input
              type="text"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Write a message to staff..."
              className="flex-1 bg-[#faf7fb]/70 border border-[#4b1d52]/15 rounded-lg px-3.5 py-2 text-sm focus:outline-none focus:border-[#4b1d52]"
            />
            <button
              type="submit"
              aria-label="Send message"
              className="p-2.5 rounded-lg bg-[#f0a500] hover:bg-[#d99400] text-[#4b1d52] transition-colors cursor-pointer"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};

/* ---------------- BILL & THANKS VIEW ---------------- */
export const BillView: React.FC = () => {
  const {
    receipt,
    activeTable,
    tables,
    gstRate,
    tableBill,
    requestBill,
    setSplitCount,
    payShare,
    markTablePaid,
    setGuestTab,
    live,
    liveBillFor,
    addRequest,
    payChoice,
    setPayChoice,
  } = useRestaurant();

  const [demoChoice, setDemoChoice] = useState<string | null>(null);
  const [showAgain, setShowAgain] = useState(false);
  const [sending, setSending] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<'upi' | 'card' | 'cash'>('upi');
  const tableState = tables.find((t) => t.number === activeTable) ?? tables[0];
  const bill = tableBill(activeTable);
  const liveBill = live ? liveBillFor?.(activeTable) ?? null : null;

  const shareAmount = Math.ceil(bill.total / Math.max(1, tableState.splitCount));
  const upiPayAmount = tableState.splitCount > 1 ? shareAmount : bill.total;
  const upiUri = `upi://pay?pa=thegrandhotel@upi&pn=ZAQSA%20The%20Grand%20Hotel&am=${upiPayAmount}&cu=INR&tn=Table%20${activeTable}`;

  const chosen = live ? payChoice ?? null : demoChoice;
  const torn = chosen !== null && !showAgain;
  const due = !liveBill ? bill.total : liveBill.splitCount > 1 ? Math.max(...liveBill.shares) : liveBill.total;
  const paid = tableState.billStatus === 'paid';

  const finishDemoPayment = () => {
    markTablePaid(activeTable);
    setGuestTab('thanks');
  };

  const handlePayFull = () => {
    if (tableState.billStatus === 'paid') setGuestTab('thanks');
    else setDemoChoice(paymentMethod.toUpperCase());
  };

  // A guest's choice only tells the staff how they will pay; the cashier still records the money.
  // The bill only drops once the server has both messages.
  const chooseLive = async (label: string) => {
    setSending(true);
    const billed = tableState.billStatus !== 'open' || (await requestBill(activeTable)) !== false;
    if (billed && (await addRequest(activeTable, `Pay by ${label}`)) !== false) {
      setShowAgain(false);
      setPayChoice?.(label);
    }
    setSending(false);
  };

  return (
    <div className="bg-[#faf7fb] text-[#231a26] overflow-hidden min-h-[calc(100vh-64px)] px-4 sm:px-6 lg:px-10 py-10">
      <div className="max-w-[900px] mx-auto">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-3xl sm:text-4xl font-semibold">
              Table {activeTable} bill
            </h1>
            <p className="text-sm text-[#75697a] mt-1">
              {tableState.billStatus === 'paid'
                ? 'Paid in full — thank you for dining with us'
                : tableState.billStatus === 'bill_approved'
                ? 'Bill approved · ready to pay'
                : tableState.billStatus === 'bill_requested'
                ? 'Bill requested · Cashier notified'
                : 'Itemized dine-in summary'}
            </p>
          </div>
          {receipt && bill.items.length > 0 && (
            <button type="button" onClick={() => saveBill(receipt)} className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-[#4b1d52]/20 bg-white text-sm font-medium hover:bg-[#4b1d52] hover:text-[#f4eef5] transition-colors cursor-pointer">
              Save bill to phone
            </button>
          )}
          {bill.items.length > 0 && tableState.billStatus === 'open' && (
            <button
              type="button"
              onClick={() => requestBill(activeTable)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-[#4b1d52]/20 bg-white text-sm font-medium hover:bg-[#4b1d52] hover:text-[#f4eef5] transition-colors cursor-pointer"
            >
              <Receipt className="w-4 h-4" />
              <span>Request printed bill</span>
            </button>
          )}
        </div>

        {bill.items.length === 0 ? (
          <div className="mt-8 bg-white border border-[#4b1d52]/10 rounded-2xl p-10 text-center">
            <p className="font-display text-xl">No billed dishes yet</p>
            <p className="text-sm text-[#75697a] mt-2">
              Place an order from the menu to generate your table bill.
            </p>
            <button
              type="button"
              onClick={() => setGuestTab('menu')}
              className="mt-6 px-6 py-2.5 rounded-lg bg-[#4b1d52] text-[#f4eef5] text-sm font-semibold hover:bg-[#5d2a66] cursor-pointer"
            >
              Back to menu
            </button>
          </div>
        ) : (
          <div className="mt-8 grid grid-cols-1 md:grid-cols-5 gap-8 items-start">
            {/* Itemized Receipt */}
            <div className="md:col-span-3">
            <BillPrinter
              torn={torn}
              onDropped={live ? undefined : finishDemoPayment}
              tray={
                <div className="rounded-2xl border-2 border-dashed border-[#4b1d52]/25 bg-white p-6 text-center">
                  <p className="font-display text-xl" role="status">
                    {paid ? 'Paid. Thank you!' : `${chosen} chosen · ${fmt(due)}${liveBill && liveBill.splitCount > 1 ? ' each' : ''}`}
                  </p>
                  {!paid && <p className="text-sm text-[#75697a] mt-1">Our waiter has been told. The cashier will confirm your payment.</p>}
                  <button type="button" onClick={() => setShowAgain(true)} className="mt-4 text-sm font-semibold text-[#4b1d52] underline underline-offset-4 cursor-pointer">
                    Show the bill again
                  </button>
                </div>
              }
            >
            <div className="bg-white border-x border-t border-[#4b1d52]/12 p-6 pb-4">
              <h2 className="font-display text-xl font-semibold pb-3 border-b border-[#4b1d52]/10">
                Itemized dishes
              </h2>
              <div className="mt-3 divide-y divide-[#4b1d52]/10">
                {bill.items.map((item) => (
                  <div
                    key={`${item.menuItemId}-${item.customization ?? 'std'}-${item.price}`}
                    className="py-3 flex items-start justify-between text-sm gap-3"
                  >
                    <div className="flex items-start gap-2.5">
                      <VegBadge veg={item.veg} size="md" />
                      <div>
                        <span>
                          <span className="font-mono-nums font-semibold mr-1.5">{item.quantity}×</span>
                          {item.name}
                        </span>
                        {item.customization && (
                          <p className="text-xs text-[#75697a]">{item.customization}</p>
                        )}
                      </div>
                    </div>
                    <span className="font-mono-nums font-medium shrink-0">
                      {fmt(item.price * item.quantity)}
                    </span>
                  </div>
                ))}
              </div>

              <div className="mt-4 pt-4 border-t border-[#4b1d52]/15 space-y-2 text-sm">
                <div className="flex justify-between text-[#75697a]">
                  <span>Subtotal</span>
                  <span className="font-mono-nums">{fmt(bill.subtotal)}</span>
                </div>
                {liveBill && liveBill.discount > 0 && (
                  <div className="flex justify-between text-[#75697a]">
                    <span>Discount</span>
                    <span className="font-mono-nums">-{fmt(liveBill.discount)}</span>
                  </div>
                )}
                {liveBill && liveBill.serviceCharge > 0 && (
                  <div className="flex justify-between text-[#75697a]">
                    <span>Service charge</span>
                    <span className="font-mono-nums">{fmt(liveBill.serviceCharge)}</span>
                  </div>
                )}
                <div className="flex justify-between text-[#75697a]">
                  <span>GST ({gstRate}%)</span>
                  <span className="font-mono-nums">{fmt(bill.gst)}</span>
                </div>
                {liveBill && liveBill.roundOff !== 0 && (
                  <div className="flex justify-between text-[#75697a]">
                    <span>Round-off</span>
                    <span className="font-mono-nums">{fmt(liveBill.roundOff)}</span>
                  </div>
                )}
                <div className="pt-2 border-t border-[#4b1d52]/10 flex justify-between text-lg font-bold text-[#4b1d52]">
                  <span>Total payable</span>
                  <span className="font-mono-nums">{fmt(bill.total)}</span>
                </div>
              </div>
            </div>
            </BillPrinter>

            {liveBill && !paid && chosen !== null && showAgain && (
              <p className="mt-4 text-sm text-center">
                You chose {chosen}.{' '}
                <button type="button" onClick={() => setPayChoice?.(null)} className="font-semibold text-[#4b1d52] underline underline-offset-4 cursor-pointer">
                  Change
                </button>
              </p>
            )}

            {liveBill && !paid && chosen === null && (
              <div className="mt-4">
                <p className="text-sm font-semibold text-center">{sending ? 'Telling your waiter…' : 'How will you pay?'}</p>
                <div className="mt-2 grid grid-cols-3 gap-2">
                  {PAY_CHOICES.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      disabled={sending}
                      onClick={() => void chooseLive(c.label)}
                      className="disabled:opacity-60 py-3 rounded-xl flex flex-col items-center gap-1 text-sm font-semibold bg-[#4b1d52] text-[#f4eef5] hover:bg-[#f0a500] hover:text-[#4b1d52] active:scale-95 transition cursor-pointer"
                    >
                      {c.icon}
                      <span>{c.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
            </div>

            {/* Split & Checkout Panel */}
            {liveBill ? (
              <LivePayPanel bill={liveBill} tableNumber={activeTable} />
            ) : (
            <div className="md:col-span-2 bg-[#4b1d52] text-[#f4eef5] rounded-2xl p-6 shadow-xl space-y-5">
              <div>
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium flex items-center gap-1.5">
                    <Users className="w-4 h-4 text-[#f0a500]" />
                    <span>Split bill</span>
                  </span>
                  <div className="flex items-center gap-1">
                    {[1, 2, 3, 4].map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setSplitCount(activeTable, n)}
                        className={`w-7 h-7 rounded-md text-xs font-mono-nums font-semibold cursor-pointer transition-colors ${
                          tableState.splitCount === n
                            ? 'bg-[#f0a500] text-[#4b1d52]'
                            : 'bg-white/10 text-[#f4eef5] hover:bg-white/20'
                        }`}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                </div>
                {tableState.splitCount > 1 && (
                  <div className="mt-3 space-y-2">
                    <p className="text-xs text-[#f4eef5]/75">
                      Each share: <span className="font-mono-nums font-bold text-[#f0a500]">{fmt(shareAmount)}</span>
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      {Array.from({ length: tableState.splitCount }, (_, idx) => {
                        const paid = tableState.paidShares.includes(idx);
                        return (
                          <button
                            key={idx}
                            type="button"
                            disabled={paid}
                            onClick={() => payShare(activeTable, idx)}
                            className={`py-2 px-3 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                              paid
                                ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200'
                                : 'bg-white/10 border-white/20 hover:bg-[#f0a500] hover:text-[#4b1d52]'
                            }`}
                          >
                            {paid ? `Share ${idx + 1} Paid` : `Pay Share ${idx + 1}`}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              <div className="pt-4 border-t border-white/15">
                <span className="text-xs font-semibold uppercase tracking-wider text-[#f4eef5]/70">
                  Payment method
                </span>
                <div className="mt-2.5 grid grid-cols-3 gap-2">
                  {[
                    { id: 'upi', label: 'UPI', icon: <Smartphone className="w-4 h-4" /> },
                    { id: 'card', label: 'Card', icon: <CreditCard className="w-4 h-4" /> },
                    { id: 'cash', label: 'Cash', icon: <Banknote className="w-4 h-4" /> },
                  ].map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setPaymentMethod(m.id as 'upi' | 'card' | 'cash')}
                      className={`py-2.5 rounded-lg flex flex-col items-center gap-1 text-xs font-medium border transition-colors cursor-pointer ${
                        paymentMethod === m.id
                          ? 'bg-[#f0a500] border-[#f0a500] text-[#4b1d52] font-semibold'
                          : 'bg-white/5 border-white/15 text-[#f4eef5]'
                      }`}
                    >
                      {m.icon}
                      <span>{m.label}</span>
                    </button>
                  ))}
                </div>

                {paymentMethod === 'upi' && (
                  <div className="mt-4 bg-white text-[#231a26] rounded-xl p-4 flex flex-col items-center text-center">
                    <QRCodeSVG
                      value={upiUri}
                      size={136}
                      bgColor="#ffffff"
                      fgColor="#4b1d52"
                      level="M"
                    />
                    <p className="font-mono-nums text-xs font-bold text-[#4b1d52] mt-2.5">
                      Scan &amp; pay {fmt(upiPayAmount)}
                    </p>
                    <p className="text-[11px] text-[#75697a] mt-0.5">
                      GPay, PhonePe, Paytm · thegrandhotel@upi
                    </p>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={handlePayFull}
                className="w-full py-3 rounded-lg bg-[#f0a500] hover:bg-[#d99400] text-[#4b1d52] font-semibold text-sm transition-colors cursor-pointer"
              >
                {tableState.billStatus === 'paid'
                  ? 'Continue to Thank You'
                  : `Confirm ${fmt(bill.total)} (${paymentMethod.toUpperCase()})`}
              </button>
            </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

/* ---------------- THANKS & FEEDBACK + LOYALTY VIEW ---------------- */
export const ThanksView: React.FC = () => {
  const { activeTable, tableBill, saveFeedback, joinLoyalty, setGuestTab, live, submitLiveFeedback } = useRestaurant();
  const [rating, setRating] = useState(5);
  const [guestName, setGuestName] = useState('');
  const [comment, setComment] = useState('');
  const [submitted, setSubmitted] = useState(false);

  const [phone, setPhone] = useState('');
  const [member, setMember] = useState<LoyaltyMember | null>(null);

  const bill = tableBill(activeTable);
  const earnedPoints = Math.max(25, Math.round(bill.total / 10));
  const recentDishes =
    bill.items.length > 0
      ? bill.items.map((i) => i.name).slice(0, 3)
      : ['Paneer Butter Masala', 'Fresh Mint Mojito'];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (live) submitLiveFeedback?.(rating, comment);
    else saveFeedback(activeTable, rating, comment, guestName);
    setSubmitted(true);
  };

  const handleLoyaltyJoin = (e: React.FormEvent) => {
    e.preventDefault();
    if (!phone.trim()) return;
    const result = joinLoyalty(phone, guestName || 'Guest', earnedPoints, recentDishes);
    setMember(result);
  };

  return (
    <div className="bg-[#faf7fb] text-[#231a26] min-h-[calc(100vh-64px)] px-4 py-12 flex items-center justify-center">
      <div className="max-w-lg w-full space-y-5">
        <div className="bg-white border border-[#4b1d52]/12 rounded-2xl p-8 text-center shadow-sm">
          <div className="w-14 h-14 rounded-full bg-[#4b1d52] text-[#f0a500] flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-7 h-7" />
          </div>
          <h1 className="font-display text-3xl font-semibold mt-4">Thank you for dining</h1>
          <p className="text-sm text-[#75697a] mt-2">
            Your payment for Table {activeTable} is complete. We look forward to welcoming you again.
          </p>

          {!submitted ? (
            <form onSubmit={handleSubmit} className="mt-6 text-left space-y-4">
              <div>
                <label className="block text-xs font-semibold mb-2 text-center">
                  Rate your experience
                </label>
                <div className="flex items-center justify-center gap-2">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setRating(n)}
                      aria-label={`Rate ${n} stars`}
                      className="p-1 cursor-pointer"
                    >
                      <Star
                        className={`w-7 h-7 ${
                          n <= rating
                            ? 'fill-[#f0a500] text-[#f0a500]'
                            : 'text-[#4b1d52]/20'
                        }`}
                      />
                    </button>
                  ))}
                </div>
              </div>
              {!live && (
              <input
                type="text"
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
                placeholder="Your name (optional)"
                className="w-full bg-[#faf7fb]/60 border border-[#4b1d52]/15 rounded-lg px-3.5 py-2 text-sm focus:outline-none focus:border-[#4b1d52]"
              />
              )}
              <textarea
                rows={2}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Any favorite dish or note for our chef?"
                className="w-full bg-[#faf7fb]/60 border border-[#4b1d52]/15 rounded-lg px-3.5 py-2 text-sm focus:outline-none focus:border-[#4b1d52]"
              />
              <button
                type="submit"
                className="w-full py-2.5 rounded-lg bg-[#4b1d52] text-[#f4eef5] text-sm font-semibold hover:bg-[#5d2a66] cursor-pointer"
              >
                Submit feedback
              </button>
            </form>
          ) : (
            <p className="mt-6 text-sm font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg py-2.5 px-4">
              Feedback received — thank you!
            </p>
          )}
        </div>

        {/* Phone Loyalty & Past Favorites (demo only: live restaurants never collect guest phone numbers) */}
        {!live && (
        <div className="bg-[#4b1d52] text-[#f4eef5] rounded-2xl p-6 shadow-md">
          <div className="flex items-center gap-2.5">
            <Award className="w-5 h-5 text-[#f0a500]" />
            <h2 className="font-display text-xl font-semibold">The Grand Hotel Rewards</h2>
          </div>

          {!member ? (
            <form onSubmit={handleLoyaltyJoin} className="mt-3 space-y-3">
              <p className="text-xs text-[#f4eef5]/75">
                Claim <span className="font-mono-nums font-bold text-[#f0a500]">+{earnedPoints} pts</span> from today&apos;s meal and save your favorite dishes for your next visit.
              </p>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Phone className="w-3.5 h-3.5 text-[#f4eef5]/50 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+91 98765 43210"
                    required
                    className="w-full bg-white/10 border border-white/15 rounded-lg pl-9 pr-3 py-2 text-sm text-[#f4eef5] placeholder:text-[#f4eef5]/45 focus:outline-none focus:border-[#f0a500]"
                  />
                </div>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-[#f0a500] hover:bg-[#d99400] text-[#4b1d52] text-xs font-semibold whitespace-nowrap cursor-pointer"
                >
                  Claim points
                </button>
              </div>
            </form>
          ) : (
            <div className="mt-4 pt-4 border-t border-white/15 space-y-2">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-semibold">{member.name}</p>
                  <p className="font-mono-nums text-xs text-[#f4eef5]/70">{member.phone}</p>
                </div>
                <div className="text-right">
                  <p className="font-mono-nums text-xl font-bold text-[#f0a500]">
                    {member.points} pts
                  </p>
                  <p className="text-[11px] text-[#f4eef5]/70">
                    Visit #{member.visits}
                  </p>
                </div>
              </div>
              {member.favorites.length > 0 && (
                <p className="text-xs text-[#f4eef5]/80 pt-1">
                  Saved favorites: <span className="font-medium text-white">{member.favorites.join(', ')}</span>
                </p>
              )}
            </div>
          )}
        </div>

        )}

        <div className="text-center">
          <button
            type="button"
            onClick={() => setGuestTab('menu')}
            className="text-xs font-medium text-[#4b1d52] underline underline-offset-4 cursor-pointer"
          >
            Return to menu
          </button>
        </div>
      </div>
    </div>
  );
};
