import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Clock,
  QrCode,
  Sparkles,
  UserCheck,
  Users,
  Utensils,
  X,
} from 'lucide-react';
import { TableState, useRestaurant } from '../lib/store';

export const LandingScreen: React.FC = () => {
  const {
    tables,
    tableRequests,
    activeAllocationRequestId,
    entryNotice,
    setEntryNotice,
    allocateBestTable,
    seatTable,
    joinSeatedTable,
    requestTableAllocation,
    cancelTableRequest,
    openAllocatedRequest,
    openTableByQrInput,
  } = useRestaurant();

  const [guestName, setGuestName] = useState('');
  const [partySize, setPartySize] = useState<number>(2);
  const [seatingNote, setSeatingNote] = useState('');
  const [qrInput, setQrInput] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [joiningTable, setJoiningTable] = useState<TableState | null>(null);
  const [joinName, setJoinName] = useState('');

  const activeRequest = useMemo(
    () => tableRequests.find((r) => r.id === activeAllocationRequestId) ?? null,
    [tableRequests, activeAllocationRequestId]
  );

  const waitingQueueCount = tableRequests.filter((r) => r.status === 'waiting').length;

  const bestFitTable = useMemo(() => {
    const candidates = tables
      .filter((t) => !t.occupied && t.seats >= partySize)
      .sort((a, b) => a.seats - b.seats || a.number - b.number);
    return candidates[0] ?? null;
  }, [tables, partySize]);

  const availableCount = tables.filter((t) => !t.occupied).length;

  const handleInstantAllocate = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const result = allocateBestTable(partySize, guestName || 'Guest');
    if (!result.ok) {
      setErrorMsg(result.reason);
    }
  };

  const handleRequestHost = () => {
    setErrorMsg(null);
    requestTableAllocation(guestName || 'Walk-in Guest', partySize, {
      note: seatingNote,
    });
  };

  const handleQrSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const res = openTableByQrInput(qrInput);
    if (!res.ok) {
      setErrorMsg(res.error ?? 'Could not open table.');
    }
  };

  const handleTableCardClick = (t: TableState) => {
    setErrorMsg(null);
    if (t.occupied) {
      setJoinName(guestName);
      setJoiningTable(t);
      return;
    }
    const effectiveParty = Math.min(t.seats, partySize);
    seatTable(t.number, {
      guestName: guestName.trim() || 'Guest',
      partySize: effectiveParty,
      enterGuest: true,
    });
  };

  return (
    <div className="bg-[#07292a] text-[#f5eedc] min-h-[calc(100vh-64px)] px-4 sm:px-8 py-8 sm:py-10">
      <div className="max-w-[1140px] mx-auto space-y-8">
        {entryNotice && (
          <div className="bg-amber-500/15 border border-amber-300/40 text-amber-100 rounded-xl px-4 py-3 flex items-center justify-between gap-3 text-sm">
            <div className="flex items-center gap-2.5">
              <AlertCircle className="w-4 h-4 text-[#e9b938] shrink-0" />
              <span>{entryNotice}</span>
            </div>
            <button
              type="button"
              onClick={() => setEntryNotice(null)}
              aria-label="Dismiss notice"
              className="p-1 rounded hover:bg-white/10 cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Header */}
        <section className="flex flex-col md:flex-row md:items-end justify-between gap-6 border-b border-white/10 pb-6">
          <div className="space-y-3 max-w-2xl">
            <div className="inline-flex items-center gap-3 bg-white/[0.06] border border-white/12 rounded-xl px-3 py-1.5">
              <div className="bg-[#f6f1e7] rounded-md px-2 py-0.5 flex items-center justify-center">
                <img
                  src="/assets/aistudio/ZAQSA_Restaurant_Logo__2__2a8b5d4f.png"
                  alt="ZAQSA Restaurant"
                  referrerPolicy="no-referrer"
                  className="h-5 w-auto object-contain"
                />
              </div>
              <span className="text-xs font-medium text-[#e9b938]">
                The Grand Hotel · Table Check-in
              </span>
            </div>

            <h1 className="font-display text-3xl sm:text-4xl lg:text-[2.75rem] font-semibold leading-[1.1] tracking-tight">
              Select your table to start ordering.
            </h1>

            <p className="text-sm sm:text-base text-[#f5eedc]/75 leading-relaxed">
              Enter your party size for instant seating, choose an open table from the floor plan, or join an active table.
            </p>
          </div>

          <div className="flex items-center gap-3 text-xs text-[#f5eedc]/80 bg-[#041d1e] border border-white/10 rounded-xl px-4 py-2.5 shrink-0 self-start md:self-auto">
            <Clock className="w-4 h-4 text-[#e9b938]" />
            <div>
              <p className="font-semibold text-[#f5eedc]">Open today · 12 noon – 11 pm</p>
              <p className="text-[11px] text-[#f5eedc]/65">
                {availableCount} of {tables.length} tables currently available
              </p>
            </div>
          </div>
        </section>

        {/* Balanced 2-Column Allocation & Floor Grid */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Left: Check-In & Allocation Card */}
          <div className="lg:col-span-6 flex flex-col">
            {activeRequest && activeRequest.status !== 'cancelled' ? (
              <div className="flex-1 bg-[#041d1e] border border-[#e9b938]/50 rounded-2xl p-6 flex flex-col justify-between gap-5 shadow-xl">
                {activeRequest.status === 'allocated' && activeRequest.allocatedTable ? (
                  <>
                    <div className="space-y-4">
                      <div className="flex items-center gap-3">
                        <div className="w-11 h-11 rounded-full bg-[#e9b938] text-[#07292a] flex items-center justify-center shrink-0">
                          <CheckCircle2 className="w-6 h-6" />
                        </div>
                        <div>
                          <p className="text-xs uppercase tracking-wider text-[#e9b938] font-semibold">
                            Table ready
                          </p>
                          <h2 className="font-display text-2xl font-semibold">
                            Table {activeRequest.allocatedTable} allocated for {activeRequest.guestName}
                          </h2>
                        </div>
                      </div>
                      <p className="text-sm text-[#f5eedc]/75">
                        Your table for {activeRequest.partySize}{' '}
                        {activeRequest.partySize === 1 ? 'guest' : 'guests'} has been assigned by our floor host.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => openAllocatedRequest(activeRequest.id)}
                      className="w-full inline-flex items-center justify-center gap-2 px-6 py-3 rounded-lg bg-[#e9b938] hover:bg-[#d8a728] text-[#07292a] font-semibold text-sm transition-colors cursor-pointer"
                    >
                      <span>Open Table {activeRequest.allocatedTable} Menu</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </>
                ) : (
                  <>
                    <div className="space-y-4">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#e9b938]">
                          <Clock className="w-4 h-4 animate-pulse" />
                          Waiting for host allocation
                        </span>
                        <span className="font-mono-nums text-xs text-[#f5eedc]/65">
                          #{activeRequest.id}
                        </span>
                      </div>

                      <div>
                        <h2 className="font-display text-2xl font-semibold">
                          {activeRequest.guestName} · Party of {activeRequest.partySize}
                        </h2>
                        {activeRequest.note && (
                          <p className="text-xs text-[#f5eedc]/70 mt-1">
                            Preference: {activeRequest.note}
                          </p>
                        )}
                        <p className="text-sm text-[#f5eedc]/75 mt-2 leading-relaxed">
                          Our host has received your request ({waitingQueueCount} in queue). Keep this screen open — your allocated table and menu button will appear here automatically.
                        </p>
                      </div>
                    </div>

                    <div className="pt-2">
                      <button
                        type="button"
                        onClick={() => cancelTableRequest(activeRequest.id)}
                        className="px-4 py-2 rounded-lg border border-white/20 hover:bg-white/10 text-xs font-medium cursor-pointer"
                      >
                        Cancel request
                      </button>
                    </div>
                  </>
                )}
              </div>
            ) : (
              <form
                onSubmit={handleInstantAllocate}
                className="flex-1 bg-[#041d1e] border border-[#e9b938]/35 rounded-2xl p-6 flex flex-col justify-between gap-5"
              >
                <div className="space-y-4">
                  <div className="flex items-center justify-between border-b border-white/10 pb-3">
                    <h2 className="font-display text-xl font-semibold flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-[#e9b938]" />
                      <span>Quick table check-in</span>
                    </h2>
                    <span className="text-xs font-medium text-[#e9b938]">Instant seating</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-[#f5eedc]/80 mb-1.5">
                        Your name
                      </label>
                      <input
                        type="text"
                        value={guestName}
                        onChange={(e) => setGuestName(e.target.value)}
                        placeholder="e.g. Aditya"
                        className="w-full bg-[#07292a] border border-white/15 rounded-lg px-3.5 py-2.5 text-sm text-[#f5eedc] placeholder:text-[#f5eedc]/40 focus:outline-none focus:border-[#e9b938]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#f5eedc]/80 mb-1.5">
                        Preference (optional)
                      </label>
                      <input
                        type="text"
                        value={seatingNote}
                        onChange={(e) => setSeatingNote(e.target.value)}
                        placeholder="Window, quiet corner..."
                        className="w-full bg-[#07292a] border border-white/15 rounded-lg px-3.5 py-2.5 text-sm text-[#f5eedc] placeholder:text-[#f5eedc]/40 focus:outline-none focus:border-[#e9b938]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#f5eedc]/80 mb-2">
                      Party size (guests)
                    </label>
                    <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5">
                      {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => {
                            setPartySize(n);
                            setErrorMsg(null);
                          }}
                          className={`py-2 rounded-lg text-xs font-mono-nums font-semibold border transition-colors cursor-pointer ${
                            partySize === n
                              ? 'bg-[#e9b938] text-[#07292a] border-[#e9b938]'
                              : 'bg-[#07292a] text-[#f5eedc] border-white/15 hover:border-[#e9b938]/60'
                          }`}
                        >
                          {n}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="rounded-xl bg-[#07292a] border border-white/10 px-3.5 py-2.5 text-xs flex items-center gap-2">
                    <Users className="w-4 h-4 text-[#e9b938] shrink-0" />
                    {bestFitTable ? (
                      <span>
                        Recommended:{' '}
                        <strong className="text-[#e9b938]">Table {bestFitTable.number}</strong> (
                        {bestFitTable.seats} seats available)
                      </span>
                    ) : (
                      <span className="text-amber-200">
                        No open table fits {partySize} guests right now — request host allocation below.
                      </span>
                    )}
                  </div>

                  {errorMsg && (
                    <p className="text-xs text-amber-200 bg-amber-500/15 border border-amber-400/30 rounded-lg px-3 py-2">
                      {errorMsg}
                    </p>
                  )}
                </div>

                <div className="space-y-2.5 pt-1">
                  {bestFitTable ? (
                    <>
                      <button
                        type="submit"
                        className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-[#e9b938] hover:bg-[#d8a728] text-[#07292a] font-semibold text-sm transition-colors cursor-pointer"
                      >
                        <span>Confirm Table {bestFitTable.number} &amp; Open Menu</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={handleRequestHost}
                        className="w-full text-center text-xs text-[#f5eedc]/70 hover:text-[#e9b938] py-1 cursor-pointer transition-colors"
                      >
                        Prefer host to assign a table? Request host allocation →
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={handleRequestHost}
                      className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-[#e9b938] hover:bg-[#d8a728] text-[#07292a] font-semibold text-sm transition-colors cursor-pointer"
                    >
                      <UserCheck className="w-4 h-4" />
                      <span>Request Host Allocation (Join Waitlist)</span>
                    </button>
                  )}
                </div>
              </form>
            )}
          </div>

          {/* Right: Pick a Table Directly + QR Code Entry */}
          <div className="lg:col-span-6 flex flex-col gap-4">
            <div className="flex-1 bg-[#041d1e] border border-[#e9b938]/35 rounded-2xl p-6 flex flex-col justify-between gap-4">
              <div className="space-y-4">
                <div className="flex items-center justify-between border-b border-white/10 pb-3">
                  <div>
                    <h2 className="font-display text-xl font-semibold">Pick a table</h2>
                    <p className="text-xs text-[#f5eedc]/65">
                      Tap an available table to claim it, or tap an occupied table to join
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {tables.map((t) => {
                    const tooSmall = !t.occupied && t.seats < partySize;
                    return (
                      <button
                        key={t.number}
                        type="button"
                        onClick={() => handleTableCardClick(t)}
                        className={`p-3.5 rounded-xl border text-left transition-colors cursor-pointer group ${
                          t.occupied
                            ? 'bg-[#07292a]/55 border-white/10 hover:border-white/30'
                            : tooSmall
                            ? 'bg-[#07292a] border-white/15 hover:border-[#e9b938]/60'
                            : 'bg-[#07292a] border-[#e9b938]/40 hover:border-[#e9b938]'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-display text-lg font-semibold group-hover:text-[#e9b938]">
                            Table {t.number}
                          </span>
                          <Utensils
                            className={`w-3.5 h-3.5 ${
                              t.occupied ? 'text-[#f5eedc]/35' : 'text-[#e9b938]'
                            }`}
                          />
                        </div>

                        <div className="mt-1.5 flex items-center justify-between gap-1">
                          <span className="text-[11px] text-[#f5eedc]/70">{t.seats} seats</span>
                          <span
                            className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                              t.occupied
                                ? 'bg-white/10 text-[#f5eedc]/65'
                                : 'bg-emerald-500/20 text-emerald-200'
                            }`}
                          >
                            {t.occupied ? 'Occupied' : 'Available'}
                          </span>
                        </div>

                        <p
                          className={`text-[11px] mt-1.5 ${
                            t.occupied ? 'text-[#f5eedc]/45' : 'text-[#e9b938]/85'
                          }`}
                        >
                          {t.occupied
                            ? 'Tap to join'
                            : tooSmall
                            ? `Fits up to ${t.seats}`
                            : 'Tap to claim'}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Compact QR / Table Code Bar inside Right Card */}
              <form
                onSubmit={handleQrSubmit}
                className="pt-4 border-t border-white/10 flex flex-col sm:flex-row sm:items-center gap-2.5"
              >
                <div className="flex items-center gap-2 text-xs text-[#f5eedc]/75 shrink-0">
                  <QrCode className="w-4 h-4 text-[#e9b938]" />
                  <span>Have a table QR code?</span>
                </div>
                <div className="flex flex-1 gap-2">
                  <input
                    type="text"
                    value={qrInput}
                    onChange={(e) => setQrInput(e.target.value)}
                    placeholder="Table # or code (e.g. 3)"
                    className="flex-1 bg-[#07292a] border border-white/15 rounded-lg px-3 py-1.5 text-xs text-[#f5eedc] placeholder:text-[#f5eedc]/40 focus:outline-none focus:border-[#e9b938]"
                  />
                  <button
                    type="submit"
                    className="px-3.5 py-1.5 rounded-lg bg-white/10 hover:bg-[#e9b938] hover:text-[#07292a] text-xs font-semibold transition-colors cursor-pointer"
                  >
                    Open
                  </button>
                </div>
              </form>
            </div>
          </div>
        </section>
      </div>

      {/* Modal when tapping an already-seated table */}
      {joiningTable && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setJoiningTable(null)}
        >
          <div
            className="bg-[#f6f1e7] text-[#172828] rounded-2xl max-w-md w-full p-6 shadow-2xl border border-[#07292a]/15 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-[#07292a]/10">
              <h3 className="font-display text-xl font-semibold">
                Table {joiningTable.number} is currently occupied
              </h3>
              <button
                type="button"
                onClick={() => setJoiningTable(null)}
                aria-label="Close dialog"
                className="p-1.5 rounded-lg hover:bg-[#07292a]/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-sm text-[#5a6a69]">
              Guests are currently seated at Table {joiningTable.number}. Enter your name if you are joining this table to order together, or claim an available table instead.
            </p>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                joinSeatedTable(joiningTable.number, joinName || 'Friend');
                setJoiningTable(null);
              }}
              className="space-y-3"
            >
              <input
                type="text"
                value={joinName}
                onChange={(e) => setJoinName(e.target.value)}
                placeholder="Your name (e.g. Kabir)"
                className="w-full bg-white border border-[#07292a]/15 rounded-lg px-3.5 py-2 text-sm focus:outline-none focus:border-[#07292a]"
              />
              <div className="flex flex-col sm:flex-row gap-2">
                <button
                  type="submit"
                  className="flex-1 py-2.5 px-4 rounded-lg bg-[#07292a] text-[#f5eedc] text-sm font-semibold hover:bg-[#0d3a3b] cursor-pointer"
                >
                  Join Table {joiningTable.number}
                </button>
                {bestFitTable && (
                  <button
                    type="button"
                    onClick={() => {
                      setJoiningTable(null);
                      allocateBestTable(partySize, guestName || 'Guest');
                    }}
                    className="flex-1 py-2.5 px-4 rounded-lg bg-[#e9b938] text-[#07292a] text-sm font-semibold hover:bg-[#d8a728] cursor-pointer"
                  >
                    Claim Table {bestFitTable.number} instead
                  </button>
                )}
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
