/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { CheckCircle2, X } from 'lucide-react';
import { RestaurantProvider, fmt, orderTotal, useRestaurant } from './lib/store';
import { TopNavbar } from './components/TopNavbar';
import { PlateMenu } from './components/PlateMenu';
import { LandingScreen } from './components/LandingScreen';
import { ErrorBoundary } from './components/ErrorBoundary';
import { PublicSite } from './screens/PublicSite';
import { TeamApp } from './screens/TeamApp';
import { LIVE_BACKEND, currentHost } from './lib/live/config';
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
    live,
  } = useRestaurant();

  const tableCart = carts[activeTable] ?? [];
  const mobileCartCount = tableCart.reduce((s, c) => s + c.quantity, 0);
  const mobileSubtotal = orderTotal(
    tableCart.map((c) => ({ price: c.unitPrice, quantity: c.quantity }))
  );

  return (
    <div className="min-h-screen flex flex-col bg-white">
      <TopNavbar />

      <main className={`flex-1 ${roleView === 'guest' ? 'pb-20 sm:pb-0' : ''}`}>
        {roleView === 'landing' && <LandingScreen />}

        {roleView === 'guest' && (
          <>
            {entryNotice && (
              <div className="bg-[#f4eef5] text-[#231a26] px-4 sm:px-6 py-2.5">
                <div className="max-w-[1440px] mx-auto flex items-center justify-between gap-3 text-xs sm:text-sm">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-[#4b1d52] shrink-0" />
                    <span>{entryNotice}</span>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    {!live && (
                      <button
                        type="button"
                        onClick={leaveTable}
                        className="text-xs font-semibold text-[#4b1d52] hover:underline cursor-pointer"
                      >
                        Change table
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setEntryNotice(null)}
                      aria-label="Dismiss banner"
                      className="p-1 rounded hover:bg-[#f4eef5] cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            )}
            {guestTab === 'menu' && (
              <>
                <PlateMenu />
                {mobileCartCount > 0 && (
                  <div className="lg:hidden sticky bottom-20 sm:bottom-3 z-30 mx-3 rounded-full bg-[#231a26] text-white pl-6 pr-2 py-2 flex items-center justify-between gap-4">
                    <div>
                      <p className="text-xs text-white/75">
                        {mobileCartCount} {mobileCartCount === 1 ? 'dish' : 'dishes'}
                      </p>
                      <p className="font-mono-nums text-sm font-bold text-[#f0a500]">
                        {fmt(mobileSubtotal)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setGuestTab('cart')}
                      className="px-5 py-2 rounded-full bg-white text-[#231a26] text-sm font-semibold cursor-pointer"
                    >
                      See order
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

export default function App() {
  const host = currentHost();
  const path = typeof window === 'undefined' ? '/' : window.location.pathname;
  if (host.kind === 'team' && LIVE_BACKEND) {
    return (
      <ErrorBoundary>
        <TeamApp />
      </ErrorBoundary>
    );
  }
  // The public site shows the sales page; the old demo now lives at /demo.
  if (host.kind === 'public' && LIVE_BACKEND && !(path === '/demo' || path.startsWith('/demo/'))) {
    return (
      <ErrorBoundary>
        <PublicSite />
      </ErrorBoundary>
    );
  }
  // Real restaurant addresses use the live backend. Everything else (localhost, /demo) still shows the demo.
  if ((host.kind === 'staff' || host.kind === 'guest') && LIVE_BACKEND) {
    return (
      <ErrorBoundary>
        {host.kind === 'guest' ? <LiveGuestApp slug={host.slug} /> : <LiveStaffApp slug={host.slug} />}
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
