/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { RestaurantProvider, fmt, orderTotal, useRestaurant } from './lib/store';
import { TopNavbar } from './components/TopNavbar';
import { MenuFlipBook } from './components/MenuFlipBook';
import { LandingScreen } from './components/LandingScreen';
import { ErrorBoundary } from './components/ErrorBoundary';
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

const ZaqsaAppContent: React.FC = () => {
  const { roleView, guestTab, setGuestTab, activeTable, carts } = useRestaurant();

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

        {roleView === 'staff' && <StaffScreen />}
        {roleView === 'chef' && <ChefScreen />}
        {roleView === 'cashier' && <CashierScreen />}
        {roleView === 'manager' && <ManagerScreen />}
      </main>
    </div>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <RestaurantProvider>
        <ZaqsaAppContent />
      </RestaurantProvider>
    </ErrorBoundary>
  );
}
