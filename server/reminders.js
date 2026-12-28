// Weekly RSVP reminders: every Monday morning (in the band's time zone), each member who is Iffy or
// hasn't answered for an upcoming event gets one email and/or text (their choice, see deliver.js) per band about those events.
//
// The server may be asleep or restart at any point (Fly stops it when idle), so progress is kept in
// the database. The first check in the Monday window queues the band's members once
// (bands.reminders_queued_on, band_members.reminder_due_on); each is unqueued as their reminder goes out.
// .github/workflows/wake-for-reminders.yml makes sure the server is awake on Mondays.
const db = require('./db');
const { shorten } = require('./sms');
const { deliver, isReachable, RECIPIENT_COLUMNS, RECIPIENT_FROM } = require('./deliver');
const { escapeHtml, formatDate, formatShortDate, footerText, htmlPage } = require('./notify');
const { DEFAULT_TIMEZONE, todayIn, hourIn, formatTime12 } = require('./time');

const REMINDER_WEEKDAY = 1; // Monday (0 = Sunday)
// Local hours [from, until) when reminders may go out. A late wake-up still sends the same day.
const REMINDER_HOURS = [9, 21];
const CHECK_EVERY_MS = 10 * 60 * 1000;

// Upcoming events (today on, not cancelled) the member is Iffy on or hasn't answered.
const openEvents = db.prepare(`
  SELECT e.id, e.type, e.title, e.event_date, d.call_time, d.venue, a.status AS rsvp, a.iffy_reason
  FROM band_members m
  JOIN events e ON e.band_id = m.band_id
  LEFT JOIN event_details d ON d.event_id = e.id
  LEFT JOIN event_attendance a ON a.event_id = e.id AND a.member_id = m.id
  WHERE m.id = @memberId AND e.event_date >= @today AND e.status != 'cancelled'
    AND (a.status IS NULL OR a.status = 'iffy')
  ORDER BY e.event_date, d.call_time, e.id
`);

function buildReminder({ member, bandName, events, appUrl }) {
  const items = events.map((e) => ({
    title: e.title,
    link: `${appUrl}/?event=${e.id}`,
    facts: [
      e.type === 'gig' ? 'Gig' : 'Rehearsal',
      formatDate(e.event_date),
      e.call_time && `call ${formatTime12(e.call_time)}`,
      e.venue,
    ].filter(Boolean).join(' · '),
    answer: e.rsvp === 'iffy'
      ? `You’re down as Iffy${e.iffy_reason ? ` (“${e.iffy_reason}”)` : ''}.`
      : 'You haven’t RSVP’d yet.',
  }));
  const subject = events.length === 1
    ? `RSVP reminder: ${events[0].title} (${formatDate(events[0].event_date)})`
    : `RSVP reminder: ${events.length} upcoming ${bandName} events`;
  const intro = `${bandName} still needs a Yes or No from you for ${events.length === 1 ? 'this event' : 'these events'}:`;
  const footer = footerText(bandName);

  const text = [
    `Hi ${member.name},`,
    '',
    intro,
    ...items.flatMap((i) => ['', i.title, i.facts, i.answer, `RSVP: ${i.link}`]),
    '',
    '--',
    footer,
    appUrl,
  ].join('\n');

  const html = htmlPage({ footer, appUrl, body: `<p style="margin:0 0 16px">Hi ${escapeHtml(member.name)},</p>
    <p style="margin:0">${escapeHtml(intro)}</p>
    ${items.map((i) => `<div style="margin:16px 0 0;padding:16px 0 0;border-top:1px solid #e4dfd8">
      <h2 style="font-size:17px;margin:0 0 4px">${escapeHtml(i.title)}</h2>
      <p style="margin:0 0 4px;font-size:15px;color:#6f6a64">${escapeHtml(i.facts)}</p>
      <p style="margin:0 0 12px;font-size:15px">${escapeHtml(i.answer)}</p>
      <a href="${escapeHtml(i.link)}" style="display:inline-block;background:#c2410c;color:#fff;text-decoration:none;font-weight:600;padding:8px 16px;border-radius:8px">RSVP</a>
    </div>`).join('\n    ')}` });

  return { subject, text, html };
}

// One text however many events there are: names the soonest two and links to the first (or to the app).
function buildReminderText({ bandName, events, appUrl }) {
  const named = events.slice(0, 2).map((e) => `"${shorten(e.title, 40)}" (${formatShortDate(e.event_date)})`);
  const more = events.length - named.length;
  const list = more ? `${named.join(', ')} and ${more} more` : named.join(' and ');
  const link = events.length === 1 ? `${appUrl}/?event=${events[0].id}` : appUrl;
  return `Funklist: ${shorten(bandName, 30)} needs a Yes or No from you for ${list}. ${link} Reply STOP to opt out.`;
}

const queueBand = db.transaction((bandId, today) => {
  const members = db.prepare(`SELECT ${RECIPIENT_COLUMNS} FROM ${RECIPIENT_FROM} WHERE m.band_id = ?`).all(bandId)
    .filter(isReachable);
  const queue = db.prepare('UPDATE band_members SET reminder_due_on = ? WHERE id = ?');
  for (const { id } of members) {
    if (openEvents.get({ memberId: id, today })) queue.run(today, id);
  }
  db.prepare('UPDATE bands SET reminders_queued_on = ? WHERE id = ?').run(today, bandId);
});

async function remindBand(band, today, appUrl, senders) {
  if (band.reminders_queued_on !== today) queueBand(band.id, today);
  const due = db.prepare(`SELECT ${RECIPIENT_COLUMNS} FROM ${RECIPIENT_FROM} WHERE m.band_id = ? AND m.reminder_due_on = ?`)
    .all(band.id, today);
  const unqueue = db.prepare('UPDATE band_members SET reminder_due_on = NULL WHERE id = ?');
  let sent = 0;
  for (const member of due) {
    // Looked up again right before sending: they may have answered since being queued.
    const events = openEvents.all({ memberId: member.id, today });
    try {
      if (events.length && isReachable(member)) {
        await deliver(member, {
          email: buildReminder({ member, bandName: band.name, events, appUrl }),
          text: buildReminderText({ bandName: band.name, events, appUrl }),
        }, senders);
        sent++;
      }
      unqueue.run(member.id);
    } catch (err) {
      // Otherwise they stay queued, and the next check tries again.
      if (err.permanent) unqueue.run(member.id);
      console.error(`Band ${band.id}: failed to send RSVP reminder to member ${member.id}: ${err.message}`);
    }
  }
  if (due.length) console.log(`Band ${band.id}: RSVP reminders processed for ${sent}/${due.length} members`);
}

let running = false;
// Sends whatever reminders are due now. Safe to call as often as you like.
async function sendDueReminders({ appUrl, now = new Date(), mail, sms }) {
  if (running) return; // a slow mail server can outlast the check interval
  running = true;
  try {
    for (const band of db.prepare('SELECT id, name, timezone, reminders_queued_on FROM bands').all()) {
      const tz = band.timezone || DEFAULT_TIMEZONE;
      const today = todayIn(tz, now);
      const hour = hourIn(tz, now);
      if (new Date(`${today}T00:00:00Z`).getUTCDay() !== REMINDER_WEEKDAY) continue;
      if (hour < REMINDER_HOURS[0] || hour >= REMINDER_HOURS[1]) continue;
      await remindBand(band, today, appUrl, { mail, sms });
    }
  } finally {
    running = false;
  }
}

// Checks now (the server may have just been woken for this) and then regularly while it's up.
function startReminders(appUrl) {
  const check = () => sendDueReminders({ appUrl })
    .catch((err) => console.error(`RSVP reminders failed: ${err.message}`));
  check();
  setInterval(check, CHECK_EVERY_MS).unref();
}

module.exports = { sendDueReminders, startReminders };
