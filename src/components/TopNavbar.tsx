import React, { useState } from 'react';
import {
  BookOpen,
  ShoppingBag,
  Clock,
  MessageSquare,
  Receipt,
  UserCheck,
  ChefHat,
  Briefcase,
  CreditCard,
  Utensils,
  Home,
  Cloud,
  LogIn,
  LogOut,
  RotateCcw,
  X,
} from 'lucide-react';
import { GuestTab, RoleView, useRestaurant } from '../lib/store';

export const TopNavbar: React.FC = () => {
  const {
    restaurantName,
    activeTable,
    tables,
    roleView,
    setRoleView,
    guestTab,
    setGuestTab,
    carts,
    orders,
    tableRequests,
    qrCustomerSession,
    user,
    signInCloud,
    signOutCloud,
    openTableByQrInput,
    leaveTable,
    live,
    resetDemoData,
  } = useRestaurant();

  const [roleModalOpen, setRoleModalOpen] = useState(false);

  const isCustomerView = qrCustomerSession || roleView === 'landing' || roleView === 'guest';
  const tableState = tables.find((t) => t.number === activeTable);
  const waitingCount = tableRequests.filter((r) => r.status === 'waiting').length;
  const tableCart = carts[activeTable] ?? [];
  const cartCount = tableCart.reduce((sum, item) => sum + item.quantity, 0);
  const activeOrderCount = orders.filter(
    (o) => o.tableNumber === activeTable && o.status !== 'served' && o.status !== 'declined'
  ).length;

  const guestTabs: { id: GuestTab; label: string; icon: React.ReactNode; badge?: number }[] = [
    { id: 'menu', label: 'Menu', icon: <BookOpen className="w-4 h-4" /> },
    { id: 'cart', label: 'Cart', icon: <ShoppingBag className="w-4 h-4" />, badge: cartCount },
    { id: 'track', label: 'Track', icon: <Clock className="w-4 h-4" />, badge: activeOrderCount },
    { id: 'chat', label: 'Chat', icon: <MessageSquare className="w-4 h-4" /> },
    { id: 'bill', label: 'Bill', icon: <Receipt className="w-4 h-4" /> },
  ];

  const roles: { id: RoleView; label: string; desc: string; icon: React.ReactNode }[] = [
    { id: 'guest', label: 'Guest (Table QR)', desc: 'Book menu, golden plate & bill', icon: <Utensils className="w-4 h-4" /> },
    { id: 'landing', label: 'Welcome / QR Entry', desc: 'Restaurant welcome & table launcher', icon: <Home className="w-4 h-4" /> },
    { id: 'staff', label: 'Staff / Waiter', desc: 'Floor tables, requests & chat', icon: <UserCheck className="w-4 h-4" /> },
    { id: 'chef', label: 'Kitchen Chef', desc: 'Live tickets & sold out toggles', icon: <ChefHat className="w-4 h-4" /> },
    { id: 'cashier', label: 'Cashier', desc: 'Table settlement & delivery', icon: <CreditCard className="w-4 h-4" /> },
    { id: 'manager', label: 'Manager', desc: 'Analytics, QR codes & loyalty', icon: <Briefcase className="w-4 h-4" /> },
  ];

  const visibleStaffRoles = roles;

  return (
    <>
      <header className="sticky top-0 z-40 bg-[#4b1d52] text-[#f4eef5] border-b border-white/10">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-2 sm:gap-4">
          {/* Zone 1: Brand + Hotel & Table */}
          <div className="flex items-center gap-3.5 min-w-0 shrink-0">
            <button
              type="button"
              onClick={() => {
                if (roleView === 'guest') {
                  setGuestTab('menu');
                } else if (qrCustomerSession) {
                  leaveTable();
                } else {
                  setRoleView('manager');
                }
              }}
              className="font-display text-xl sm:text-2xl font-bold tracking-wide text-[#f0a500] whitespace-nowrap cursor-pointer"
            >
              ZAQSA
            </button>
            <div className="hidden sm:flex flex-col leading-tight border-l border-white/15 pl-3.5">
              <span className="text-xs font-semibold text-[#f4eef5] whitespace-nowrap">
                {restaurantName}
              </span>
              <span className="text-[11px] text-[#f4eef5]/70 whitespace-nowrap">
                {roleView === 'guest'
                  ? `Table ${activeTable}${
                      tableState?.guestName && tableState.guestName !== 'Guest'
                        ? ` · ${tableState.guestName}`
                        : ''
                    }${tableState?.partySize ? ` (${tableState.partySize})` : ''}`
                  : roleView === 'landing'
                  ? 'Table check-in'
                  : `${roles.find((r) => r.id === roleView)?.label}`}
              </span>
            </div>
          </div>

          {/* Zone 2: Primary Navigation */}
          {roleView === 'landing' ? (
            <nav
              aria-label="Customer check-in steps"
              className="hidden sm:flex items-center gap-2 text-xs font-medium text-[#f4eef5]/70"
            >
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#f0a500] text-[#4b1d52] font-semibold">
                <Utensils className="w-3.5 h-3.5" />
                <span>1. Select Table</span>
              </span>
              <span className="text-white/25">→</span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[#f4eef5]/65">
                <BookOpen className="w-3.5 h-3.5" />
                <span>2. Order Menu</span>
              </span>
              <span className="text-white/25">→</span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[#f4eef5]/65">
                <Receipt className="w-3.5 h-3.5" />
                <span>3. Track &amp; Pay</span>
              </span>
            </nav>
          ) : roleView === 'guest' ? (
            <nav
              aria-label="Guest navigation"
              className="flex flex-1 sm:flex-none items-center justify-between gap-0 sm:gap-2 overflow-x-auto no-scrollbar"
            >
              {guestTabs.map((t) => {
                const active = guestTab === t.id || (t.id === 'bill' && guestTab === 'thanks');
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setGuestTab(t.id)}
                    className={`relative inline-flex flex-col sm:flex-row items-center gap-0.5 sm:gap-1.5 px-2 sm:px-3.5 py-1.5 rounded-lg text-[11px] sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-[#f0a500] text-[#4b1d52] font-semibold'
                        : 'text-[#f4eef5]/85 hover:text-white hover:bg-white/10'
                    }`}
                  >
                    {t.icon}
                    <span>{t.label}</span>
                    {typeof t.badge === 'number' && t.badge > 0 && (
                      <span
                        className={`absolute top-0 right-0 sm:static sm:ml-0.5 px-1.5 py-0.2 rounded-full text-[10px] font-mono-nums font-bold ${
                          active
                            ? 'bg-[#4b1d52] text-[#f0a500]'
                            : 'bg-[#f0a500] text-[#4b1d52]'
                        }`}
                      >
                        {t.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          ) : (
            <nav
              aria-label="Staff role navigation"
              className="flex items-center gap-1.5 overflow-x-auto"
            >
              {visibleStaffRoles.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => {
                    if (r.id === 'landing') leaveTable();
                    else setRoleView(r.id);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    roleView === r.id
                      ? 'bg-[#f0a500] text-[#4b1d52] font-semibold'
                      : 'text-[#f4eef5]/80 hover:text-white hover:bg-white/10'
                  }`}
                >
                  {r.icon}
                  <span className="hidden md:inline">{r.label}</span>
                  {r.id === 'staff' && waitingCount > 0 && (
                    <span className="px-1.5 py-0.2 rounded-full text-[10px] font-mono-nums font-bold bg-[#f0a500] text-[#4b1d52]">
                      {waitingCount}
                    </span>
                  )}
                </button>
              ))}
            </nav>
          )}

          {/* Zone 3: Customer Change Table OR Staff Switcher */}
          <div className="flex items-center gap-2 shrink-0">
            {roleView === 'guest' && !live && (
              <button
                type="button"
                onClick={leaveTable}
                aria-label="Change table"
                title="Change table"
                className="px-3 py-1.5 rounded-lg border border-white/15 bg-[#2f1134]/70 hover:bg-[#5d2a66] text-xs font-medium text-[#f4eef5] transition-colors cursor-pointer whitespace-nowrap"
              >
                Change table
              </button>
            )}
            {!isCustomerView && (
              <button
                type="button"
                onClick={() => setRoleModalOpen(true)}
                aria-label="Switch table or staff role"
                title="Switch table or staff role"
                className="w-9 h-9 rounded-lg border border-white/15 bg-[#2f1134]/70 hover:bg-[#5d2a66] flex items-center justify-center text-[#f4eef5] transition-colors cursor-pointer"
              >
                <UserCheck className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Role & Table Switcher Modal (Staff / Operations only) */}
      {!isCustomerView && roleModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-[#faf7fb] text-[#231a26] rounded-2xl max-w-md w-full p-6 shadow-2xl border border-[#4b1d52]/15 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-[#4b1d52]/10">
              <div className="flex items-center gap-2.5">
                <img
                  src="/assets/aistudio/ZAQSA_Restaurant_Logo__2__2a8b5d4f.png"
                  alt="ZAQSA Restaurant"
                  referrerPolicy="no-referrer"
                  className="h-7 w-auto object-contain"
                />
                <span className="font-display text-lg font-semibold">Switch screen</span>
              </div>
              <button
                type="button"
                onClick={() => setRoleModalOpen(false)}
                aria-label="Close switcher"
                className="p-1.5 rounded-lg hover:bg-[#4b1d52]/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-4">
              <div className="flex items-center justify-between mb-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#75697a]">
                  Preview guest table
                </p>
                <button
                  type="button"
                  onClick={() => {
                    leaveTable();
                    setRoleModalOpen(false);
                  }}
                  className="text-xs font-semibold text-[#4b1d52] underline cursor-pointer"
                >
                  Open Check-in
                </button>
              </div>
              <div className="grid grid-cols-6 gap-1.5">
                {tables.map((t) => (
                  <button
                    key={t.number}
                    type="button"
                    onClick={() => {
                      openTableByQrInput(String(t.number));
                      setRoleModalOpen(false);
                    }}
                    className="py-2 rounded-lg text-xs font-mono-nums font-semibold border cursor-pointer transition-colors relative bg-white border-[#4b1d52]/15 hover:border-[#4b1d52]"
                  >
                    <span>T{t.number}</span>
                    <span
                      title={t.occupied ? 'Seated' : 'Available'}
                      className={`block w-1.5 h-1.5 rounded-full mx-auto mt-0.5 ${
                        t.occupied ? 'bg-amber-500' : 'bg-emerald-500'
                      }`}
                    />
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-5">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#75697a] mb-2">
                Staff &amp; operations views
              </p>
              <div className="space-y-2">
                {visibleStaffRoles.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => {
                      if (r.id === 'landing') {
                        leaveTable();
                      } else {
                        setRoleView(r.id);
                      }
                      setRoleModalOpen(false);
                    }}
                    className={`w-full p-3 rounded-xl border text-left flex items-center gap-3 transition-colors cursor-pointer ${
                      roleView === r.id
                        ? 'bg-[#4b1d52] text-[#f4eef5] border-[#4b1d52]'
                        : 'bg-white border-[#4b1d52]/12 hover:border-[#4b1d52]/35'
                    }`}
                  >
                    <div
                      className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                        roleView === r.id
                          ? 'bg-[#f0a500] text-[#4b1d52]'
                          : 'bg-[#faf7fb] text-[#4b1d52]'
                      }`}
                    >
                      {r.icon}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-semibold">{r.label}</p>
                        {r.id === 'staff' && waitingCount > 0 && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-mono-nums font-bold bg-[#f0a500] text-[#4b1d52]">
                            {waitingCount} waiting
                          </span>
                        )}
                      </div>
                      <p
                        className={`text-xs ${
                          roleView === r.id ? 'text-[#f4eef5]/75' : 'text-[#75697a]'
                        }`}
                      >
                        {r.desc}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* Cloud Sync (Google Auth) + Reset */}
            <div className="mt-5 pt-4 border-t border-[#4b1d52]/10 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0">
                  <Cloud className="w-4 h-4 text-[#4b1d52] shrink-0" />
                  <p className="text-xs text-[#75697a] truncate">
                    {user ? user.email : 'Sync live across devices'}
                  </p>
                </div>
                {user ? (
                  <button
                    type="button"
                    onClick={signOutCloud}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white border border-[#4b1d52]/15 text-xs font-semibold hover:bg-[#4b1d52] hover:text-[#f4eef5] cursor-pointer shrink-0"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Sign out</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={signInCloud}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#4b1d52] text-[#f4eef5] text-xs font-semibold hover:bg-[#5d2a66] cursor-pointer shrink-0"
                  >
                    <LogIn className="w-3.5 h-3.5" />
                    <span>Google Sync</span>
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  resetDemoData();
                  setRoleModalOpen(false);
                }}
                className="w-full py-1.5 rounded-lg border border-[#4b1d52]/15 bg-white hover:bg-[#4b1d52]/5 text-xs font-medium text-[#75697a] flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset demo tables &amp; orders</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
