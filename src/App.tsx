/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { CheckCircle2, X } from 'lucide-react';
import { RestaurantProvider, fmt, orderTotal, useRestaurant } from './lib/store';
import { TopNavbar } from './components/TopNavbar';
import { MenuFlipBook } from './components/MenuFlipBook';
import { LandingScreen } from './components/LandingScreen';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ConvexProvider, ConvexReactClient } from 'convex/react';
import { PublicSite } from './screens/PublicSite';
import { TeamApp } from './screens/TeamApp';
import { ConvexAuthProvider } from '@convex-dev/auth/react';
import { CONVEX_URL, currentHost } from './lib/live/config';
import { LiveGuestApp } from './lib/live/LiveGuestApp';
import { LiveStaffApp } from './lib/live/LiveStaffApp';
import {
  BillView,
  CartView,
  ChatView,
  ThanksView,
  TrackView,
} from './screens/GuestSubViews';
import {
  CashierScreen,
  ChefScreen,
  ManagerScreen,
  StaffScreen,
} from './screens/RoleScreens';

export const AppContent: React.FC = () => {
  const {
    roleView,
    qrCustomerSession,
    guestTab,
    setGuestTab,
    activeTable,
    carts,
    entryNotice,
    setEntryNotice,
    leaveTable,
  } = useRestaurant();

  const tableCart = carts[activeTable] ?? [];
  const mobileCartCount = tableCart.reduce((s, c) => s + c.quantity, 0);
  const mobileSubtotal = orderTotal(
    tableCart.map((c) => ({ price: c.unitPrice, quantity: c.quantity }))
  );

  return (
    <div className="min-h-screen flex flex-col bg-[#07292a]">
      <TopNavbar />

      <main className="flex-1">
        {roleView === 'landing' && <LandingScreen />}

        {roleView === 'guest' && (
          <>
            {entryNotice && (
              <div className="bg-[#041d1e] text-[#f5eedc] border-b border-[#e9b938]/30 px-4 sm:px-6 py-2.5">
                <div className="max-w-[1440px] mx-auto flex items-center justify-between gap-3 text-xs sm:text-sm">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-[#e9b938] shrink-0" />
                    <span>{entryNotice}</span>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <button
                      type="button"
                      onClick={leaveTable}
                      className="text-xs font-semibold text-[#e9b938] hover:underline cursor-pointer"
                    >
                      Change table
                    </button>
                    <button
                      type="button"
                      onClick={() => setEntryNotice(null)}
                      aria-label="Dismiss banner"
                      className="p-1 rounded hover:bg-white/10 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            )}
            {guestTab === 'menu' && (
              <>
                <MenuFlipBook />
                {mobileCartCount > 0 && (
                  <div className="md:hidden sticky bottom-0 z-30 bg-[#07292a] text-[#f5eedc] border-t border-white/15 px-4 py-3 flex items-center justify-between gap-4">
                    <div>
                      <p className="text-xs text-[#f5eedc]/75">
                        {mobileCartCount} {mobileCartCount === 1 ? 'dish' : 'dishes'} on plate
                      </p>
                      <p className="font-mono-nums text-sm font-bold text-[#e9b938]">
                        {fmt(mobileSubtotal)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setGuestTab('cart')}
                      className="px-5 py-2 rounded-lg bg-[#e9b938] text-[#07292a] text-sm font-semibold cursor-pointer"
                    >
                      Review and order
                    </button>
                  </div>
                )}
              </>
            )}
            {guestTab === 'cart' && <CartView />}
            {guestTab === 'track' && <TrackView />}
            {guestTab === 'chat' && <ChatView />}
            {guestTab === 'bill' && <BillView />}
            {guestTab === 'thanks' && <ThanksView />}
          </>
        )}

        {!qrCustomerSession && (
          <>
            {roleView === 'staff' && <StaffScreen />}
            {roleView === 'chef' && <ChefScreen />}
            {roleView === 'cashier' && <CashierScreen />}
            {roleView === 'manager' && <ManagerScreen />}
          </>
        )}
      </main>
    </div>
  );
};

let convexClient: ConvexReactClient | null = null;
const getConvex = () => (convexClient ??= new ConvexReactClient(CONVEX_URL));

export default function App() {
  const host = currentHost();
  const path = typeof window === 'undefined' ? '/' : window.location.pathname;
  if (host.kind === 'team' && CONVEX_URL) {
    return (
      <ErrorBoundary>
        <ConvexAuthProvider client={getConvex()}>
          <TeamApp />
        </ConvexAuthProvider>
      </ErrorBoundary>
    );
  }
  // The public site shows the sales page; the old demo now lives at /demo.
  if (host.kind === 'public' && CONVEX_URL && !(path === '/demo' || path.startsWith('/demo/'))) {
    return (
      <ErrorBoundary>
        <ConvexProvider client={getConvex()}>
          <PublicSite />
        </ConvexProvider>
      </ErrorBoundary>
    );
  }
  // Real restaurant addresses use the live backend. Everything else (localhost, /demo) still shows the demo.
  if ((host.kind === 'staff' || host.kind === 'guest') && CONVEX_URL) {
    return (
      <ErrorBoundary>
        <ConvexAuthProvider client={getConvex()}>
          {host.kind === 'guest' ? <LiveGuestApp slug={host.slug} /> : <LiveStaffApp slug={host.slug} />}
        </ConvexAuthProvider>
      </ErrorBoundary>
    );
  }
  return (
    <ErrorBoundary>
      <RestaurantProvider>
        <AppContent />
      </RestaurantProvider>
    </ErrorBoundary>
  );
}
