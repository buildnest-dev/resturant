/** Brevo transactional e-mail. No key set (development): nothing is sent and nothing is logged. */
export async function sendEmail(args: { to: string; subject: string; html: string }): Promise<boolean> {
  const key = process.env.BREVO_API_KEY;
  const from = process.env.BREVO_SENDER_EMAIL;
  if (!key || !from) {
    console.warn('E-mail not sent: BREVO_API_KEY or BREVO_SENDER_EMAIL is not set on this deployment.');
    return false;
  }
  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': key, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({
      sender: { name: 'ZAQSA Restaurant', email: from },
      to: [{ email: args.to }],
      subject: args.subject,
      htmlContent: args.html,
    }),
  });
  if (!res.ok) throw new Error(`E-mail provider answered ${res.status}`);
  return true;
}

export const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
