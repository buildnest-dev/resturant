import React from 'react';
import { ArrowRight, BookOpen, Clock, QrCode, Utensils } from 'lucide-react';
import { useRestaurant } from '../lib/store';

export const LandingScreen: React.FC = () => {
  const { tables, setActiveTable, setRoleView, setGuestTab } = useRestaurant();

  const openTableMenu = (tableNumber: number) => {
    setActiveTable(tableNumber);
    setGuestTab('menu');
    setRoleView('guest');
  };

  return (
    <div className="bg-[#07292a] text-[#f5eedc] min-h-[calc(100vh-64px)] px-4 sm:px-8 py-12">
      <div className="max-w-[1120px] mx-auto space-y-12">
        {/* Hero */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-7 space-y-5">
            <div className="inline-flex items-center gap-3 bg-white/5 border border-white/10 rounded-xl px-4 py-2">
              <img
                src="/assets/aistudio/ZAQSA_Restaurant_Logo__2__2a8b5d4f.png"
                alt="ZAQSA Restaurant"
                referrerPolicy="no-referrer"
                className="h-7 w-auto object-contain"
              />
              <span className="text-xs font-medium text-[#e9b938]">
                The Grand Hotel · QR Table Dining
              </span>
            </div>

            <h1 className="font-display text-4xl sm:text-5xl font-semibold leading-[1.1] tracking-tight">
              Freshly prepared Indian &amp; café dining, ordered from your table.
            </h1>

            <p className="text-sm sm:text-base text-[#f5eedc]/75 max-w-xl leading-relaxed">
              Browse our printed menu book, customize spice and portions, lay dishes onto your table plate, track kitchen preparation live, and settle via split UPI right at your seat.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => openTableMenu(1)}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-[#e9b938] hover:bg-[#d8a728] text-[#07292a] font-semibold text-sm transition-colors cursor-pointer"
              >
                <BookOpen className="w-4 h-4" />
                <span>Open Table 1 Menu</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setRoleView('manager')}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-lg border border-white/20 hover:bg-white/10 text-sm font-medium transition-colors cursor-pointer"
              >
                <QrCode className="w-4 h-4 text-[#e9b938]" />
                <span>Print Table QRs</span>
              </button>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="bg-[#041d1e] border border-[#e9b938]/35 rounded-2xl p-6 space-y-4">
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <span className="font-display text-lg font-semibold">Select a table QR</span>
                <span className="inline-flex items-center gap-1.5 text-xs text-[#f5eedc]/70">
                  <Clock className="w-3.5 h-3.5 text-[#e9b938]" />
                  12 noon – 11 pm
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {tables.map((t) => (
                  <button
                    key={t.number}
                    type="button"
                    onClick={() => openTableMenu(t.number)}
                    className="p-3.5 rounded-xl bg-[#07292a] border border-white/12 hover:border-[#e9b938] text-left transition-colors cursor-pointer group"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-display text-lg font-semibold group-hover:text-[#e9b938]">
                        Table {t.number}
                      </span>
                      <Utensils className="w-3.5 h-3.5 text-[#e9b938]/80" />
                    </div>
                    <p className="text-[11px] text-[#f5eedc]/65 mt-1">
                      {t.seats} seats · {t.occupied ? 'Seated' : 'Available'}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
