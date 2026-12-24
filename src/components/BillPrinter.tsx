import React, { useState } from 'react';
import { Banknote, CreditCard, Smartphone } from 'lucide-react';
import type { PayMethod } from '../lib/store';

export const PAY_CHOICES: { id: PayMethod; label: string; icon: React.ReactNode }[] = [
  { id: 'cash', label: 'Cash', icon: <Banknote className="w-5 h-5" /> },
  { id: 'upi', label: 'UPI', icon: <Smartphone className="w-5 h-5" /> },
  { id: 'card', label: 'Card', icon: <CreditCard className="w-5 h-5" /> },
];

/** The bill feeds out of a printer; once a way to pay is chosen it tears off and drops. */
export const BillPrinter: React.FC<{
  torn: boolean;
  onDropped?: () => void;
  tray: React.ReactNode;
  children: React.ReactNode;
}> = ({ torn, onDropped, tray, children }) => {
  // Already torn when the page opens: show the tray without dropping the bill again.
  const [fallen, setFallen] = useState(torn);
  if (!torn && fallen) setFallen(false);

  return (
    <div>
      <div className="relative z-10 rounded-2xl bg-[#231a26] px-5 pt-3 pb-4 shadow-lg" aria-hidden="true">
        <div className="flex items-center justify-between text-xs text-[#f4eef5]/80">
          <span className="font-display text-base text-[#f0a500]">ZAQSA</span>
          <span className="flex items-center gap-2">
            <span className="bill-light w-2 h-2 rounded-full bg-emerald-400" />
            Bill printer
          </span>
        </div>
        <div className="mt-2 h-2 rounded-full bg-black shadow-inner" />
      </div>

      {fallen ? (
        <div className="bill-tray mt-10">{tray}</div>
      ) : (
        <div className={`-mt-2 px-3 ${torn ? '' : 'overflow-hidden pb-3'}`}>
          <div
            className={torn ? 'bill-drop' : 'bill-print'}
            onAnimationEnd={(e) => {
              if (!torn || e.target !== e.currentTarget) return;
              setFallen(true);
              onDropped?.();
            }}
          >
            {children}
            <div className="bill-edge" />
          </div>
        </div>
      )}
    </div>
  );
};
