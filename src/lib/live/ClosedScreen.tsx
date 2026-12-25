'use client';

import React, { useState } from 'react';
import { Star } from 'lucide-react';
import { saveBill, type Receipt } from '../saveBill';

/** Shown on a guest's phone after the cashier has closed the table. Nothing of the visit is shown. */
export function ClosedScreen({
  restaurantName, feedbackGiven, receipt, onSubmit, onNewVisit,
}: {
  restaurantName: string;
  receipt?: Receipt;
  feedbackGiven: boolean;
  onSubmit: (rating: number, comment: string) => void;
  onNewVisit: () => void;
}) {
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [sent, setSent] = useState(false);
  const done = feedbackGiven || sent;
  return (
    <div className="min-h-screen bg-[#faf7fb] text-[#231a26] flex items-center justify-center px-5 py-10">
      <div className="w-full max-w-md bg-white border border-[#4b1d52]/12 rounded-2xl p-8 text-center shadow-sm">
        <h1 className="font-display text-3xl font-semibold">Thank you for dining</h1>
        <p className="text-sm text-[#75697a] mt-2">{restaurantName} hopes to see you again.</p>
        {receipt && (
          <button type="button" onClick={() => saveBill(receipt)} className="mt-4 w-full py-2.5 rounded-lg border border-[#4b1d52] text-sm font-semibold cursor-pointer">
            Save bill to phone
          </button>
        )}
        {done ? (
          <p className="mt-6 text-sm font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg py-2.5 px-4">
            Feedback received. Thank you!
          </p>
        ) : (
          <form
            className="mt-6 text-left space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              onSubmit(rating, comment);
              setSent(true);
            }}
          >
            <div className="flex items-center justify-center gap-2" role="radiogroup" aria-label="Rate your visit">
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} type="button" onClick={() => setRating(n)} aria-label={`${n} stars`} className="p-1 cursor-pointer">
                  <Star className={`w-7 h-7 ${n <= rating ? 'fill-[#f0a500] text-[#f0a500]' : 'text-[#4b1d52]/20'}`} />
                </button>
              ))}
            </div>
            <textarea
              rows={2}
              maxLength={400}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Anything we should know? (optional)"
              className="w-full bg-[#faf7fb]/60 border border-[#4b1d52]/15 rounded-lg px-3.5 py-2 text-sm focus:outline-none focus:border-[#4b1d52]"
            />
            <button type="submit" className="w-full py-2.5 rounded-lg bg-[#4b1d52] text-[#f4eef5] text-sm font-semibold cursor-pointer">
              Send feedback
            </button>
          </form>
        )}
        <button type="button" onClick={onNewVisit} className="mt-6 text-xs font-medium text-[#4b1d52] underline underline-offset-4 cursor-pointer">
          Start a new order at this table
        </button>
      </div>
    </div>
  );
}
