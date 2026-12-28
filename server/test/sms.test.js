// The real Twilio path, with fetch stubbed so nothing leaves the machine.
const test = require('node:test');
const assert = require('node:assert/strict');

function loadSms(env) {
  for (const k of ['TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN', 'TWILIO_FROM']) delete process.env[k];
  Object.assign(process.env, env);
  delete require.cache[require.resolve('../sms')];
  return require('../sms');
}
const TWILIO = { NODE_ENV: 'test', TWILIO_ACCOUNT_SID: 'ACtest', TWILIO_AUTH_TOKEN: 'tok', TWILIO_FROM: '+15550001111' };

test('sends through Twilio and classifies errors', async () => {
  const fetchMock = test.mock.method(globalThis, 'fetch', async () => new Response('{}', { status: 201 }));
  try {
    await loadSms(TWILIO).sendText({ to: '+15552013344', body: 'Hi & bye' });
    const [url, req] = fetchMock.mock.calls[0].arguments;
    assert.equal(url, 'https://api.twilio.com/2010-04-01/Accounts/ACtest/Messages.json');
    assert.equal(req.headers.Authorization, `Basic ${Buffer.from('ACtest:tok').toString('base64')}`);
    assert.deepEqual(Object.fromEntries(req.body), { To: '+15552013344', Body: 'Hi & bye', From: '+15550001111' });

    const { sendText } = loadSms({ ...TWILIO, TWILIO_FROM: 'MGtest' });
    await sendText({ to: '+15552013344', body: 'Hi' });
    assert.equal(fetchMock.mock.calls[1].arguments[1].body.get('MessagingServiceSid'), 'MGtest');

    const failWith = (status, body) => fetchMock.mock.mockImplementation(async () => new Response(body, { status }));
    failWith(400, JSON.stringify({ code: 21610, message: 'to +15552013344' }));
    await assert.rejects(sendText({ to: '+15552013344', body: 'Hi' }),
      (e) => e.optedOut && e.permanent && !e.message.includes('2013344'));
    failWith(503, 'oops');
    await assert.rejects(sendText({ to: '+15552013344', body: 'Hi' }), { permanent: false, optedOut: false });
  } finally {
    fetchMock.mock.restore();
  }
});

test('production without Twilio has texting off', async () => {
  const log = test.mock.method(console, 'log', () => {});
  try {
    const sms = loadSms({ NODE_ENV: 'production' });
    assert.equal(sms.smsAvailable, false);
    await assert.rejects(sms.sendText({ to: '+15552013344', body: 'Hi' }));
    assert.equal(log.mock.calls.some((c) => String(c.arguments[0]).includes('2013344')), false);
  } finally {
    log.mock.restore();
    process.env.NODE_ENV = 'test';
  }
});
