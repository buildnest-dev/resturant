import React, { useState } from 'react';
import { X, Clock, Check } from 'lucide-react';
import { MenuItem, fmt, useRestaurant } from '../lib/store';
import { DishPhoto } from './DishPhoto';
import { VegBadge } from './VegBadge';

interface DishCustomModalProps {
  item: MenuItem;
  onClose: () => void;
}

const ADDONS_BY_CATEGORY = {
  Drinks: [
    { label: 'Extra Mint & Lime', price: 20 },
    { label: 'Vanilla Ice Cream Scoop', price: 45 },
  ],
  Meals: [
    { label: 'Extra Butter', price: 25 },
    { label: 'Extra Mozzarella', price: 45 },
    { label: 'Roasted Papad Side', price: 30 },
  ],
  Desserts: [
    { label: 'Vanilla Ice Cream Scoop', price: 45 },
    { label: 'Warm Chocolate Sauce', price: 35 },
  ],
};

export const DishCustomModal: React.FC<DishCustomModalProps> = ({ item, onClose }) => {
  const { activeTable, addToCart } = useRestaurant();
  const [portion, setPortion] = useState<'Regular' | 'Large'>('Regular');
  const [spice, setSpice] = useState<'Mild' | 'Medium' | 'Spicy'>('Medium');
  const [selectedAddons, setSelectedAddons] = useState<string[]>([]);
  const [note, setNote] = useState('');

  const portionExtra = portion === 'Large' ? Math.round(item.price * 0.35) : 0;
  const availableAddons = ADDONS_BY_CATEGORY[item.category];
  const addonsExtra = availableAddons
    .filter((a) => selectedAddons.includes(a.label))
    .reduce((s, a) => s + a.price, 0);

  const finalPrice = item.price + portionExtra + addonsExtra;

  const toggleAddon = (label: string) => {
    setSelectedAddons((prev) =>
      prev.includes(label) ? prev.filter((x) => x !== label) : [...prev, label]
    );
  };

  const handleAdd = () => {
    const parts: string[] = [];
    if (portion === 'Large') parts.push('Large');
    if (item.category === 'Meals') parts.push(spice);
    if (selectedAddons.length > 0) parts.push(...selectedAddons);

    addToCart(activeTable, item.id, {
      unitPrice: finalPrice,
      customization: parts.join(' · '),
      note: note.trim() || undefined,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-[#f6f1e7] text-[#172828] rounded-2xl max-w-md w-full overflow-hidden shadow-2xl border border-[#07292a]/15"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="relative h-48 bg-[#e8dec5]">
          <DishPhoto
            src={item.image}
            alt={item.name}
            category={item.category}
            className="w-full h-full"
            rounded="rounded-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dish customization"
            className="absolute top-3 right-3 w-8 h-8 rounded-full bg-[#07292a]/85 text-[#f5eedc] flex items-center justify-center hover:bg-[#07292a] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-5 max-h-[65vh] overflow-y-auto">
          <div>
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2">
                <VegBadge veg={item.veg} size="md" />
                <h3 className="font-display text-2xl font-semibold">{item.name}</h3>
              </div>
              <span className="font-mono-nums text-lg font-bold text-[#07292a]">
                {fmt(item.price)}
              </span>
            </div>
            <p className="text-sm text-[#5a6a69] mt-1.5 leading-relaxed">
              {item.description}
            </p>
            <div className="mt-2 flex items-center gap-3 text-xs text-[#5a6a69]">
              <span className="inline-flex items-center gap-1">
                <Clock className="w-3.5 h-3.5" />
                <span>~{item.prepMinutes} mins</span>
              </span>
              {item.allergens.length > 0 && (
                <span>Contains: {item.allergens.join(', ')}</span>
              )}
            </div>
          </div>

          {/* Portion Size */}
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#5a6a69] mb-2">
              Portion size
            </p>
            <div className="grid grid-cols-2 gap-2">
              {(['Regular', 'Large'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPortion(p)}
                  className={`py-2 px-3 rounded-lg border text-xs font-semibold flex items-center justify-between cursor-pointer transition-colors ${
                    portion === p
                      ? 'bg-[#07292a] text-[#f5eedc] border-[#07292a]'
                      : 'bg-white border-[#07292a]/15 text-[#172828]'
                  }`}
                >
                  <span>{p}</span>
                  <span className="font-mono-nums">
                    {p === 'Regular' ? 'Included' : `+${fmt(Math.round(item.price * 0.35))}`}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Spice Level for Meals */}
          {item.category === 'Meals' && (
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#5a6a69] mb-2">
                Spice preference
              </p>
              <div className="grid grid-cols-3 gap-2">
                {(['Mild', 'Medium', 'Spicy'] as const).map((level) => (
                  <button
                    key={level}
                    type="button"
                    onClick={() => setSpice(level)}
                    className={`py-2 rounded-lg border text-xs font-semibold cursor-pointer transition-colors ${
                      spice === level
                        ? 'bg-[#07292a] text-[#e9b938] border-[#07292a]'
                        : 'bg-white border-[#07292a]/15 text-[#172828]'
                    }`}
                  >
                    {level}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Add-ons */}
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#5a6a69] mb-2">
              Optional add-ons
            </p>
            <div className="space-y-1.5">
              {availableAddons.map((addon) => {
                const checked = selectedAddons.includes(addon.label);
                return (
                  <button
                    key={addon.label}
                    type="button"
                    onClick={() => toggleAddon(addon.label)}
                    className={`w-full py-2 px-3 rounded-lg border text-xs flex items-center justify-between cursor-pointer transition-colors ${
                      checked
                        ? 'bg-[#07292a]/8 border-[#07292a] text-[#07292a] font-semibold'
                        : 'bg-white border-[#07292a]/12 text-[#172828]'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2">
                      <span
                        className={`w-4 h-4 rounded border flex items-center justify-center ${
                          checked
                            ? 'bg-[#07292a] border-[#07292a] text-[#e9b938]'
                            : 'border-[#07292a]/30'
                        }`}
                      >
                        {checked && <Check className="w-3 h-3" />}
                      </span>
                      <span>{addon.label}</span>
                    </span>
                    <span className="font-mono-nums">+{fmt(addon.price)}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Special request (e.g. no ice, less oil)"
            className="w-full bg-white border border-[#07292a]/15 rounded-lg px-3 py-2 text-xs focus:outline-none focus:border-[#07292a]"
          />

          <button
            type="button"
            disabled={item.soldOut}
            onClick={handleAdd}
            className="w-full py-3 rounded-lg bg-[#e9b938] hover:bg-[#d8a728] text-[#07292a] font-semibold text-sm transition-colors cursor-pointer disabled:opacity-50"
          >
            {item.soldOut ? 'Currently sold out' : `Add to table · ${fmt(finalPrice)}`}
          </button>
        </div>
      </div>
    </div>
  );
};
