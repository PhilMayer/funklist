// Confirmation shown after an action that notifies the band (new event, confirm, cancel).
export function notifiedMessage({
  notified, emailed, texted, missing_email: missing, email_enabled: emailEnabled, sms_enabled: smsEnabled,
}) {
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const bandmates = (n) => plural(n, 'bandmate', 'bandmates');
  const sent = [
    emailed && emailEnabled ? `emailed ${bandmates(emailed)}` : '',
    texted && smsEnabled ? `texted ${bandmates(texted)}` : '',
  ].filter(Boolean).join(' and ');
  if (notified && !sent) return 'Email isn’t set up on this server yet, so no one was notified.';
  const noEmail = missing
    ? `${plural(missing, 'bandmate has', 'bandmates have')} no email address yet; add it on the Members tab.`
    : '';
  if (sent) return `${sent[0].toUpperCase()}${sent.slice(1)} about this event. ${noEmail}`.trim();
  return noEmail ? `No one was notified: ${noEmail}` : '';
}
