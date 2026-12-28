const test = require('node:test');
const assert = require('node:assert/strict');
const { startServer, signUp } = require('./helpers');

const srv = startServer();
const { sendDueReminders } = require('../reminders');
test.after(() => srv.close());

const appUrl = 'https://funklist.test';
// 2030-01-07 is a Monday; New York is UTC-5 in January.
const MONDAY_9AM = new Date('2030-01-07T14:00:00Z');
const NEXT_MONDAY = new Date('2030-01-14T14:00:00Z');

// Runs the check and returns the emails it sent, optionally only those to one address.
async function remind(now, to) {
  srv.sentMail.length = 0;
  await sendDueReminders({ appUrl, now });
  return srv.sentMail.filter((m) => !to || m.to === to);
}

// Each test starts clean (one account per email, and no other bands to send for).
async function setup(prefix, timezone = 'America/New_York') {
  srv.db.exec('DELETE FROM bands; DELETE FROM users');
  const boss = await signUp(srv.base, `${prefix}boss`, { email: 'boss@example.com' });
  const band = (await boss.post('/api/bands', { name: 'Brass & Co', timezone })).data;
  const sub = (await boss.post(`/api/bands/${band.id}/members`, { name: 'Sub', email: 'sub@example.com' })).data;
  const event = async (title, date, extra = {}) => (await boss.post(`/api/bands/${band.id}/events`,
    { type: 'gig', title, event_date: date, notify: false, ...extra })).data;
  const rsvp = async (ev, status, extra = {}) => {
    const res = await boss.put(`/api/events/${ev.id}/rsvp`, { status, ...extra });
    assert.equal(res.status, 200);
  };
  return { boss, band, sub, event, rsvp };
}

test('one email lists the upcoming events a member is Iffy on or hasn’t answered', async () => {
  const { boss, band, event, rsvp } = await setup('a');
  await boss.post(`/api/bands/${band.id}/members`, { name: 'No Email' });
  const iffy = await event('Iffy Gig', '2030-02-01', { venue: 'The <Hall>', call_time: '18:30' });
  const open = await event('Open Run', '2030-01-07', { type: 'rehearsal' }); // today still counts
  const yes = await event('Yes Gig', '2030-02-02');
  const no = await event('No Gig', '2030-02-03');
  const cancelled = await event('Cancelled Gig', '2030-02-04');
  await event('Past Gig', '2030-01-06');
  await rsvp(iffy, 'iffy', { iffy_reason: 'Might work late' });
  await rsvp(yes, 'yes');
  await rsvp(no, 'no');
  await boss.put(`/api/events/${cancelled.id}/status`, { status: 'cancelled' });

  const mail = await remind(MONDAY_9AM);
  assert.deepEqual(mail.map((m) => m.to).sort(), ['boss@example.com', 'sub@example.com']);
  const { subject, text } = mail.find((m) => m.to === 'boss@example.com');
  assert.equal(subject, 'RSVP reminder: 2 upcoming Brass & Co events');
  assert.ok(text.indexOf('Open Run') < text.indexOf('Iffy Gig'), 'soonest first');
  assert.match(text, /Rehearsal · Monday, January 7, 2030\nYou haven’t RSVP’d yet\./);
  assert.match(text, /call 6:30 PM · The <Hall>\nYou’re down as Iffy \(“Might work late”\)\./);
  assert.ok(text.includes(`${appUrl}/?event=${iffy.id}`) && text.includes(`${appUrl}/?event=${open.id}`));
  assert.doesNotMatch(text, /Yes Gig|No Gig|Cancelled Gig|Past Gig/);
});

test('members who have answered everything get nothing', async () => {
  const { event, rsvp } = await setup('b');
  await rsvp(await event('Gala', '2030-02-01'), 'yes');
  const mail = await remind(MONDAY_9AM);
  assert.deepEqual(mail.map((m) => m.to), ['sub@example.com']);
  assert.equal(mail[0].subject, 'RSVP reminder: Gala (Friday, February 1, 2030)');
});

test('goes out once a week, only on Monday daytime in the band’s time zone', async () => {
  const { event } = await setup('c');
  await event('Gala', '2030-02-01');
  const count = async (iso) => (await remind(new Date(iso), 'boss@example.com')).length;
  assert.equal(await count('2030-01-07T13:59:00Z'), 0, 'Monday 8:59am');
  assert.equal(await count('2030-01-08T02:00:00Z'), 0, 'Monday 9pm');
  assert.equal(await count('2030-01-08T15:00:00Z'), 0, 'Tuesday');
  assert.equal(await count('2030-01-07T20:00:00Z'), 1, 'a late wake-up still sends');
  await event('Added later', '2030-02-02');
  assert.equal(await count('2030-01-07T21:00:00Z'), 0, 'not twice in a day');
  assert.equal(await count(NEXT_MONDAY), 1, 'again next week');

  const tokyo = await setup('d', 'Asia/Tokyo');
  await tokyo.event('Gala', '2030-02-01');
  assert.equal(await count('2030-01-07T00:00:00Z'), 1, '9am Monday in Tokyo');
});

test('failed sends are retried the same day, except refused addresses', async () => {
  const { event, rsvp } = await setup('e');
  const gala = await event('Gala', '2030-02-01');
  const tried = [];
  const failWith = (fields) => async ({ to }) => {
    tried.push(to);
    if (to === 'boss@example.com') throw Object.assign(new Error('nope'), fields);
  };
  const run = async (send) => {
    tried.length = 0;
    await sendDueReminders({ appUrl, now: MONDAY_9AM, mail: send });
    return [...tried].sort();
  };
  const errorLog = test.mock.method(console, 'error', () => {});
  try {
    assert.deepEqual(await run(failWith({ code: 'ECONNECTION' })), ['boss@example.com', 'sub@example.com']);
    assert.deepEqual(await run(failWith({ code: 'EENVELOPE', responseCode: 451 })), ['boss@example.com'], 'only the failed one');
    assert.deepEqual(await run(failWith({ code: 'EENVELOPE', responseCode: 550 })), ['boss@example.com']);
    assert.deepEqual(await run(failWith({})), [], 'gives up on a refused address');

    // Answering while a retry is pending means no reminder.
    srv.db.prepare('UPDATE bands SET reminders_queued_on = NULL').run();
    await run(failWith({ code: 'ECONNECTION' }));
    await rsvp(gala, 'yes');
    assert.deepEqual(await run(failWith({})), []);
  } finally {
    errorLog.mock.restore();
  }
});
