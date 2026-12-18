'use client';

import React, { useEffect, useState } from 'react';
import { useMutation } from 'convex/react';
import { api } from '../../../convex/_generated/api';
import { LiveRestaurantProvider } from './LiveRestaurantProvider';
import { friendlyError } from './config';
import { AppContent } from '../../App';

const storageKey = (slug: string) => `zaqsa-visit:${slug}`;
const QR_PATH = /^\/t\/([A-Za-z0-9_-]{16,64})\/?$/;

function Message({ title, body }: { title: string; body: string }) {
  return (
    <div className="min-h-screen bg-[#07292a] text-[#f5eedc] flex items-center justify-center px-6">
      <div className="max-w-sm text-center">
        <h1 className="font-display text-3xl mb-3">{title}</h1>
        <p className="text-[#f5eedc]/75 text-sm leading-relaxed">{body}</p>
      </div>
    </div>
  );
}

/** If the phone's saved visit has ended, throw it away and start again from the QR in the address. */
class VisitBoundary extends React.Component<{ onExpired: () => void; children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onExpired();
  }
  render() {
    return this.state.failed ? <Message title="One moment" body="Reconnecting to your table…" /> : this.props.children;
  }
}

export function LiveGuestApp({ slug }: { slug: string }) {
  const open = useMutation(api.visits.open);
  const [visitToken, setVisitToken] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const qr = QR_PATH.exec(window.location.pathname)?.[1];
    if (!qr) {
      setProblem('Scan the QR code on your table to see the menu.');
      return;
    }
    let saved: { qr: string; token: string } | null = null;
    try {
      saved = JSON.parse(window.localStorage.getItem(storageKey(slug)) ?? 'null');
    } catch {
      saved = null;
    }
    if (saved && saved.qr === qr && attempt === 0) {
      setVisitToken(saved.token);
      return;
    }
    open({ hostSlug: slug, qrToken: qr })
      .then((r) => {
        window.localStorage.setItem(storageKey(slug), JSON.stringify({ qr, token: r.visitToken }));
        setVisitToken(r.visitToken);
      })
      .catch((e) => setProblem(friendlyError(e)));
  }, [slug, open, attempt]);

  if (problem) return <Message title="Cannot open this table" body={problem} />;
  if (!visitToken) return <Message title="Opening your table" body="Just a moment…" />;

  return (
    <VisitBoundary
      key={visitToken}
      onExpired={() => {
        window.localStorage.removeItem(storageKey(slug));
        setVisitToken(null);
        if (attempt >= 2) setProblem('We could not reconnect to your table. Scan the QR code again.');
        else setAttempt((n) => n + 1);
      }}
    >
      <LiveRestaurantProvider mode={{
          kind: 'guest', slug, visitToken,
          onNewVisit: () => {
            window.localStorage.removeItem(storageKey(slug));
            setVisitToken(null);
            setAttempt(1);
          },
        }}>
        <AppContent />
      </LiveRestaurantProvider>
    </VisitBoundary>
  );
}
