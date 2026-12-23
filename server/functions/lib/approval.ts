import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore, type Firestore } from 'firebase-admin/firestore';
import { sha256Hex } from './secrets';

/**
 * The approval code step from admin.zaqsa.com (plan 7.7). Mode is chosen by the deployment, never by the browser:
 *   TEAM_APPROVAL_MODE=dev        compares with TEAM_DEV_APPROVAL_CODE. For development deployments only.
 *   TEAM_APPROVAL_MODE=firestore  uses the `login_requests` collection that the admin site decides on.
 *                                 Needs FIREBASE_SERVICE_ACCOUNT (the key file's JSON, typed by the owner).
 * Anything else, or a missing setting, refuses everyone.
 */
export type ApprovalResult = { ok: true } | { ok: false; reason: 'NOT_CONFIGURED' | 'WRONG_CODE' };
export type RequestResult = { ok: true } | { ok: false; reason: 'NOT_CONFIGURED' | 'WAIT' };

const MINUTE = 60_000;
const MAX_WRONG = 5;
// The School product shares the collection; every request of ours is marked, and only ours are read or changed.
const PRODUCT = 'restaurant';

let testDb: Firestore | null = null;
/** Tests only. */
export const useApprovalDb = (db: unknown) => {
  testDb = db as Firestore | null;
};

function firestore(): Firestore | null {
  if (testDb) return testDb;
  const json = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!json) return null;
  try {
    const app = getApps()[0] ?? initializeApp({ credential: cert(JSON.parse(json)) });
    return getFirestore(app);
  } catch {
    console.warn('FIREBASE_SERVICE_ACCOUNT is not a usable service account key.');
    return null;
  }
}

/** The admin site's time fields may be a Firestore Timestamp, a number or a date string. */
function millis(v: unknown): number {
  if (typeof v === 'number') return v;
  if (typeof v === 'string') return Date.parse(v) || 0;
  return (v as { toMillis?: () => number } | null | undefined)?.toMillis?.() ?? 0;
}

const ours = (db: Firestore, email: string) => db.collection('login_requests').where('email', '==', email);

/** Asks an admin to approve this sign-in. In dev mode there is nothing to ask. */
export async function requestApproval(who: { email: string; name: string; device: string }): Promise<RequestResult> {
  const mode = process.env.TEAM_APPROVAL_MODE;
  if (mode === 'dev') return { ok: true };
  const db = mode === 'firestore' ? firestore() : null;
  if (!db) return { ok: false, reason: 'NOT_CONFIGURED' };
  return db.runTransaction<RequestResult>(async (tx) => {
    const docs = (await tx.get(ours(db, who.email))).docs.filter((d) => d.data().product === PRODUCT);
    const refused = docs.some((d) => {
      const r = d.data();
      return (r.status === 'denied' || r.status === 'locked') && Date.now() - millis(r.decidedAt ?? r.createdAt) < 5 * MINUTE;
    });
    if (refused) return { ok: false, reason: 'WAIT' };
    for (const d of docs) {
      if (d.data().status === 'pending' || d.data().status === 'approved') tx.update(d.ref, { status: 'superseded' });
    }
    tx.set(db.collection('login_requests').doc(), {
      email: who.email,
      name: who.name,
      device: `ZAQSA Restaurant team panel · ${who.device}`.slice(0, 200),
      ip: '',
      status: 'pending',
      remember: false,
      createdAt: FieldValue.serverTimestamp(),
      product: PRODUCT,
    });
    return { ok: true };
  });
}

export async function checkApprovalCode(code: string, email: string): Promise<ApprovalResult> {
  const mode = process.env.TEAM_APPROVAL_MODE;
  if (mode === 'dev') {
    const expected = process.env.TEAM_DEV_APPROVAL_CODE;
    if (!expected || expected.length < 6) return { ok: false, reason: 'NOT_CONFIGURED' };
    const [a, b] = await Promise.all([sha256Hex(`approve:${code.trim()}`), sha256Hex(`approve:${expected}`)]);
    return a === b ? { ok: true } : { ok: false, reason: 'WRONG_CODE' };
  }
  const db = mode === 'firestore' ? firestore() : null;
  if (!db) return { ok: false, reason: 'NOT_CONFIGURED' };
  return db.runTransaction<ApprovalResult>(async (tx) => {
    const newest = (await tx.get(ours(db, email))).docs
      .filter((d) => {
        const r = d.data();
        return r.product === PRODUCT && r.status === 'approved' && millis(r.expiresAt) > Date.now();
      })
      .sort((a, b) => millis(b.data().createdAt) - millis(a.data().createdAt))[0];
    if (!newest) return { ok: false, reason: 'WRONG_CODE' };
    const r = newest.data();
    const attempts = Number(r.attempts ?? 0);
    if (attempts >= MAX_WRONG) return { ok: false, reason: 'WRONG_CODE' };
    if ((await sha256Hex(`${newest.id}:${code.trim()}`)) !== r.codeHash) {
      tx.update(newest.ref, { attempts: attempts + 1, ...(attempts + 1 >= MAX_WRONG ? { status: 'locked' } : {}) });
      return { ok: false, reason: 'WRONG_CODE' };
    }
    tx.update(newest.ref, { status: 'used', usedAt: FieldValue.serverTimestamp() });
    return { ok: true };
  });
}
