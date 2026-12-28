const test = require('node:test');
const assert = require('node:assert/strict');
const { startServer, signUp } = require('./helpers');

const srv = startServer();
const { sendDueReminders } = require('../reminders');
const { normalizePhone } = require('../sms');
const { deliver } = require('../deliver');
test.after(() => srv.close());

const PHONE = '+15552013344';
const settle = () => new Promise((r) => setTimeout(r, 50)); // notifications send in the background
const lastCode = () => /\b(\d{6})\b/.exec(srv.sentTexts.at(-1).body)[1];
const dbUser = (c) => srv.db.prepare('SELECT phone, notify_by FROM users WHERE id = ?').get(c.user.id);

async function addPhone(c, notifyBy) {
  assert.equal((await c.post('/api/auth/phone', { phone: PHONE })).status, 200);
  assert.equal((await c.post('/api/auth/phone/verify', { code: lastCode() })).status, 200);
  if (notifyBy) assert.equal((await c.put('/api/auth/notifications', { notify_by: notifyBy })).status, 200);
}

// Boss's band with one other member, "player", who has an account and email.
async function setup(prefix, email = 'player@example.com') {
  srv.db.exec('DELETE FROM bands; DELETE FROM users');
  const boss = await signUp(srv.base, `${prefix}boss`);
  const band = (await boss.post('/api/bands', { name: 'Brass & Co', timezone: 'America/New_York' })).data;
  const { invite_code: code } = (await boss.get(`/api/bands/${band.id}`)).data;
  const player = await signUp(srv.base, `${prefix}player`, { email });
  await player.post(`/api/invites/${code}/join`, { name: 'Player' });
  const reset = () => { srv.sentMail.length = 0; srv.sentTexts.length = 0; };
  const event = async (extra = {}) => {
    reset();
    const res = await boss.post(`/api/bands/${band.id}/events`, { type: 'gig', title: 'Gala', event_date: '2030-02-01', ...extra });
    await settle();
    return res.data;
  };
  return { boss, band, player, event, reset };
}

test('normalizePhone', () => {
  for (const s of ['5552013344', '(555) 201-3344', '1 555.201.3344', '+1 555 201 3344']) assert.equal(normalizePhone(s), PHONE, s);
  assert.equal(normalizePhone('+44 7700 900123'), '+447700900123');
  for (const s of ['', null, '201-3344', '055 201 3344', '+0123456789', '5552013344x', {}]) assert.equal(normalizePhone(s), null, String(s));
});

test('a number is only saved once its code is confirmed, and starts as email + text', async () => {
  const { player } = await setup('a');
  assert.equal((await player.put('/api/auth/notifications', { notify_by: 'sms' })).status, 400, 'needs a number');
  assert.equal((await player.post('/api/auth/phone', { phone: '123' })).status, 400);
  const sent = await player.post('/api/auth/phone', { phone: '(555) 201-3344' });
  assert.deepEqual(sent.data, { phone: PHONE }, 'the code is not in the response');
  assert.equal(srv.sentTexts.at(-1).to, PHONE);
  assert.equal(dbUser(player).phone, null);
  const code = lastCode();
  assert.equal((await player.post('/api/auth/phone/verify', { code: code === '000000' ? '000001' : '000000' })).status, 400);
  const ok = await player.post('/api/auth/phone/verify', { code });
  assert.equal(ok.data.user.phone, PHONE);
  assert.equal(ok.data.user.notify_by, 'both');
  assert.match(srv.sentTexts.at(-1).body, /^Funklist: You're signed up .*frequency varies.*HELP.*STOP/);
  assert.equal((await player.post('/api/auth/phone/verify', { code })).status, 400, 'single use');
  assert.equal((await player.put('/api/auth/notifications', { notify_by: 'pigeon' })).status, 400);

  const removed = await player.del('/api/auth/phone');
  assert.deepEqual([removed.data.user.phone, removed.data.user.notify_by], [null, 'email']);
});

test('codes expire, lock after 5 wrong tries, belong to one account, and are limited', async () => {
  const { player, boss } = await setup('b');
  const ageCodes = (by) => srv.db.prepare("UPDATE phone_codes SET created_at = datetime(created_at, ?)").run(by);
  await player.post('/api/auth/phone', { phone: PHONE });
  assert.equal((await boss.post('/api/auth/phone/verify', { code: lastCode() })).status, 400, 'someone else’s code');
  assert.equal((await player.post('/api/auth/phone', { phone: PHONE })).status, 429, 'too soon');
  ageCodes('-11 minutes');
  assert.equal((await player.post('/api/auth/phone/verify', { code: lastCode() })).status, 400, 'expired');

  await player.post('/api/auth/phone', { phone: PHONE });
  for (let i = 0; i < 5; i++) await player.post('/api/auth/phone/verify', { code: 'nope' });
  assert.equal((await player.post('/api/auth/phone/verify', { code: lastCode() })).status, 400, 'locked');

  for (let i = 0; i < 3; i++) {
    ageCodes('-1 minute');
    assert.equal((await player.post('/api/auth/phone', { phone: PHONE })).status, 200);
  }
  ageCodes('-1 minute');
  assert.equal((await player.post('/api/auth/phone', { phone: '5552013355' })).status, 429, 'per account');
  assert.equal((await boss.post('/api/auth/phone', { phone: PHONE })).status, 429, 'per number');
  ageCodes('-1 day');
  assert.equal((await player.post('/api/auth/phone', { phone: PHONE })).status, 200, 'next day');
});

test('event notifications go by email, text, or both, as chosen', async () => {
  const { player, boss, band, event } = await setup('c');
  await addPhone(player, 'email');
  let ev = await event();
  assert.deepEqual([srv.sentMail.length, srv.sentTexts.length, ev.emailed, ev.texted], [1, 0, 1, 0]);

  await player.put('/api/auth/notifications', { notify_by: 'both' });
  ev = await event();
  assert.deepEqual([srv.sentMail.length, srv.sentTexts.length, ev.notified, ev.emailed, ev.texted], [1, 1, 1, 1, 1]);

  await player.put('/api/auth/notifications', { notify_by: 'sms' });
  ev = await event({ title: 'The “Big” Gala', call_time: '18:30', venue: 'Hall' });
  assert.deepEqual([srv.sentMail.length, ev.emailed, ev.texted, ev.missing_email], [0, 0, 1, 0]);
  assert.deepEqual(srv.sentTexts, [{
    to: PHONE,
    body: `Funklist: New gig for Brass & Co: "The "Big" Gala" - Fri, Feb 1, call 6:30 PM, Hall. Can you make it? https://funklist.test/?event=${ev.id}`,
  }]);
  await boss.put(`/api/events/${ev.id}/status`, { status: 'confirmed' });
  await boss.put(`/api/events/${ev.id}/status`, { status: 'cancelled' });
  await settle();
  assert.match(srv.sentTexts[1].body, /is confirmed .* You haven't RSVP'd yet: https/);
  assert.match(srv.sentTexts[2].body, /CANCELLED/);

  // Bandmates can't see the number or the choice.
  const members = JSON.stringify((await boss.get(`/api/bands/${band.id}/members`)).data);
  assert.doesNotMatch(members, /5552013344|notify_by/);
  // Password resets are always emailed.
  await player.post('/api/auth/forgot', { identifier: 'player@example.com' });
  await settle();
  assert.equal(srv.sentMail.length, 1);
});

test('someone with a number but no email can still be reached', async () => {
  const { player, event } = await setup('d', null);
  assert.equal((await event()).missing_email, 1);
  await addPhone(player, 'both');
  const ev = await event();
  assert.deepEqual([ev.notified, ev.emailed, ev.texted, ev.missing_email], [1, 0, 1, 0]);
});

test('weekly reminders go out as one text', async () => {
  const { player, event, reset } = await setup('e');
  await addPhone(player, 'sms');
  const run = async (iso) => {
    reset();
    await sendDueReminders({ appUrl: 'https://funklist.test', now: new Date(iso) });
  };
  const gala = await event();
  await run('2030-01-07T14:00:00Z');
  assert.equal(srv.sentMail.length, 0);
  assert.deepEqual(srv.sentTexts.map((t) => t.body), [
    `Funklist: Brass & Co needs a Yes or No from you for "Gala" (Fri, Feb 1). https://funklist.test/?event=${gala.id} Reply STOP to opt out.`,
  ]);
  await run('2030-01-07T15:00:00Z');
  assert.equal(srv.sentTexts.length, 0, 'not twice');
  await event({ title: 'Two', event_date: '2030-02-02' });
  await event({ title: 'Three', event_date: '2030-02-03' });
  await run('2030-01-14T14:00:00Z');
  assert.match(srv.sentTexts[0].body, /"Gala" \(Fri, Feb 1\), "Two" \(Sat, Feb 2\) and 1 more\. https:\/\/funklist\.test Reply/);
});

test('failed texts fall back to email; replying STOP turns texts off', async () => {
  const { player } = await setup('f');
  await addPhone(player, 'sms');
  const member = { id: 1, email: 'player@example.com', user_id: player.user.id, phone: PHONE, notify_by: 'sms' };
  const message = { email: { subject: 'Hi' }, text: 'Hi' };
  const mailed = [];
  const mail = async ({ to }) => void mailed.push(to);
  const failing = (fields) => async () => { throw Object.assign(new Error('nope'), fields); };
  const errorLog = test.mock.method(console, 'error', () => {});
  try {
    assert.deepEqual(await deliver(member, message, { mail, sms: failing({}) }), { email: true, text: false });
    assert.equal(mailed.length, 1);
    assert.equal(dbUser(player).phone, PHONE, 'a passing failure keeps the number');
    await assert.rejects(deliver({ ...member, email: null }, message, { mail, sms: failing({}) }), { permanent: false });

    await deliver(member, message, { mail, sms: failing({ permanent: true, optedOut: true }) });
    assert.deepEqual(dbUser(player), { phone: null, notify_by: 'email' });
    await assert.rejects(deliver({ ...member, email: null }, message, { mail, sms: failing({ permanent: true }) }), { permanent: true });
    // One channel working is enough, so reminders don't repeat it.
    assert.deepEqual(await deliver({ ...member, notify_by: 'both' }, message, { mail: failing({}), sms: async () => {} }),
      { email: false, text: true });
  } finally {
    errorLog.mock.restore();
  }
});
