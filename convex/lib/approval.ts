import { sha256Hex } from './secrets';

/**
 * The approval code step from admin.zaqsa.com (plan 7.7). Mode is chosen by the deployment, never by the browser:
 *   TEAM_APPROVAL_MODE=dev        compares with TEAM_DEV_APPROVAL_CODE. For development deployments only.
 *   TEAM_APPROVAL_MODE=firestore  reads the school's `login_requests` (needs credentials typed by the owner; not wired yet).
 * Anything else, or a missing setting, refuses everyone.
 */
export type ApprovalResult = { ok: true } | { ok: false; reason: 'NOT_CONFIGURED' | 'WRONG_CODE' };

export async function checkApprovalCode(code: string, email: string): Promise<ApprovalResult> {
  const mode = process.env.TEAM_APPROVAL_MODE;
  if (mode === 'dev') {
    const expected = process.env.TEAM_DEV_APPROVAL_CODE;
    if (!expected || expected.length < 6) return { ok: false, reason: 'NOT_CONFIGURED' };
    const [a, b] = await Promise.all([sha256Hex(`approve:${code.trim()}`), sha256Hex(`approve:${expected}`)]);
    return a === b ? { ok: true } : { ok: false, reason: 'WRONG_CODE' };
  }
  void email;
  return { ok: false, reason: 'NOT_CONFIGURED' };
}
