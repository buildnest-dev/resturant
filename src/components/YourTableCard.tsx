import React, { useMemo, useState } from 'react';

import { Bell, Droplets, Minus, Plus, Check } from 'lucide-react';
import { fmt, orderTotal, useRestaurant } from '../lib/store';

export const YourTableCard: React.FC<{ onOpenGroupModal?: () => void }> = ({ onOpenGroupModal }) => {
  const {
    menu,
    activeTable,
    tables,
    carts,
    addToCart,
    updateCartQty,
    addRequest,
    setGuestTab,
  } = useRestaurant();

  const [sentBell, setSentBell] = useState<string | null>(null);

  const tableState = tables.find((t) => t.number === activeTable) ?? tables[0];
  const tableCart = carts[activeTable] ?? [];

  const cartWithDetails = useMemo(() => {
    return tableCart
      .map((c) => {
        const item = menu.find((m) => m.id === c.menuItemId);
        return item ? { ...c, item } : null;
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }, [tableCart, menu]);

  const subtotal = useMemo(
    () => orderTotal(cartWithDetails.map((c) => ({ price: c.unitPrice, quantity: c.quantity }))),
    [cartWithDetails]
  );

  // Smart dish pairing suggestion based on what's currently on the plate
  const pairingSuggestion = useMemo(() => {
    const idsInCart = new Set(cartWithDetails.map((c) => c.item.id));
    if (idsInCart.size === 0) return null;

    if (
      (idsInCart.has('paneer-butter-masala') || idsInCart.has('chicken-biryani')) &&
      !idsInCart.has('butter-naan')
    ) {
      return menu.find((m) => m.id === 'butter-naan' && !m.soldOut) ?? null;
    }
    if (!idsInCart.has('mint-mojito') && cartWithDetails.some((c) => c.item.category === 'Meals')) {
      return menu.find((m) => m.id === 'mint-mojito' && !m.soldOut) ?? null;
    }
    if (!idsInCart.has('chocolate-brownie') && cartWithDetails.length >= 2) {
      return menu.find((m) => m.id === 'chocolate-brownie' && !m.soldOut) ?? null;
    }
    return null;
  }, [cartWithDetails, menu]);

  const handleQuickBell = (label: string) => {
    addRequest(activeTable, label);
    setSentBell(label);
    window.setTimeout(() => {
      setSentBell((curr) => (curr === label ? null : curr));
    }, 2200);
  };

  return (
    <div
      className="bg-[#f4eef5] text-[#231a26] rounded-[26px] p-5"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-display text-2xl font-semibold text-[#231a26]">
          Your table
        </h3>
        {tableState.groupMode && onOpenGroupModal ? (
          <button
            type="button"
            onClick={onOpenGroupModal}
            className="text-xs font-medium text-[#4b1d52] hover:underline cursor-pointer"
          >
            {tableState.activeDiner} ordering
          </button>
        ) : (
          <span className="text-xs text-[#75697a]">Table {activeTable}</span>
        )}
      </div>

      {cartWithDetails.length === 0 && <p className="my-4 text-sm text-[#75697a]">Add a dish to start your order.</p>}

      {/* Itemized Cart Lines */}
      {cartWithDetails.length > 0 && (
        <div className="mt-2 mb-3 max-h-44 overflow-y-auto divide-y divide-[#4b1d52]/10 pr-1">
          {cartWithDetails.map(({ cartKey, item, quantity, customization, addedBy }) => (
            <div
              key={cartKey}
              className="py-2 flex items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <p className="text-sm font-medium text-[#231a26] truncate">
                  {item.name}
                </p>
                {(customization || addedBy) && (
                  <p className="text-[11px] text-[#4b1d52]/85 truncate">
                    {[customization, addedBy].filter(Boolean).join(' · ')}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => updateCartQty(activeTable, cartKey, -1)}
                  aria-label={`Decrease ${item.name}`}
                  className="w-6 h-6 rounded-full border border-[#4b1d52]/30 hover:bg-white flex items-center justify-center text-[#231a26] cursor-pointer"
                >
                  <Minus className="w-3 h-3" />
                </button>
                <span className="font-mono-nums text-xs font-semibold min-w-[16px] text-center">
                  {quantity}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    addToCart(activeTable, item.id, {
                      unitPrice: cartWithDetails.find((x) => x.cartKey === cartKey)?.unitPrice,
                      customization,
                    })
                  }
                  aria-label={`Increase ${item.name}`}
                  className="w-6 h-6 rounded-full border border-[#4b1d52]/30 hover:bg-white flex items-center justify-center text-[#231a26] cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Smart Pairing Suggestion */}
      {pairingSuggestion && (
        <div className="mb-3 p-2.5 rounded-lg bg-white border border-[#4b1d52]/10 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[10px] uppercase tracking-wider text-[#4b1d52]/90 font-semibold">
              Pairs well
            </p>
            <p className="text-xs text-[#231a26] truncate">
              {pairingSuggestion.name} · {fmt(pairingSuggestion.price)}
            </p>
          </div>
          <button
            type="button"
            onClick={() => addToCart(activeTable, pairingSuggestion.id)}
            className="px-2.5 py-1 rounded bg-[#4b1d52] text-white text-[11px] font-bold hover:bg-[#381540] shrink-0 cursor-pointer"
          >
            + Add
          </button>
        </div>
      )}

      {/* Total + Review CTA */}
      <div className="pt-3 border-t border-[#4b1d52]/15 flex items-center justify-between">
        <span className="text-sm text-[#75697a]">Total, before tax</span>
        <span className="font-mono-nums text-lg font-bold text-[#231a26]">
          {fmt(subtotal)}
        </span>
      </div>

      <button
        type="button"
        onClick={() => setGuestTab('cart')}
        className="mt-4 w-full py-3 rounded-lg bg-[#4b1d52] hover:bg-[#381540] active:scale-[0.99] text-white font-semibold text-sm transition-all cursor-pointer"
      >
        Review and order
      </button>

      {/* Quick Table Call Bell */}
      <div className="mt-3 pt-3 border-t border-[#4b1d52]/10 grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => handleQuickBell('Call Waiter')}
          className="py-1.5 px-2.5 rounded-lg bg-white hover:bg-white border border-[#4b1d52]/10 text-[11px] font-medium text-[#75697a] flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
        >
          {sentBell === 'Call Waiter' ? (
            <Check className="w-3.5 h-3.5 text-[#4b1d52]" />
          ) : (
            <Bell className="w-3.5 h-3.5 text-[#4b1d52]" />
          )}
          <span>{sentBell === 'Call Waiter' ? 'Waiter notified' : 'Call waiter'}</span>
        </button>
        <button
          type="button"
          onClick={() => handleQuickBell('Chilled Water')}
          className="py-1.5 px-2.5 rounded-lg bg-white hover:bg-white border border-[#4b1d52]/10 text-[11px] font-medium text-[#75697a] flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
        >
          {sentBell === 'Chilled Water' ? (
            <Check className="w-3.5 h-3.5 text-[#4b1d52]" />
          ) : (
            <Droplets className="w-3.5 h-3.5 text-[#4b1d52]" />
          )}
          <span>{sentBell === 'Chilled Water' ? 'Water sent' : 'Water'}</span>
        </button>
      </div>
    </div>
  );
};
