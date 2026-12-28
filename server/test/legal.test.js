const test = require('node:test');
const assert = require('node:assert/strict');
process.env.MAIL_FROM = 'Funklist <hello@funklist.test>';
const { startServer } = require('./helpers');

const srv = startServer();
test.after(() => srv.close());

// What Twilio's campaign reviewers require, on pages that need no sign-in.
test('privacy, terms and text sign-up pages are public and carry the required wording', async () => {
  const get = async (path) => {
    const res = await fetch(srv.base + path);
    assert.equal(res.status, 200, path);
    assert.match(res.headers.get('content-type'), /text\/html/);
    return res.text();
  };
  const privacy = await get('/privacy');
  assert.match(privacy, /<h1>Privacy Policy<\/h1>/);
  assert.ok(privacy.includes('We do not sell or share your SMS opt-in data or personal information with third parties for marketing purposes.'));
  const terms = await get('/terms');
  for (const words of [/message frequency varies/, /message and data rates may apply/, /<strong>[^<]*reply STOP/, /<strong>[^<]*reply HELP/,
    /href="\/privacy"/, /Carriers are not liable for any delayed or undelivered messages/]) assert.match(terms, words);
  for (const html of [privacy, terms]) assert.ok(html.includes('mailto:hello@funklist.test'));
  await get('/text-signup');
});
