// Text messages through Twilio's REST API. See .env.example for the settings.
// Without them, texts are logged (or collected in sentTexts under tests), except in production, where
// texting is switched off entirely: members aren't offered it, and everyone gets email.
const TWILIO_SID = process.env.TWILIO_ACCOUNT_SID || null;
const TWILIO_TOKEN = process.env.TWILIO_AUTH_TOKEN || null;
const TWILIO_FROM = process.env.TWILIO_FROM || null; // a phone number (+1...) or messaging service (MG...)

const smsEnabled = Boolean(TWILIO_SID && TWILIO_TOKEN && TWILIO_FROM);
const smsAvailable = smsEnabled || process.env.NODE_ENV !== 'production';
const testing = process.env.NODE_ENV === 'test';
const sentTexts = [];
if (!testing) {
  console.log(smsEnabled ? 'Texts: sending via Twilio'
    : `Texts: Twilio not set up, ${smsAvailable ? 'logging texts instead of sending' : 'texting is off'}`);
}

const OPTED_OUT = 21610; // they replied STOP
// Twilio error codes that mean this number won't work however often we try: opted out, invalid number,
// country not enabled, unreachable, not a mobile number.
const PERMANENT_CODES = [OPTED_OUT, 21211, 21408, 21612, 21614];

// Throws on failure. The error has Twilio's `code`, `permanent` (retrying won't help), and `optedOut`.
async function sendText({ to, body }) {
  if (!smsEnabled) {
    if (testing) return void sentTexts.push({ to, body });
    if (!smsAvailable) throw new Error('Texting is not set up');
    console.log(`[text not sent: Twilio not configured] to=${to}\n${body}\n`);
    return;
  }
  const from = TWILIO_FROM.startsWith('MG') ? { MessagingServiceSid: TWILIO_FROM } : { From: TWILIO_FROM };
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${TWILIO_SID}/Messages.json`, {
    method: 'POST',
    headers: { Authorization: `Basic ${Buffer.from(`${TWILIO_SID}:${TWILIO_TOKEN}`).toString('base64')}` },
    body: new URLSearchParams({ To: to, Body: body, ...from }),
    signal: AbortSignal.timeout(15_000),
  });
  if (res.ok) return;
  const { code } = await res.json().catch(() => ({}));
  // Twilio's own message can include the phone number, so only the code goes in ours (it gets logged).
  throw Object.assign(new Error(`Twilio error ${code ?? '-'} (HTTP ${res.status})`), {
    code, permanent: PERMANENT_CODES.includes(code), optedOut: code === OPTED_OUT,
  });
}

// '(555) 201-3344' → '+15552013344'. Numbers without a country code are taken as US/Canada.
// Returns null if it can't be a phone number.
function normalizePhone(raw) {
  const s = String(raw ?? '').replace(/[\s().-]/g, '');
  const e164 = /^\d{10}$/.test(s) ? `+1${s}` : /^1\d{10}$/.test(s) ? `+${s}` : s;
  if (e164.startsWith('+1')) return /^\+1[2-9]\d{2}[2-9]\d{6}$/.test(e164) ? e164 : null;
  return /^\+[2-9]\d{7,14}$/.test(e164) ? e164 : null;
}

// Curly quotes and the like force a text into a costlier encoding with less than half the room.
const plainText = (s) => String(s)
  .replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/…/g, '...').replace(/\s+/g, ' ').trim();
const shorten = (s, max) => {
  const chars = [...plainText(s)];
  return chars.length > max ? `${chars.slice(0, max - 3).join('').trimEnd()}...` : chars.join('');
};

module.exports = { sendText, normalizePhone, shorten, smsEnabled, smsAvailable, sentTexts };
