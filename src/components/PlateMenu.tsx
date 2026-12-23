import React, { useState } from 'react';
import { Check, Mic, MicOff, Minus, Plus, Search, Users, X } from 'lucide-react';
import { Allergen, Category, MenuItem, fmt, useRestaurant } from '../lib/store';
import { VegBadge } from './VegBadge';
import { DishPhoto } from './DishPhoto';
import { YourTableCard } from './YourTableCard';
import { DishCustomModal } from './DishCustomModal';

const ALLERGENS: Allergen[] = ['Nuts', 'Dairy', 'Gluten'];
const CATEGORIES: Category[] = ['Drinks', 'Meals', 'Desserts'];
const pill = (on: boolean) =>
  `px-3.5 py-1.5 rounded-full text-sm font-medium whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center gap-1 ${
    on ? 'bg-[#4b1d52] text-white' : 'bg-[#f4eef5] text-[#231a26]'
  }`;

export const PlateMenu: React.FC = () => {
  const {
    restaurantName, menu, activeTable, tables, carts,
    addToCart, updateCartQty, toggleGroupMode, addDinerToTable, setActiveDiner,
  } = useRestaurant();

  const [category, setCategory] = useState<Category | null>(null);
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

  const tableState = tables.find((t) => t.number === activeTable) ?? tables[0];
  const tableCart = carts[activeTable] ?? [];

  const toggleAllergen = (a: Allergen) =>
    setAvoidAllergens((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));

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

  const query = bookQuery.trim().toLowerCase();
  const shown = menu.filter(
    (m) =>
      (!pureVegOnly || m.veg) &&
      (!bestsellerOnly || m.bestseller) &&
      (!under150Only || m.price <= 150) &&
      (!query || `${m.name} ${m.description} ${m.category}`.toLowerCase().includes(query))
  );
  const sections = CATEGORIES.filter((c) => !category || c === category)
    .map((c) => ({ name: c, items: shown.filter((m) => m.category === c) }))
    .filter((s) => s.items.length > 0);

  const card = (item: MenuItem) => {
    const entries = tableCart.filter((c) => c.menuItemId === item.id);
    const qty = entries.reduce((s, c) => s + c.quantity, 0);
    const lastKey = entries[entries.length - 1]?.cartKey;
    const flagged = item.allergens.filter((a) => avoidAllergens.includes(a));

    return (
      <div key={item.id} className={`bg-[#f4eef5] rounded-[26px] p-3 flex flex-col text-center ${item.soldOut || flagged.length ? 'opacity-55' : ''}`}>
        <button type="button" disabled={item.soldOut} onClick={() => setCustomizingItem(item)} className="cursor-pointer flex flex-col items-center flex-1">
          <DishPhoto src={item.image} alt={item.name} category={item.category} rounded="rounded-full" className="w-28 h-28 border-[5px] border-white shadow-[0_8px_16px_rgba(75,29,82,0.2)]" />
          <span className="mt-2 flex items-center gap-1.5 text-sm font-semibold leading-tight">
            <VegBadge veg={item.veg} />
            {item.name}
          </span>
          <span className="text-xs text-[#75697a] line-clamp-2 mt-0.5">{item.description}</span>
          {item.bestseller && <span className="text-xs font-semibold text-[#9a6b0d]">Bestseller</span>}
          {flagged.length > 0 && <span className="text-xs font-semibold text-amber-800">Contains {flagged.join(', ')}</span>}
        </button>
        <div className="mt-2 flex items-center justify-between gap-1">
          <span className="text-base font-extrabold tabular-nums">{fmt(item.price)}</span>
          {item.soldOut ? (
            <span className="text-xs font-semibold text-[#75697a]">Sold out</span>
          ) : qty > 0 && lastKey ? (
            <span className="inline-flex items-center rounded-full bg-[#4b1d52] text-white">
              <button type="button" aria-label={`Remove one ${item.name}`} onClick={() => updateCartQty(activeTable, lastKey, -1)} className="w-8 h-8 flex items-center justify-center cursor-pointer"><Minus className="w-3.5 h-3.5" /></button>
              <span className="text-sm font-bold tabular-nums">{qty}</span>
              <button type="button" aria-label={`Add one more ${item.name}`} onClick={() => addToCart(activeTable, item.id)} className="w-8 h-8 flex items-center justify-center cursor-pointer"><Plus className="w-3.5 h-3.5" /></button>
            </span>
          ) : (
            <button type="button" aria-label={`Add ${item.name}`} onClick={() => addToCart(activeTable, item.id)} className="w-9 h-9 rounded-full bg-[#4b1d52] text-white flex items-center justify-center cursor-pointer"><Plus className="w-4 h-4" /></button>
          )}
        </div>
      </div>
    );
  };

  return (
    <section aria-label="Menu" className="bg-white text-[#231a26] px-4 sm:px-6 lg:px-10 py-5 min-h-[calc(100vh-64px)]">
      <div className="max-w-[1240px] mx-auto grid lg:grid-cols-[1fr_320px] gap-8 items-start">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold leading-tight">{restaurantName}</h1>
          <p className="text-sm text-[#75697a]">What are you in the mood for?</p>

          <div className="mt-3 flex gap-2 items-center">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#75697a] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input type="text" value={bookQuery} onChange={(e) => setBookQuery(e.target.value)} placeholder="Search dishes" aria-label="Search dishes" className="w-full bg-[#f4eef5] rounded-full pl-10 pr-9 py-2.5 text-sm focus:outline-2 focus:outline-[#4b1d52]" />
              {bookQuery && (
                <button type="button" onClick={() => setBookQuery('')} aria-label="Clear search" className="absolute right-3 top-1/2 -translate-y-1/2 text-[#75697a] cursor-pointer"><X className="w-4 h-4" /></button>
              )}
            </div>
            <button type="button" onClick={handleVoiceSearch} aria-label="Speak to search dishes" className={pill(listening)}>
              {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>
          </div>
          {voiceNote && <p className="text-xs font-medium mt-1">{voiceNote}</p>}

          <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
            <button type="button" aria-pressed={!category} onClick={() => setCategory(null)} className={pill(!category)}>All</button>
            {CATEGORIES.map((c) => (
              <button key={c} type="button" aria-pressed={category === c} onClick={() => setCategory(c)} className={pill(category === c)}>{c}</button>
            ))}
          </div>
          <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
            <button type="button" aria-pressed={pureVegOnly} onClick={() => setPureVegOnly((v) => !v)} className={pill(pureVegOnly)}>Veg only</button>
            <button type="button" aria-pressed={bestsellerOnly} onClick={() => setBestsellerOnly((v) => !v)} className={pill(bestsellerOnly)}>Bestseller</button>
            <button type="button" aria-pressed={under150Only} onClick={() => setUnder150Only((v) => !v)} className={pill(under150Only)}>Under ₹150</button>
            {ALLERGENS.map((a) => (
              <button key={a} type="button" aria-pressed={avoidAllergens.includes(a)} onClick={() => toggleAllergen(a)} className={pill(avoidAllergens.includes(a))}>No {a.toLowerCase()}</button>
            ))}
            <button type="button" onClick={() => setGroupModalOpen(true)} className={pill(tableState.groupMode)}>
              <Users className="w-3.5 h-3.5" />
              {tableState.groupMode ? `Together (${tableState.diners.length})` : 'Order together'}
            </button>
          </div>

          {sections.length === 0 && <p className="text-sm text-[#75697a] py-8 text-center">No dishes match these filters.</p>}
          {sections.map((s) => (
            <div key={s.name}>
              <h2 className="text-lg font-bold mt-5 mb-2">{s.name}</h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3">{s.items.map(card)}</div>
            </div>
          ))}
        </div>

        <aside className="lg:sticky lg:top-20">
          <YourTableCard onOpenGroupModal={() => setGroupModalOpen(true)} />
        </aside>
      </div>

      {customizingItem && <DishCustomModal item={customizingItem} onClose={() => setCustomizingItem(null)} />}

      {/* Group "Order together" Modal */}
      {groupModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white text-[#231a26] rounded-2xl max-w-md w-full p-6 shadow-2xl border border-[#4b1d52]/15">
            <div className="flex items-center justify-between pb-3 border-b border-[#4b1d52]/10">
              <h3 className="font-display text-xl font-semibold">
                Order together at Table {activeTable}
              </h3>
              <button
                type="button"
                onClick={() => setGroupModalOpen(false)}
                aria-label="Close group modal"
                className="p-1.5 rounded-lg hover:bg-[#4b1d52]/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-sm text-[#75697a] mt-3 leading-relaxed">
              Tag dishes with each diner's name so everyone at the table sees what they added.
            </p>

            <div className="mt-4">
              <label className="text-xs font-semibold text-[#231a26] block mb-2">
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
                          ? 'bg-[#4b1d52] text-[#f0a500] border-[#4b1d52]'
                          : 'bg-[#f4eef5] border-[#4b1d52]/15 text-[#231a26]'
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
                className="flex-1 bg-[#f4eef5] border border-[#4b1d52]/15 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-[#4b1d52]"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-[#4b1d52] text-white text-sm font-medium hover:bg-[#381540] cursor-pointer"
              >
                Add
              </button>
            </form>

            <div className="mt-5 pt-4 border-t border-[#4b1d52]/10 flex items-center justify-between">
              {tableState.groupMode ? (
                <button
                  type="button"
                  onClick={() => toggleGroupMode(activeTable, false)}
                  className="text-xs text-[#75697a] underline cursor-pointer"
                >
                  Switch back to single diner
                </button>
              ) : (
                <span />
              )}
              <button
                type="button"
                onClick={() => setGroupModalOpen(false)}
                className="px-5 py-2 rounded-lg bg-[#4b1d52] text-white text-sm font-semibold hover:bg-[#381540] cursor-pointer"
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
