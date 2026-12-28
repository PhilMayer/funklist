const test = require('node:test');
const assert = require('node:assert/strict');
const { startServer, signUp } = require('./helpers');
const { todayIn } = require('../time');

const srv = startServer();
test.after(() => srv.close());

// A band with an admin ("boss"), a regular member ("player", with an email), and a sub with no account.
async function setup(prefix) {
  const boss = await signUp(srv.base, `${prefix}boss`, { email: `${prefix}boss@example.com` });
  const band = (await boss.post('/api/bands', { name: `${prefix} Band`, timezone: 'America/New_York' })).data;
  const sub = (await boss.post(`/api/bands/${band.id}/members`, { name: 'Sub', email: 'sub@example.com' })).data;
  const { invite_code: code } = (await boss.get(`/api/bands/${band.id}`)).data;
  const player = await signUp(srv.base, `${prefix}player`, { email: `${prefix}player@example.com` });
  await player.post(`/api/invites/${code}/join`, {});
  const members = (await boss.get(`/api/bands/${band.id}/members`)).data;
  const id = (name) => members.find((m) => m.name === name).id;
  return { boss, player, band, subId: sub.id, playerId: id(`${prefix}player`), bossId: id(`${prefix}boss`) };
}

const tomorrow = () => {
  const d = new Date(`${todayIn('America/New_York')}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};

test('new events email the rest of the band, not the creator', async () => {
  const { boss, band } = await setup('n');
  srv.sentMail.length = 0;
  const ev = await boss.post(`/api/bands/${band.id}/events`, { type: 'gig', title: 'Opening Night', event_date: tomorrow() });
  assert.equal(ev.status, 201);
  assert.equal(ev.data.notified, 2);
  await new Promise((r) => setTimeout(r, 50)); // emails send in the background
  assert.deepEqual(srv.sentMail.map((m) => m.to).sort(), ['nplayer@example.com', 'sub@example.com']);
  assert.match(srv.sentMail[0].text, /https:\/\/funklist\.test\/\?event=\d+/);
  // The footer says why the email came and where to change the address.
  assert.ok(srv.sentMail[0].text.includes(`member of ${band.name} on Funklist`));
  assert.match(srv.sentMail[0].text, /Members tab\. To choose email or texts, open Account on Funklist\.\nhttps:\/\/funklist\.test$/);
});

test('RSVPs: own answer, Iffy reasons, and cancelled events', async () => {
  const { player, band } = await setup('r');
  const ev = (await player.post(`/api/bands/${band.id}/events`, { type: 'rehearsal', title: 'Run', event_date: tomorrow(), notify: false })).data;
  const me = player.user && (await player.get(`/api/bands/${band.id}/members`)).data.find((m) => m.is_me).id;

  const myStatus = async () => (await player.get(`/api/bands/${band.id}/events/overview`)).data.events.find((e) => e.id === ev.id).my_status;
  assert.equal(await myStatus(), null, 'overview: no answer yet');
  let r = await player.put(`/api/events/${ev.id}/rsvp`, { status: 'iffy', iffy_reason: '  Might work late ' });
  assert.equal(await myStatus(), 'iffy', 'overview shows my own answer');
  assert.deepEqual(r.data.attendance.responses[me], { status: 'iffy', instrument_id: null, iffy_reason: 'Might work late' });
  r = await player.put(`/api/events/${ev.id}/rsvp`, { status: 'yes' });
  assert.equal(r.data.attendance.responses[me].iffy_reason, null, 'answering Yes clears the reason');
  assert.equal((await player.put(`/api/events/${ev.id}/rsvp`, { status: 'maybe' })).status, 400);
  assert.equal((await player.put(`/api/events/${ev.id}/rsvp`, { status: 'iffy', iffy_reason: 'x'.repeat(201) })).status, 400);

  await player.put(`/api/events/${ev.id}/status`, { status: 'cancelled' });
  assert.equal((await player.put(`/api/events/${ev.id}/rsvp`, { status: 'yes' })).status, 409);
  const upcoming = (await player.get(`/api/bands/${band.id}/events`)).data;
  assert.ok(!upcoming.some((e) => e.id === ev.id), 'cancelled events are left off the list');
  const overview = (await player.get(`/api/bands/${band.id}/events/overview`)).data;
  assert.equal(overview.events.find((e) => e.id === ev.id).status, 'cancelled', '...but shown in the overview');
});

test('status changes email the band once per change', async () => {
  const { boss, band } = await setup('s');
  const ev = (await boss.post(`/api/bands/${band.id}/events`, { type: 'gig', title: 'Gala', event_date: tomorrow(), notify: false })).data;
  srv.sentMail.length = 0;
  assert.equal((await boss.put(`/api/events/${ev.id}/status`, { status: 'confirmed' })).data.notified, 2);
  assert.equal((await boss.put(`/api/events/${ev.id}/status`, { status: 'confirmed' })).data.unchanged, true);
  assert.equal((await boss.put(`/api/events/${ev.id}/status`, { status: 'unconfirmed' })).status, 400);
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(srv.sentMail.length, 2);
  assert.ok(srv.sentMail.every((m) => m.subject.startsWith('Confirmed: Gala')));
});

test('admins can RSVP for others and manage admins; members cannot', async () => {
  const { boss, player, band, subId, playerId, bossId } = await setup('a');
  const ev = (await boss.post(`/api/bands/${band.id}/events`, { type: 'gig', title: 'Show', event_date: tomorrow(), notify: false })).data;

  const forSub = await boss.put(`/api/events/${ev.id}/rsvp`, { member_id: subId, status: 'iffy', iffy_reason: 'Texted me' });
  assert.equal(forSub.data.attendance.responses[subId].status, 'iffy');
  assert.equal(forSub.data.attendance.responses[bossId], undefined, "admin's own RSVP untouched");
  assert.equal((await player.put(`/api/events/${ev.id}/rsvp`, { member_id: subId, status: 'no' })).status, 403);

  assert.equal((await player.put(`/api/members/${playerId}/admin`, { is_admin: true })).status, 403);
  assert.equal((await boss.put(`/api/members/${subId}/admin`, { is_admin: true })).status, 400, 'needs an account');
  assert.equal((await boss.put(`/api/members/${bossId}/admin`, { is_admin: false })).status, 409, 'last admin');
  assert.equal((await boss.put(`/api/members/${playerId}/admin`, { is_admin: true })).data.is_admin, true);
  assert.equal((await player.put(`/api/events/${ev.id}/rsvp`, { member_id: subId, status: 'yes' })).status, 200);
});

test("a gig's captains and creator can RSVP for others on that gig only", async () => {
  const { boss, player, band, subId, playerId } = await setup('c2');
  const create = (who, type, extra = {}) => who.post(`/api/bands/${band.id}/events`,
    { type, title: type, event_date: tomorrow(), notify: false, ...extra }).then((r) => r.data);
  const forSub = (who, ev) => who.put(`/api/events/${ev.id}/rsvp`, { member_id: subId, status: 'yes' }).then((r) => r.status);

  assert.equal(await forSub(player, await create(player, 'gig')), 200, 'gig creator');
  assert.equal(await forSub(player, await create(player, 'rehearsal')), 403, 'rehearsal creator');
  assert.equal(await forSub(player, await create(boss, 'gig')), 403, 'someone else\'s gig');
  const captained = await create(boss, 'gig', { captain_ids: [playerId] });
  assert.equal(await forSub(player, captained), 200, 'captain');
  const res = await player.put(`/api/events/${captained.id}/rsvp`, { member_id: subId, status: 'iffy', instrument_id: null });
  assert.equal(res.data.attendance.responses[subId].status, 'iffy');
});

test('Upcoming vs Past follows the band time zone', async () => {
  const { boss, band } = await setup('t');
  const today = todayIn('America/New_York');
  const ev = (await boss.post(`/api/bands/${band.id}/events`, { type: 'gig', title: 'Tonight', event_date: today, notify: false })).data;
  const upcoming = async () => (await boss.get(`/api/bands/${band.id}/events`)).data.some((e) => e.id === ev.id);
  assert.equal(await upcoming(), true, "today's event is upcoming in the band's zone");
  // A zone where it's already tomorrow somewhere else in the world moves it to Past if that date is later.
  await boss.put(`/api/bands/${band.id}`, { timezone: 'Pacific/Kiritimati' }); // UTC+14
  const kiritimatiToday = todayIn('Pacific/Kiritimati');
  assert.equal(await upcoming(), kiritimatiToday <= today);
});

test('calendar feed: secret link, valid output, reset kills the old link', async () => {
  const { boss, band } = await setup('c');
  await boss.post(`/api/bands/${band.id}/events`, { type: 'gig', title: 'Feed Gig', event_date: tomorrow(), notify: false });
  const links = (await boss.get('/api/me/calendar')).data;
  assert.deepEqual(Object.keys(links).sort(), ['url', 'webcal_url']);
  const path = new URL(links.url).pathname;
  const feed = await fetch(srv.base + path);
  assert.equal(feed.status, 200);
  assert.match(feed.headers.get('content-type'), /text\/calendar/);
  assert.match(await feed.text(), /SUMMARY:Feed Gig/);
  await boss.post('/api/me/calendar/reset');
  assert.equal((await fetch(srv.base + path)).status, 404);
});

test('gig captains: up to two band members, none for rehearsals, shown in lists and emails', async () => {
  const { boss, player, band, subId, playerId, bossId } = await setup('cap');
  const post = (body) => boss.post(`/api/bands/${band.id}/events`, { type: 'gig', title: 'Captained', event_date: tomorrow(), ...body });

  assert.equal((await post({ captain_ids: [bossId, playerId, subId] })).status, 400, 'more than two');
  const outsider = await setup('capx');
  assert.equal((await post({ captain_ids: [outsider.bossId] })).status, 400, 'not in this band');
  assert.equal((await post({ captain_ids: 'nope' })).status, 400);

  srv.sentMail.length = 0;
  const gig = (await post({ captain_ids: [playerId, bossId, playerId] })).data; // duplicates collapse
  assert.deepEqual(gig.captains.map((c) => c.id), [playerId, bossId], 'kept in the order given');
  await new Promise((r) => setTimeout(r, 50));
  assert.ok(srv.sentMail.every((m) => m.text.includes(`Captains: 🧑‍✈️ ${'capplayer'}, 🧑‍✈️ capboss`)));

  const list = (await player.get(`/api/bands/${band.id}/events`)).data;
  assert.deepEqual(list.find((e) => e.id === gig.id).captain_ids, [playerId, bossId]);

  // Leaving captain_ids out of an edit keeps them; [] clears them; switching to rehearsal drops them.
  const edit = (body) => player.put(`/api/events/${gig.id}`, { type: 'gig', title: 'Captained', event_date: tomorrow(), ...body });
  assert.equal((await edit({})).data.captains.length, 2);
  assert.deepEqual((await edit({ captain_ids: [subId] })).data.captains.map((c) => c.name), ['Sub']);
  assert.equal((await edit({ type: 'rehearsal' })).data.captains.length, 0);

  const rehearsal = (await boss.post(`/api/bands/${band.id}/events`, {
    type: 'rehearsal', title: 'Practice', event_date: tomorrow(), captain_ids: [bossId],
  })).data;
  assert.deepEqual(rehearsal.captains, []);

  // Removing a member from the band removes them as captain.
  const sole = (await post({ captain_ids: [subId] })).data;
  assert.equal((await boss.del(`/api/members/${subId}`)).status, 204);
  assert.deepEqual((await boss.get(`/api/events/${sole.id}`)).data.captains, []);
});
