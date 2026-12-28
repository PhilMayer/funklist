// Gets a band notification to a member the way they chose: email, text, or both (users.notify_by).
// Members without an account, or without a confirmed phone number, get email.
const db = require('./db');
const { sendMail } = require('./mailer');
const { sendText, smsAvailable } = require('./sms');

// Members with what channelsFor() and deliver() need. Add a WHERE clause on `m`.
const RECIPIENT_COLUMNS = 'm.id, m.name, m.email, m.user_id, u.phone, u.notify_by';
const RECIPIENT_FROM = 'band_members m LEFT JOIN users u ON u.id = m.user_id';

function channelsFor({ email, phone, notify_by: notifyBy }) {
  const text = Boolean(smsAvailable && phone && (notifyBy === 'sms' || notifyBy === 'both'));
  return { text, email: Boolean(email) && !(text && notifyBy === 'sms') };
}
const isReachable = (member) => {
  const { email, text } = channelsFor(member);
  return email || text;
};

// The mail server refused this address for good, so trying again won't help.
const isBadAddress = (err) => err.code === 'EENVELOPE' && (err.responseCode ?? 550) >= 500;

// email: sendMail fields without `to`; text: the message. If a text can't be sent, it falls back to email.
// Resolves with the channels used once any worked. Otherwise throws; `permanent` means don't retry.
async function deliver(recipient, { email, text }, { mail = sendMail, sms = sendText } = {}) {
  const channels = channelsFor(recipient);
  const sent = { email: false, text: false };
  const errors = [];
  if (channels.text) {
    try {
      await sms({ to: recipient.phone, body: text });
      sent.text = true;
    } catch (err) {
      errors.push(err);
      // They replied STOP: forget the number, so the app shows texts are off and they can set them up again.
      if (err.optedOut) {
        db.prepare("UPDATE users SET phone = NULL, notify_by = 'email' WHERE id = ? AND phone = ?")
          .run(recipient.user_id, recipient.phone);
      }
    }
  }
  if (channels.email || (!sent.text && recipient.email)) {
    try {
      await mail({ to: recipient.email, ...email });
      sent.email = true;
    } catch (err) {
      errors.push(Object.assign(err, { permanent: isBadAddress(err) }));
    }
  }
  if (!sent.email && !sent.text) {
    throw Object.assign(new Error(errors.map((e) => e.message).join('; ') || 'no email address or phone number'), {
      permanent: errors.every((e) => e.permanent),
    });
  }
  for (const err of errors) console.error(`Member ${recipient.id}: one of their notifications failed: ${err.message}`);
  return sent;
}

module.exports = { deliver, channelsFor, isReachable, RECIPIENT_COLUMNS, RECIPIENT_FROM };
