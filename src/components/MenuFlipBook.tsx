import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  Minus,
  Search,
  X,
  Mic,
  MicOff,
  Users,
  Check,
  RotateCcw,
} from 'lucide-react';
import { Allergen, MenuItem, fmt, useRestaurant } from '../lib/store';
import { playPageFlipSound } from '../lib/sound';
import { VegBadge } from './VegBadge';
import { DishPhoto } from './DishPhoto';
import { YourTableCard } from './YourTableCard';
import { DishCustomModal } from './DishCustomModal';

const BOOK_TRANSITION = {
  duration: 0.9,
  ease: [0.22, 1, 0.36, 1] as const,
};

const MOBILE_PAGE_TRANSITION = {
  duration: 0.85,
  ease: [0.22, 1, 0.36, 1] as const,
};

const ALLERGENS: Allergen[] = ['Nuts', 'Dairy', 'Gluten'];

export const MenuFlipBook: React.FC = () => {
  const {
    restaurantName,
    menu,
    activeTable,
    tables,
    carts,
    soundEnabled,
    addToCart,
    updateCartQty,
    setGuestTab,
    toggleGroupMode,
    addDinerToTable,
    setActiveDiner,
  } = useRestaurant();

  const [flippedCount, setFlippedCount] = useState<number>(0);
  const [turningIndex, setTurningIndex] = useState<number | null>(null);

  const [mobilePage, setMobilePage] = useState<number>(0);
  const [mobileTurning, setMobileTurning] = useState<number | null>(null);

  // Filters inside the book
  const [bookQuery, setBookQuery] = useState('');
  const [avoidAllergens, setAvoidAllergens] = useState<Allergen[]>([]);
  const [pureVegOnly, setPureVegOnly] = useState(false);
  const [bestsellerOnly, setBestsellerOnly] = useState(false);
  const [under150Only, setUnder150Only] = useState(false);

  const [listening, setListening] = useState(false);
  const [voiceNote, setVoiceNote] = useState<string | null>(null);
  const [groupModalOpen, setGroupModalOpen] = useState(false);
  const [newDinerName, setNewDinerName] = useState('');
  const [customizingItem, setCustomizingItem] = useState<MenuItem | null>(null);

  const touchStartX = useRef<number | null>(null);
  const timersRef = useRef<number[]>([]);

  useEffect(() => {
    return () => {
      timersRef.current.forEach((id) => window.clearTimeout(id));
    };
  }, []);

  const clearScheduled = () => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  };

  const tableState = tables.find((t) => t.number === activeTable) ?? tables[0];

  const toggleAllergen = (a: Allergen) => {
    setAvoidAllergens((prev) =>
      prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]
    );
  };

  const handleVoiceSearch = () => {
    const win = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        maxAlternatives: number;
        start: () => void;
        stop: () => void;
        onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        maxAlternatives: number;
        start: () => void;
        stop: () => void;
        onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
        onerror: (() => void) | null;
        onend: (() => void) | null;
      };
    };

    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) {
      setVoiceNote('Voice search is not supported in this browser.');
      window.setTimeout(() => setVoiceNote(null), 2600);
      return;
    }

    if (listening) {
      setListening(false);
      return;
    }

    try {
      const rec = new SpeechRec();
      rec.lang = 'en-IN';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      setListening(true);
      setVoiceNote('Listening…');
      rec.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript ?? '';
        if (transcript) {
          setBookQuery(transcript);
          setVoiceNote(`Heard "${transcript}"`);
        }
        setListening(false);
        window.setTimeout(() => setVoiceNote(null), 2000);
      };
      rec.onerror = () => {
        setListening(false);
        setVoiceNote('Try typing to search.');
        window.setTimeout(() => setVoiceNote(null), 2200);
      };
      rec.onend = () => {
        setListening(false);
      };
      rec.start();
    } catch {
      setListening(false);
    }
  };

  const matchesBookFilters = (item: MenuItem) => {
    if (pureVegOnly && !item.veg) return false;
    if (bestsellerOnly && !item.bestseller) return false;
    if (under150Only && item.price > 150) return false;

    const q = bookQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      item.name.toLowerCase().includes(q) ||
      item.description.toLowerCase().includes(q) ||
      item.category.toLowerCase().includes(q)
    );
  };

  const drinks = menu.filter((m) => m.category === 'Drinks' && matchesBookFilters(m));
  const meals = menu.filter((m) => m.category === 'Meals' && matchesBookFilters(m));
  const desserts = menu.filter((m) => m.category === 'Desserts' && matchesBookFilters(m));
  const tableCart = carts[activeTable] ?? [];

  const flipStep = (next: number, prev: number) => {
    const sheetIdx = next > prev ? prev : next;
    setTurningIndex(sheetIdx);
    setFlippedCount(next);
    if (soundEnabled) playPageFlipSound();

    const clearId = window.setTimeout(() => {
      setTurningIndex((curr) => (curr === sheetIdx ? null : curr));
    }, 920);
    timersRef.current.push(clearId);
  };

  const flipTo = (target: number) => {
    const clamped = Math.max(0, Math.min(3, target));
    if (clamped === flippedCount) return;

    clearScheduled();

    const step = clamped > flippedCount ? 1 : -1;
    const stepsCount = Math.abs(clamped - flippedCount);

    for (let i = 0; i < stepsCount; i++) {
      const fromVal = flippedCount + i * step;
      const toVal = fromVal + step;
      const delay = i * 210;
      const tId = window.setTimeout(() => {
        flipStep(toVal, fromVal);
      }, delay);
      timersRef.current.push(tId);
    }
  };

  const flipMobileTo = (target: number) => {
    const clamped = Math.max(0, Math.min(5, target));
    if (clamped === mobilePage) return;

    const turningIdx = clamped > mobilePage ? mobilePage : clamped;
    setMobileTurning(turningIdx);
    setMobilePage(clamped);
    if (soundEnabled) playPageFlipSound();

    const clearId = window.setTimeout(() => {
      setMobileTurning((curr) => (curr === turningIdx ? null : curr));
    }, 860);
    timersRef.current.push(clearId);
  };

  const renderBookDish = (item: MenuItem) => {
    const itemEntries = tableCart.filter((c) => c.menuItemId === item.id);
    const inCartQty = itemEntries.reduce((s, c) => s + c.quantity, 0);
    const lastCartKey = itemEntries[itemEntries.length - 1]?.cartKey;
    const flagged = item.allergens.filter((a) => avoidAllergens.includes(a));
    const hasConflict = flagged.length > 0;

    return (
      <div
        key={item.id}
        onClick={(e) => {
          e.stopPropagation();
          if (!item.soldOut) setCustomizingItem(item);
        }}
        className={`py-2.5 border-b border-[#07292a]/10 last:border-b-0 flex items-center gap-3 transition-colors ${
          item.soldOut
            ? 'opacity-55'
            : hasConflict
            ? 'opacity-55 bg-amber-900/[0.04] -mx-2 px-2 rounded-lg cursor-pointer'
            : 'hover:bg-[#07292a]/[0.04] -mx-2 px-2 rounded-lg cursor-pointer'
        }`}
      >
        <div className="w-12 h-12 rounded-lg overflow-hidden shrink-0 border border-[#07292a]/15 bg-[#e8dec5]">
          <DishPhoto
            src={item.image}
            alt={item.name}
            category={item.category}
            className="w-full h-full"
            rounded="rounded-none"
          />
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <VegBadge veg={item.veg} />
              <span className="font-semibold text-[13.5px] text-[#172828] truncate">
                {item.name}
              </span>
              {item.bestseller && (
                <span className="text-[10px] font-semibold text-[#9a6b0d] shrink-0">
                  · Bestseller
                </span>
              )}
            </div>
            <span className="font-mono-nums text-[13px] font-semibold text-[#172828] shrink-0">
              {fmt(item.price)}
            </span>
          </div>

          <div className="mt-1 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[11px] text-[#5a6a69] line-clamp-1">
                {item.description}
              </p>
              {hasConflict && (
                <p className="text-[10px] font-medium text-amber-800">
                  Contains {flagged.join(', ')}
                </p>
              )}
            </div>

            <div className="shrink-0">
              {item.soldOut ? (
                <span className="text-[11px] font-medium text-[#7b6c5a]">Sold out</span>
              ) : inCartQty > 0 && lastCartKey ? (
                <div
                  className="inline-flex items-center gap-1 bg-white/85 border border-[#07292a]/20 rounded-md px-1 py-0.5"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={() => updateCartQty(activeTable, lastCartKey, -1)}
                    aria-label={`Remove one ${item.name}`}
                    className="w-5 h-5 rounded flex items-center justify-center text-[#07292a] hover:bg-[#07292a]/10 cursor-pointer"
                  >
                    <Minus className="w-3 h-3" />
                  </button>
                  <span className="font-mono-nums text-xs font-bold text-[#07292a] min-w-[14px] text-center">
                    {inCartQty}
                  </span>
                  <button
                    type="button"
                    onClick={() => addToCart(activeTable, item.id)}
                    aria-label={`Add one more ${item.name}`}
                    className="w-5 h-5 rounded flex items-center justify-center text-[#07292a] hover:bg-[#07292a]/10 cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    addToCart(activeTable, item.id);
                  }}
                  className="px-2.5 py-1 rounded-md border border-[#07292a]/25 bg-white/85 hover:bg-[#07292a] hover:text-[#f5eedc] text-[#07292a] text-[10.5px] font-bold tracking-wide transition-colors cursor-pointer whitespace-nowrap"
                >
                  ADD
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  };

  const CoverFace = (
    <div className="w-full h-full bg-[#07292a] border-2 border-[#e9b938] p-2.5 shadow-[0_28px_64px_rgba(0,0,0,0.45)]">
      <div className="w-full h-full border border-[#e9b938]/75 flex flex-col items-center justify-center text-center px-8 py-10">
        <h1 className="font-display text-4xl sm:text-[2.6rem] font-semibold leading-[1.08] tracking-tight text-[#f5eedc] text-balance">
          {restaurantName}
        </h1>
        <p className="mt-4 text-sm sm:text-[15px] text-[#f5eedc]/80 leading-relaxed max-w-[230px]">
          Fresh food, ordered from your table.
        </p>
        <button
          type="button"
          onClick={() => {
            flipTo(1);
            flipMobileTo(1);
          }}
          className="mt-8 bg-[#e9b938] hover:bg-[#d8a728] active:scale-[0.98] text-[#07292a] font-semibold text-sm sm:text-[15px] px-7 py-3 rounded-md transition-all shadow-md cursor-pointer whitespace-nowrap"
        >
          Open the menu
        </button>
      </div>
    </div>
  );

  const InsideFace = (
    <div className="w-full h-full book-page-left text-[#172828] p-6 sm:p-7 flex flex-col justify-between border border-[#d9ccb0]">
      <div className="space-y-3 overflow-y-auto pr-1">
        <h2 className="font-display text-3xl font-semibold text-[#172828] pb-2.5 border-b border-[#07292a]/12">
          Inside
        </h2>

        {/* Search + Speak inside book */}
        <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-[#5a6a69] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={bookQuery}
              onChange={(e) => setBookQuery(e.target.value)}
              placeholder="Search dishes"
              aria-label="Search dishes"
              className="w-full bg-white/85 border border-[#07292a]/15 focus:border-[#07292a] focus:outline-none rounded-lg pl-8 pr-7 py-1.5 text-xs text-[#172828] placeholder:text-[#7c8583]"
            />
            {bookQuery && (
              <button
                type="button"
                onClick={() => setBookQuery('')}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-[#5a6a69] cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={handleVoiceSearch}
            aria-label="Speak to search dishes"
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${
              listening
                ? 'bg-[#07292a] text-[#e9b938] border-[#07292a]'
                : 'bg-white/85 border-[#07292a]/15 text-[#172828]'
            }`}
          >
            {listening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
            <span>Speak</span>
          </button>
        </div>

        {voiceNote && (
          <p className="text-[11px] font-medium text-[#07292a]">{voiceNote}</p>
        )}

        {/* Quick Dietary / Price Toggles */}
        <div className="flex flex-wrap items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            onClick={() => setPureVegOnly((v) => !v)}
            className={`px-2.5 py-1 rounded-md border text-[11px] font-medium cursor-pointer transition-colors ${
              pureVegOnly
                ? 'bg-[#1b7a43] text-white border-[#1b7a43]'
                : 'bg-white/80 border-[#07292a]/15 text-[#172828]'
            }`}
          >
            Pure Veg
          </button>
          <button
            type="button"
            onClick={() => setBestsellerOnly((v) => !v)}
            className={`px-2.5 py-1 rounded-md border text-[11px] font-medium cursor-pointer transition-colors ${
              bestsellerOnly
                ? 'bg-[#07292a] text-[#e9b938] border-[#07292a]'
                : 'bg-white/80 border-[#07292a]/15 text-[#172828]'
            }`}
          >
            Bestseller
          </button>
          <button
            type="button"
            onClick={() => setUnder150Only((v) => !v)}
            className={`px-2.5 py-1 rounded-md border text-[11px] font-medium cursor-pointer transition-colors ${
              under150Only
                ? 'bg-[#07292a] text-[#f5eedc] border-[#07292a]'
                : 'bg-white/80 border-[#07292a]/15 text-[#172828]'
            }`}
          >
            Under ₹150
          </button>
        </div>

        {/* Allergen Filter + Order Together */}
        <div className="flex flex-wrap items-center justify-between gap-2" onClick={(e) => e.stopPropagation()}>
          <div className="flex flex-wrap items-center gap-1">
            <span className="text-[11px] font-medium text-[#5a6a69] mr-0.5">I avoid</span>
            {ALLERGENS.map((a) => {
              const active = avoidAllergens.includes(a);
              return (
                <button
                  key={a}
                  type="button"
                  onClick={() => toggleAllergen(a)}
                  className={`px-2 py-0.5 rounded border text-[11px] font-medium cursor-pointer transition-colors ${
                    active
                      ? 'bg-[#07292a] text-[#f5eedc] border-[#07292a]'
                      : 'bg-white/80 border-[#07292a]/15 text-[#172828]'
                  }`}
                >
                  {a}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setGroupModalOpen(true)}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-[11px] font-medium cursor-pointer transition-colors ${
              tableState.groupMode
                ? 'bg-[#07292a] text-[#e9b938] border-[#07292a]'
                : 'bg-white/80 border-[#07292a]/15 text-[#172828]'
            }`}
          >
            <Users className="w-3 h-3" />
            <span>{tableState.groupMode ? `Together (${tableState.diners.length})` : 'Order together'}</span>
          </button>
        </div>

        <div className="divide-y divide-[#07292a]/10 pt-1">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              flipTo(1);
              flipMobileTo(2);
            }}
            className="w-full py-2.5 flex items-center justify-between text-left hover:bg-[#07292a]/[0.04] px-2 -mx-2 rounded transition-colors cursor-pointer"
          >
            <div>
              <span className="font-semibold text-[15px] text-[#07292a]">Drinks</span>
              <span className="ml-2 text-xs text-[#5a6a69]">({drinks.length})</span>
            </div>
            <span className="font-mono-nums text-sm text-[#5a6a69]">2</span>
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              flipTo(2);
              flipMobileTo(3);
            }}
            className="w-full py-2.5 flex items-center justify-between text-left hover:bg-[#07292a]/[0.04] px-2 -mx-2 rounded transition-colors cursor-pointer"
          >
            <div>
              <span className="font-medium text-[15px] text-[#172828]">Meals</span>
              <span className="ml-2 text-xs text-[#5a6a69]">({meals.length})</span>
            </div>
            <span className="font-mono-nums text-sm text-[#5a6a69]">3</span>
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              flipTo(2);
              flipMobileTo(4);
            }}
            className="w-full py-2.5 flex items-center justify-between text-left hover:bg-[#07292a]/[0.04] px-2 -mx-2 rounded transition-colors cursor-pointer"
          >
            <div>
              <span className="font-medium text-[15px] text-[#172828]">Desserts</span>
              <span className="ml-2 text-xs text-[#5a6a69]">({desserts.length})</span>
            </div>
            <span className="font-mono-nums text-sm text-[#5a6a69]">4</span>
          </button>
        </div>
      </div>

      <div className="pt-3 flex items-center justify-between text-xs text-[#6e6a60]">
        <span>Tap any dish to customize</span>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            flipTo(0);
            flipMobileTo(0);
          }}
          className="underline underline-offset-4 hover:text-[#07292a] cursor-pointer"
        >
          Close cover
        </button>
      </div>
    </div>
  );

  const DrinksFace = (
    <div className="w-full h-full book-page-right text-[#172828] p-6 sm:p-7 flex flex-col justify-between border border-[#d9ccb0]">
      <div className="flex flex-col min-h-0 flex-1">
        <div className="flex items-baseline justify-between pb-2.5 border-b border-[#07292a]/12 shrink-0">
          <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#172828]">
            Drinks
          </h2>
          <span className="text-[11px] text-[#5a6a69]">Tap page to turn</span>
        </div>

        <div className="mt-3 mb-2 h-24 rounded-lg overflow-hidden border border-[#07292a]/10 shrink-0">
          <DishPhoto
            src="/src/assets/images/dish_mint_mojito_1796466937492.jpg"
            alt="Fresh Mint Mojito"
            category="Drinks"
            className="w-full h-full"
            rounded="rounded-none"
          />
        </div>

        <div className="overflow-y-auto pr-1 flex-1">
          {drinks.length === 0 ? (
            <p className="text-xs text-[#5a6a69] py-4">No drinks match active filters.</p>
          ) : (
            drinks.map(renderBookDish)
          )}
        </div>
      </div>
      <div className="pt-2.5 flex items-center justify-between text-xs text-[#6e6a60] shrink-0">
        <span>Tap dish to customize</span>
        <span className="font-mono-nums">2</span>
      </div>
    </div>
  );

  const MealsFace = (
    <div className="w-full h-full book-page-left text-[#172828] p-6 sm:p-7 flex flex-col justify-between border border-[#d9ccb0]">
      <div className="flex flex-col min-h-0 flex-1">
        <div className="flex items-baseline justify-between pb-2.5 border-b border-[#07292a]/12 shrink-0">
          <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#172828]">
            Meals
          </h2>
          <span className="text-[11px] text-[#5a6a69]">{meals.length} dishes</span>
        </div>

        <div className="mt-2.5 mb-1.5 h-20 rounded-lg overflow-hidden border border-[#07292a]/10 shrink-0">
          <DishPhoto
            src="/src/assets/images/dish_paneer_butter_masala_1796466937927.jpg"
            alt="Paneer Butter Masala"
            category="Meals"
            className="w-full h-full"
            rounded="rounded-none"
          />
        </div>

        <div className="overflow-y-auto pr-1 flex-1">
          {meals.length === 0 ? (
            <p className="text-xs text-[#5a6a69] py-4">No meals match active filters.</p>
          ) : (
            meals.map(renderBookDish)
          )}
        </div>
      </div>
      <div className="pt-2.5 flex items-center justify-between text-xs text-[#6e6a60] shrink-0">
        <span>Freshly prepared</span>
        <span className="font-mono-nums">3</span>
      </div>
    </div>
  );

  const DessertsFace = (
    <div className="w-full h-full book-page-right text-[#172828] p-6 sm:p-7 flex flex-col justify-between border border-[#d9ccb0]">
      <div className="flex flex-col min-h-0 flex-1">
        <div className="flex items-baseline justify-between pb-2.5 border-b border-[#07292a]/12 shrink-0">
          <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#172828]">
            Desserts
          </h2>
          <span className="text-[11px] text-[#5a6a69]">Tap page to finish</span>
        </div>

        <div className="mt-3 mb-2 h-24 rounded-lg overflow-hidden border border-[#07292a]/10 shrink-0">
          <DishPhoto
            src="/src/assets/images/dish_chocolate_brownie_1796466939012.jpg"
            alt="Chocolate Brownie"
            category="Desserts"
            className="w-full h-full"
            rounded="rounded-none"
          />
        </div>

        <div className="overflow-y-auto pr-1 flex-1">
          {desserts.length === 0 ? (
            <p className="text-xs text-[#5a6a69] py-4">No desserts match active filters.</p>
          ) : (
            desserts.map(renderBookDish)
          )}
        </div>
      </div>
      <div className="pt-2.5 flex items-center justify-between text-xs text-[#6e6a60] shrink-0">
        <span>House favorites</span>
        <span className="font-mono-nums">4</span>
      </div>
    </div>
  );

  const BackCoverFace = (
    <div className="w-full h-full bg-[#f5eedc] text-[#172828] border border-[#d9ccb0] flex flex-col items-center justify-center text-center px-8 py-10">
      <h2 className="font-display text-3xl sm:text-4xl font-semibold text-[#172828]">
        Come hungry
      </h2>
      <p className="mt-3 text-sm text-[#5a6a69]">Every day, 12 noon to 11 pm</p>
      <div className="mt-8 flex flex-col gap-2.5 w-full max-w-[220px]">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setGuestTab('cart');
          }}
          className="bg-[#e9b938] hover:bg-[#d8a728] text-[#07292a] text-sm font-semibold px-6 py-2.5 rounded-lg transition-colors cursor-pointer"
        >
          Review and order
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            flipTo(1);
            flipMobileTo(2);
          }}
          className="inline-flex items-center justify-center gap-1.5 bg-[#07292a] hover:bg-[#0d3a3b] text-[#f5eedc] text-sm font-medium px-6 py-2.5 rounded-lg transition-colors cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Browse menu again</span>
        </button>
      </div>
    </div>
  );

  const sheets = [
    { front: CoverFace, back: InsideFace },
    { front: DrinksFace, back: MealsFace },
    { front: DessertsFace, back: BackCoverFace },
  ];

  const desktopShiftX =
    flippedCount === 0 ? '-25%' : flippedCount === 3 ? '25%' : '0%';

  const activeNavCategory: 'Drinks' | 'Meals' | 'Desserts' | null =
    flippedCount === 1 ? 'Drinks' : flippedCount === 2 ? 'Meals' : flippedCount === 3 ? 'Desserts' : null;

  const mobilePages = [
    CoverFace,
    InsideFace,
    DrinksFace,
    MealsFace,
    DessertsFace,
    BackCoverFace,
  ];

  const isDesktopBookOpen = flippedCount > 0;
  const isMobileBookOpen = mobilePage > 0;

  return (
    <section
      aria-label="Interactive Menu Book"
      className="bg-[#07292a] text-[#f5eedc] px-4 sm:px-6 lg:px-10 py-8 sm:py-10 min-h-[calc(100vh-64px)] flex items-center overflow-hidden"
    >
      <div className="max-w-[1320px] w-full mx-auto">
        {/* DESKTOP: Book + Side "Your table" */}
        <div className="hidden md:flex items-center justify-center gap-7 xl:gap-10">
          <div className="flex flex-col items-center flex-1 min-w-0">
            <div className="w-full flex justify-center py-2">
              <motion.div
                animate={{ x: desktopShiftX }}
                transition={BOOK_TRANSITION}
                style={{ willChange: 'transform' }}
                className="relative w-full max-w-[820px] h-[615px] book-perspective"
              >
                <motion.div
                  aria-hidden="true"
                  animate={{ opacity: flippedCount > 0 && flippedCount < 3 ? 0.36 : 0 }}
                  transition={{ duration: 0.45 }}
                  className="pointer-events-none absolute top-1 bottom-1 left-1/2 -translate-x-1/2 w-8 z-40 bg-gradient-to-r from-black/15 via-black/35 to-black/15 blur-[2px]"
                />

                {sheets.map((sheet, idx) => {
                  const isFlipped = idx < flippedCount;
                  const isTurning = turningIndex === idx;
                  const zIndex = isTurning
                    ? 50
                    : isFlipped
                    ? 10 + idx
                    : 30 - idx;

                  return (
                    <motion.div
                      key={idx}
                      initial={false}
                      animate={{
                        rotateY: isFlipped ? -180 : 0,
                      }}
                      transition={BOOK_TRANSITION}
                      style={{
                        zIndex,
                        transformOrigin: 'left center',
                        willChange: 'transform',
                      }}
                      className="absolute top-0 left-1/2 w-1/2 h-full preserve-3d rounded-r-lg shadow-[0_20px_50px_rgba(0,0,0,0.42)]"
                    >
                      <div
                        onClick={() => {
                          if (idx > 0 && !isFlipped) flipTo(idx + 1);
                        }}
                        className={`absolute inset-0 backface-hidden rounded-r-lg overflow-hidden ${
                          idx > 0 && !isFlipped ? 'cursor-pointer' : ''
                        }`}
                      >
                        {sheet.front}
                        <motion.div
                          aria-hidden="true"
                          animate={{ opacity: isTurning ? 0.16 : 0 }}
                          transition={{ duration: 0.45 }}
                          className="pointer-events-none absolute inset-0 bg-gradient-to-r from-black/30 via-transparent to-black/15"
                        />
                        {idx > 0 && !isFlipped && (
                          <div
                            aria-hidden="true"
                            className="pointer-events-none absolute bottom-0 right-0 w-9 h-9 bg-gradient-to-tl from-[#d7cab0]/75 via-[#f5eedc]/25 to-transparent"
                          />
                        )}
                      </div>

                      <div
                        onClick={() => {
                          if (isFlipped && idx < 2) flipTo(idx);
                        }}
                        style={{ transform: 'rotateY(180deg)' }}
                        className={`absolute inset-0 backface-hidden rounded-l-lg overflow-hidden ${
                          isFlipped && idx < 2 ? 'cursor-pointer' : ''
                        }`}
                      >
                        {sheet.back}
                        <motion.div
                          aria-hidden="true"
                          animate={{ opacity: isTurning ? 0.14 : 0 }}
                          transition={{ duration: 0.45 }}
                          className="pointer-events-none absolute inset-0 bg-gradient-to-l from-black/25 via-transparent to-black/10"
                        />
                      </div>
                    </motion.div>
                  );
                })}
              </motion.div>
            </div>

            {isDesktopBookOpen && (
              <div className="mt-6 flex items-center justify-center gap-2">
                <button
                  type="button"
                  aria-label="Previous page"
                  onClick={() => flipTo(flippedCount - 1)}
                  className="w-10 h-10 rounded-lg border border-white/15 bg-[#041d1e]/80 hover:bg-[#0d3a3b] flex items-center justify-center text-[#f5eedc] transition-colors cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => flipTo(1)}
                  className={`px-4 h-10 rounded-lg text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    activeNavCategory === 'Drinks'
                      ? 'bg-[#e9b938] text-[#07292a] font-semibold'
                      : 'text-[#f5eedc]/85 hover:text-white hover:bg-white/10'
                  }`}
                >
                  Drinks
                </button>

                <button
                  type="button"
                  onClick={() => flipTo(2)}
                  className={`px-4 h-10 rounded-lg text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    activeNavCategory === 'Meals'
                      ? 'bg-[#e9b938] text-[#07292a] font-semibold'
                      : 'text-[#f5eedc]/85 hover:text-white hover:bg-white/10'
                  }`}
                >
                  Meals
                </button>

                <button
                  type="button"
                  onClick={() => flipTo(2)}
                  className={`px-4 h-10 rounded-lg text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    activeNavCategory === 'Desserts'
                      ? 'bg-[#e9b938] text-[#07292a] font-semibold'
                      : 'text-[#f5eedc]/85 hover:text-white hover:bg-white/10'
                  }`}
                >
                  Desserts
                </button>

                <button
                  type="button"
                  aria-label="Next page"
                  onClick={() => {
                    if (flippedCount < 3) flipTo(flippedCount + 1);
                    else flipTo(1);
                  }}
                  className="w-10 h-10 rounded-lg border border-white/15 bg-[#041d1e]/80 hover:bg-[#0d3a3b] flex items-center justify-center text-[#f5eedc] transition-colors cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>

          <AnimatePresence>
            {isDesktopBookOpen && (
              <motion.aside
                key="book-side-table"
                initial={{ opacity: 0, x: 40, scale: 0.96 }}
                animate={{ opacity: 1, x: 0, scale: 1 }}
                exit={{ opacity: 0, x: 30, scale: 0.96 }}
                transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
                className="w-[310px] xl:w-[340px] shrink-0"
              >
                <YourTableCard
                  variant="onTeal"
                  onOpenGroupModal={() => setGroupModalOpen(true)}
                />
              </motion.aside>
            )}
          </AnimatePresence>
        </div>

        {/* MOBILE: Smooth Stacked Spine-Hinged 3D Pages */}
        <div className="md:hidden flex flex-col items-center">
          <div
            className="w-full max-w-[380px] h-[565px] relative book-perspective"
            onTouchStart={(e) => {
              touchStartX.current = e.touches[0]?.clientX ?? null;
            }}
            onTouchEnd={(e) => {
              if (touchStartX.current === null) return;
              const dx = (e.changedTouches[0]?.clientX ?? 0) - touchStartX.current;
              touchStartX.current = null;
              if (dx < -40) flipMobileTo(mobilePage + 1);
              else if (dx > 40) flipMobileTo(mobilePage - 1);
            }}
          >
            {mobilePages.map((pageNode, idx) => {
              const isTurnedPast = idx < mobilePage;
              const isTurning = mobileTurning === idx;
              const zIndex = isTurning ? 40 : isTurnedPast ? idx : 30 - idx;

              return (
                <motion.div
                  key={idx}
                  initial={false}
                  animate={{
                    rotateY: isTurnedPast ? -115 : 0,
                    opacity: isTurnedPast ? 0 : 1,
                  }}
                  transition={MOBILE_PAGE_TRANSITION}
                  style={{
                    zIndex,
                    transformOrigin: 'left center',
                    willChange: 'transform, opacity',
                    pointerEvents: idx === mobilePage ? 'auto' : 'none',
                  }}
                  className="absolute inset-0 rounded-r-lg overflow-hidden shadow-[0_22px_50px_rgba(0,0,0,0.48)] backface-hidden"
                >
                  {pageNode}
                </motion.div>
              );
            })}
          </div>

          {isMobileBookOpen && (
            <>
              <div className="mt-6 flex items-center justify-center gap-2 flex-wrap">
                <button
                  type="button"
                  aria-label="Previous page"
                  onClick={() => flipMobileTo(mobilePage - 1)}
                  className="w-9 h-9 rounded-lg border border-white/15 bg-[#041d1e]/80 flex items-center justify-center text-[#f5eedc] cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                {[
                  { label: 'Drinks', page: 2 },
                  { label: 'Meals', page: 3 },
                  { label: 'Desserts', page: 4 },
                ].map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => flipMobileTo(item.page)}
                    className={`px-3.5 h-9 rounded-lg text-xs font-medium cursor-pointer ${
                      mobilePage === item.page
                        ? 'bg-[#e9b938] text-[#07292a] font-semibold'
                        : 'text-[#f5eedc]/85 hover:bg-white/10'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
                <button
                  type="button"
                  aria-label="Next page"
                  onClick={() => {
                    if (mobilePage < 5) flipMobileTo(mobilePage + 1);
                    else flipMobileTo(2);
                  }}
                  className="w-9 h-9 rounded-lg border border-white/15 bg-[#041d1e]/80 flex items-center justify-center text-[#f5eedc] cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              <div className="w-full max-w-[380px] mt-6">
                <YourTableCard
                  variant="onTeal"
                  onOpenGroupModal={() => setGroupModalOpen(true)}
                />
              </div>
            </>
          )}
        </div>
      </div>

      {/* Dish Detail & Customization Modal */}
      {customizingItem && (
        <DishCustomModal
          item={customizingItem}
          onClose={() => setCustomizingItem(null)}
        />
      )}

      {/* Group "Order together" Modal */}
      {groupModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-[#f6f1e7] text-[#172828] rounded-2xl max-w-md w-full p-6 shadow-2xl border border-[#07292a]/15">
            <div className="flex items-center justify-between pb-3 border-b border-[#07292a]/10">
              <h3 className="font-display text-xl font-semibold">
                Order together at Table {activeTable}
              </h3>
              <button
                type="button"
                onClick={() => setGroupModalOpen(false)}
                aria-label="Close group modal"
                className="p-1.5 rounded-lg hover:bg-[#07292a]/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-sm text-[#5a6a69] mt-3 leading-relaxed">
              Tag dishes with each diner's name so everyone at the table sees what they added.
            </p>

            <div className="mt-4">
              <label className="text-xs font-semibold text-[#172828] block mb-2">
                Who is ordering now?
              </label>
              <div className="flex flex-wrap gap-2">
                {tableState.diners.map((name) => {
                  const active = tableState.groupMode && tableState.activeDiner === name;
                  return (
                    <button
                      key={name}
                      type="button"
                      onClick={() => {
                        toggleGroupMode(activeTable, true);
                        setActiveDiner(activeTable, name);
                      }}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#07292a] text-[#e9b938] border-[#07292a]'
                          : 'bg-white border-[#07292a]/15 text-[#172828]'
                      }`}
                    >
                      {active && <Check className="w-3 h-3" />}
                      <span>{name}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!newDinerName.trim()) return;
                addDinerToTable(activeTable, newDinerName);
                setNewDinerName('');
              }}
              className="mt-4 flex gap-2"
            >
              <input
                type="text"
                value={newDinerName}
                onChange={(e) => setNewDinerName(e.target.value)}
                placeholder="Add guest name (e.g. Kabir)"
                className="flex-1 bg-white border border-[#07292a]/15 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-[#07292a]"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-[#07292a] text-[#f5eedc] text-sm font-medium hover:bg-[#0d3a3b] cursor-pointer"
              >
                Add
              </button>
            </form>

            <div className="mt-5 pt-4 border-t border-[#07292a]/10 flex items-center justify-between">
              {tableState.groupMode ? (
                <button
                  type="button"
                  onClick={() => toggleGroupMode(activeTable, false)}
                  className="text-xs text-[#5a6a69] underline cursor-pointer"
                >
                  Switch back to single diner
                </button>
              ) : (
                <span />
              )}
              <button
                type="button"
                onClick={() => setGroupModalOpen(false)}
                className="px-5 py-2 rounded-lg bg-[#e9b938] text-[#07292a] text-sm font-semibold hover:bg-[#d8a728] cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
