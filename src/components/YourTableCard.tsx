import React, { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Bell, Droplets, Minus, Plus, UtensilsCrossed, Check } from 'lucide-react';
import { fmt, orderTotal, useRestaurant } from '../lib/store';

interface YourTableCardProps {
  onOpenGroupModal?: () => void;
  variant?: 'onCream' | 'onTeal';
}

export const YourTableCard: React.FC<YourTableCardProps> = ({
  onOpenGroupModal,
  variant = 'onCream',
}) => {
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

  const plateItems = cartWithDetails.slice(0, 6);

  return (
    <div
      className={`text-[#f4eef5] rounded-2xl p-6 transition-colors ${
        variant === 'onTeal'
          ? 'bg-[#2f1134]/95 border border-[#f0a500]/30 shadow-[0_24px_60px_rgba(0,0,0,0.45)]'
          : 'bg-[#4b1d52] shadow-[0_20px_50px_rgba(75,29,82,0.22)]'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-display text-2xl font-semibold text-[#f4eef5]">
          Your table
        </h3>
        {tableState.groupMode && onOpenGroupModal ? (
          <button
            type="button"
            onClick={onOpenGroupModal}
            className="text-xs font-medium text-[#f0a500] hover:underline cursor-pointer"
          >
            {tableState.activeDiner} ordering
          </button>
        ) : (
          <span className="text-xs text-[#f4eef5]/60">Table {activeTable}</span>
        )}
      </div>

      {/* Golden Brass Plate */}
      <div className="my-5 flex justify-center">
        <div className="w-44 h-44 sm:w-48 sm:h-48 rounded-full brass-plate p-3 flex items-center justify-center relative">
          <div className="w-full h-full rounded-full brass-plate-inner flex items-center justify-center relative">
            {plateItems.length === 0 ? (
              <p className="text-xs text-center text-[#3d2b07]/85 font-medium px-6 leading-relaxed select-none">
                Add a dish to lay your table
              </p>
            ) : (
              <AnimatePresence>
                {plateItems.map((entry, idx) => {
                  const total = plateItems.length;
                  const angle = total === 1 ? -90 : -90 + (idx * 360) / total;
                  const rad = (angle * Math.PI) / 180;
                  const radius = total === 1 ? 0 : 46;
                  const x = Math.cos(rad) * radius;
                  const y = Math.sin(rad) * radius;

                  return (
                    <motion.div
                      key={entry.cartKey}
                      initial={{ scale: 0.4, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1, x, y }}
                      exit={{ scale: 0.4, opacity: 0 }}
                      transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
                      title={`${entry.item.name} × ${entry.quantity}`}
                      className="absolute w-14 h-14 rounded-full border-2 border-[#f4eef5] shadow-[0_6px_14px_rgba(0,0,0,0.35)] overflow-hidden bg-[#f4eef5]"
                    >
                      {entry.item.image ? (
                        <img
                          src={entry.item.image}
                          alt={entry.item.name}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex flex-col items-center justify-center bg-[#f4eef5] text-[#4b1d52] p-1">
                          <UtensilsCrossed className="w-3.5 h-3.5 opacity-70" />
                          <span className="text-[8px] font-semibold leading-tight text-center line-clamp-1 mt-0.5">
                            {entry.item.name.split(' ')[0]}
                          </span>
                        </div>
                      )}
                    </motion.div>
                  );
                })}
              </AnimatePresence>
            )}
          </div>
        </div>
      </div>

      {/* Itemized Cart Lines */}
      {cartWithDetails.length > 0 && (
        <div className="mt-2 mb-3 max-h-44 overflow-y-auto divide-y divide-white/10 pr-1">
          {cartWithDetails.map(({ cartKey, item, quantity, customization, addedBy }) => (
            <div
              key={cartKey}
              className="py-2 flex items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <p className="text-sm font-medium text-[#f4eef5] truncate">
                  {item.name}
                </p>
                {(customization || addedBy) && (
                  <p className="text-[11px] text-[#f0a500]/85 truncate">
                    {[customization, addedBy].filter(Boolean).join(' · ')}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => updateCartQty(activeTable, cartKey, -1)}
                  aria-label={`Decrease ${item.name}`}
                  className="w-6 h-6 rounded-full border border-white/25 hover:bg-white/10 flex items-center justify-center text-[#f4eef5] cursor-pointer"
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
                  className="w-6 h-6 rounded-full border border-white/25 hover:bg-white/10 flex items-center justify-center text-[#f4eef5] cursor-pointer"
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
        <div className="mb-3 p-2.5 rounded-lg bg-white/[0.06] border border-white/10 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[10px] uppercase tracking-wider text-[#f0a500]/90 font-semibold">
              Pairs well
            </p>
            <p className="text-xs text-[#f4eef5] truncate">
              {pairingSuggestion.name} · {fmt(pairingSuggestion.price)}
            </p>
          </div>
          <button
            type="button"
            onClick={() => addToCart(activeTable, pairingSuggestion.id)}
            className="px-2.5 py-1 rounded bg-[#f0a500] text-[#4b1d52] text-[11px] font-bold hover:bg-[#d99400] shrink-0 cursor-pointer"
          >
            + Add
          </button>
        </div>
      )}

      {/* Total + Review CTA */}
      <div className="pt-3 border-t border-white/15 flex items-center justify-between">
        <span className="text-sm text-[#f4eef5]/85">Total, before tax</span>
        <span className="font-mono-nums text-lg font-bold text-[#f4eef5]">
          {fmt(subtotal)}
        </span>
      </div>

      <button
        type="button"
        onClick={() => setGuestTab('cart')}
        className="mt-4 w-full py-3 rounded-lg bg-[#f0a500] hover:bg-[#d99400] active:scale-[0.99] text-[#4b1d52] font-semibold text-sm transition-all cursor-pointer"
      >
        Review and order
      </button>

      {/* Quick Table Call Bell */}
      <div className="mt-3 pt-3 border-t border-white/10 grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => handleQuickBell('Call Waiter')}
          className="py-1.5 px-2.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-[11px] font-medium text-[#f4eef5]/90 flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
        >
          {sentBell === 'Call Waiter' ? (
            <Check className="w-3.5 h-3.5 text-[#f0a500]" />
          ) : (
            <Bell className="w-3.5 h-3.5 text-[#f0a500]" />
          )}
          <span>{sentBell === 'Call Waiter' ? 'Waiter notified' : 'Call waiter'}</span>
        </button>
        <button
          type="button"
          onClick={() => handleQuickBell('Chilled Water')}
          className="py-1.5 px-2.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-[11px] font-medium text-[#f4eef5]/90 flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
        >
          {sentBell === 'Chilled Water' ? (
            <Check className="w-3.5 h-3.5 text-[#f0a500]" />
          ) : (
            <Droplets className="w-3.5 h-3.5 text-[#f0a500]" />
          )}
          <span>{sentBell === 'Chilled Water' ? 'Water sent' : 'Water'}</span>
        </button>
      </div>
    </div>
  );
};
