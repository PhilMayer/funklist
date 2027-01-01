// Public pages: /privacy, /terms, and /text-signup (shows the sign-up form, which is behind a login, to
// Twilio's reviewers). Plain server-rendered HTML, so they work without JavaScript or an account.
// Keep them true: update them when the app starts collecting, sharing, or texting something new.
const express = require('express');
const { smsAvailable } = require('./sms');

const UPDATED = 'December 28, 2026';

// People write here for help or to have their data deleted: CONTACT_EMAIL, or the address our emails come from.
const CONTACT_EMAIL = process.env.CONTACT_EMAIL
  || /[^\s<>"]+@[^\s<>"]+\.[^\s<>"]+/.exec(process.env.MAIL_FROM || '')?.[0]
  || null;
const escapeHtml = (s) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const contact = CONTACT_EMAIL
  ? `<a href="mailto:${escapeHtml(CONTACT_EMAIL)}">${escapeHtml(CONTACT_EMAIL)}</a>`
  : '<strong>[contact email not configured]</strong>';

const page = (title, body, updated = UPDATED) => `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<title>${title} · Funklist</title>
<style>
  :root { --bg: #f6f4f1; --surface: #fff; --text: #1d1b19; --muted: #6f6a64; --border: #e4dfd8; --accent: #c2410c; color-scheme: light dark; }
  @media (prefers-color-scheme: dark) { :root { --bg: #171615; --surface: #211f1e; --text: #f3f0ec; --muted: #a8a29b; --border: #3a3634; --accent: #fb923c; } }
  body { margin: 0; padding: 24px 16px 48px; background: var(--bg); color: var(--text); font: 16px/1.6 system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; }
  header, main, footer { max-width: 680px; margin: 0 auto; }
  header a { font-weight: 700; font-size: 1.15rem; color: var(--text); text-decoration: none; }
  main { margin-top: 20px; padding: 8px 28px 24px; background: var(--surface); border: 1px solid var(--border); border-radius: 10px; }
  h1 { margin: 16px 0 0; line-height: 1.2; } h2 { margin: 32px 0 8px; font-size: 1.2rem; }
  a { color: var(--accent); } li { margin: 6px 0; } .muted, footer { color: var(--muted); font-size: 0.9rem; }
  img { display: block; max-width: 100%; border: 1px solid var(--border); border-radius: 8px; }
  footer { margin-top: 20px; }
  @media (max-width: 480px) { main { padding: 4px 18px 18px; } }
</style>
</head>
<body>
<header><a href="/">♫ Funklist</a></header>
<main>
<h1>${title}</h1>
<p class="muted">Last updated ${updated}</p>
${body}
</main>
<footer><a href="/privacy">Privacy Policy</a> · <a href="/terms">Terms and Conditions</a> · <a href="/">Funklist home</a></footer>
</body>
</html>`;

const privacy = page('Privacy Policy', `
<p>Funklist helps bands keep track of who is coming to rehearsals and gigs. This policy explains what Funklist collects, why, and who sees it.</p>

<h2>Text messages</h2>
<p><strong>We do not sell or share your SMS opt-in data or personal information with third parties for marketing purposes.</strong>
Your mobile number and your consent to receive texts are not shared with any third parties or affiliates for marketing or promotional purposes.</p>
<ul>
  <li>We have your mobile number only if you enter it on your Account page. We send notifications to it only after you confirm it with a code we text you.</li>
  <li>We use it only to text you that code, a confirmation, and notifications about your bands’ events.</li>
  <li>Your bandmates can’t see your number.</li>
  <li>We pass your number and the text of each message to Twilio, the company that delivers our texts, only so it can deliver them.</li>
  <li>You can remove your number on your Account page, or reply <strong>STOP</strong> to any text. See the <a href="/terms">Terms and Conditions</a>.</li>
</ul>

<h2>What we collect</h2>
<ul>
  <li><strong>Your account:</strong> your username, name, and a scrambled (hashed) form of your password; your email address if you give one; your mobile number if you add one, and whether you want email, texts, or both.</li>
  <li><strong>Google sign-in, if you use it:</strong> your name, email address, and Google account ID. We don’t get your Google password or access to anything else in your Google account.</li>
  <li><strong>Your bands:</strong> the bands you belong to, the instruments you play, events, and your RSVPs, including any reason you give for being Iffy.</li>
  <li><strong>Details bandmates add:</strong> a member of a band can add someone who isn’t on Funklist yet, with their name, instrument, and email address.</li>
  <li><strong>Technical information:</strong> IP addresses, used briefly to limit repeated sign-in attempts, and server logs, used to keep the site working.</li>
</ul>

<h2>How we use it</h2>
<p>To run Funklist: signing you in, showing your band who is coming, sending event notifications and RSVP reminders, sending password reset links, and fixing problems. We don’t show ads, and we don’t use your information for marketing.</p>

<h2>Who can see it</h2>
<ul>
  <li><strong>Your bandmates</strong> can see your name, the email address on your band profile, your instruments, and your RSVPs with any reason you give. If you add or change an event, replies to the notification email go to your address.</li>
  <li><strong>Companies that help us run Funklist:</strong> Fly.io (hosting), Google (sending email, and sign-in if you use it), and Twilio (sending texts). They get only what they need to do that.</li>
  <li><strong>Calendar apps:</strong> if you subscribe to your Funklist calendar, anyone with its private link can see your events. You can replace the link in the app.</li>
  <li><strong>The law:</strong> we may disclose information if the law requires it.</li>
</ul>
<p>We don’t sell your information.</p>

<h2>Cookies</h2>
<p>We use one cookie, which keeps you signed in, and your browser’s storage to remember small choices such as the band you last viewed. We don’t use advertising or analytics cookies. The sign-in page loads Google’s sign-in button, and Google may set its own cookies there.</p>

<h2>How long we keep it, and deleting it</h2>
<p>We keep your information while you have an account. You can change your email address, remove your mobile number, or leave a band (which deletes your RSVPs there) at any time in the app. To get a copy of your information, or to have your account or a profile a bandmate made for you deleted, email ${contact}. Copies in backups may last a little longer. To prevent abuse, we keep a record of the confirmation codes we text, with the number, for at least a day, even if you remove the number.</p>

<h2>Security</h2>
<p>Funklist is served over an encrypted connection, and passwords are stored only in hashed form. No service can promise perfect security.</p>

<h2>Children</h2>
<p>Funklist isn’t meant for children under 13, and we don’t knowingly collect their information.</p>

<h2>Changes</h2>
<p>If this policy changes, we’ll update this page and the date at the top.</p>

<h2>Contact</h2>
<p>Questions? Email ${contact}.</p>`);

const terms = page('Terms and Conditions', `
<p>These terms cover your use of Funklist, a website that helps bands keep track of who is coming to rehearsals and gigs, and its text messages. By using Funklist you agree to them. How we handle your information is in our <a href="/privacy">Privacy Policy</a>.</p>

<h2 id="texts">Text message terms (Funklist band event texts)</h2>
<ul>
  <li><strong>What you’ll get:</strong> texts about events in your bands: new rehearsals and gigs, confirmations, cancellations, and reminders to RSVP. You’ll also get a code to confirm your number and a message saying you’re signed up. We don’t send marketing texts.</li>
  <li><strong>How you sign up:</strong> texts are optional. While signed in, you enter your mobile number on your Account page, tick a box agreeing to get texts, and type in the code we text you. You don’t need to get texts to use Funklist. <a href="/text-signup">See the sign-up form</a>.</li>
  <li><strong>How often:</strong> message frequency varies with how many events your bands have. RSVP reminders come at most once a week for each band.</li>
  <li><strong>Cost:</strong> message and data rates may apply. Funklist doesn’t charge for texts, but your mobile carrier may.</li>
  <li><strong>To stop: reply STOP to any text to cancel.</strong> You’ll get one message confirming it, and no more after that. You can also remove your number or switch to email on your Account page.</li>
  <li><strong>To start again: reply START,</strong> then add your number again on your Account page.</li>
  <li><strong>For help: reply HELP to any text,</strong> or email ${contact}.</li>
  <li><strong>Delivery:</strong> texts can be late or go missing. Carriers are not liable for any delayed or undelivered messages.</li>
  <li><strong>Your number:</strong> add only a number that is yours, and update or remove it if it changes.</li>
  <li><strong>Privacy:</strong> we don’t share your number or your consent to get texts with third parties for marketing. See our <a href="/privacy">Privacy Policy</a>.</li>
</ul>

<h2>Your account</h2>
<p>You must be at least 13 to use Funklist. Keep your password to yourself; you’re responsible for what happens under your account. Add other people’s details only if they’d be fine with it.</p>

<h2>Using Funklist fairly</h2>
<p>Don’t break the law, harass anyone, try to get into other people’s accounts or bands, send spam, or disrupt the site. We may suspend or remove accounts that do.</p>

<h2>What you add</h2>
<p>What you add to Funklist stays yours. You let us store it, show it to your bandmates, and include it in notifications so that Funklist works.</p>

<h2>No guarantees</h2>
<p>Funklist is provided “as is”, without warranties of any kind. It may be unavailable or make mistakes, so check anything important with your band directly. As far as the law allows, we aren’t liable for indirect losses, such as a missed gig or lost income, that come from using Funklist or not being able to use it.</p>

<h2>Changes and ending</h2>
<p>We may change or stop Funklist, or update these terms; the date at the top shows the latest version. You can stop using Funklist at any time, and email us to have your account deleted.</p>

<h2>Contact</h2>
<p>Email ${contact}.</p>`);

// Twilio rejects a campaign (error 30909) unless this page invites people to sign up and shows each step.
// The form's wording is repeated as text because automated checks can't read it in the screenshots.
const textSignup = page('Get Funklist texts', `
<p><strong>Sign up to get text messages from Funklist about your bands’ rehearsals and gigs.</strong>
We’ll text you when an event is added, confirmed, or cancelled, and remind you to RSVP.</p>
<ul>
  <li>Message frequency varies with how many events your bands have. RSVP reminders come at most once a week for each band.</li>
  <li>Message and data rates may apply.</li>
  <li><strong>Reply STOP to opt out. Reply HELP for help,</strong> or email ${contact}.</li>
  <li>Texts are optional, and we don’t send marketing texts.</li>
  <li><a href="/terms">Terms and Conditions</a> · <a href="/privacy">Privacy Policy</a></li>
</ul>

<h2>How to sign up</h2>
<p>The only way to sign up is with the form on your Funklist Account page. You need a Funklist account to see it, so each step is shown here. The phone number in the pictures is made up.</p>

<h2>1. Choose “Get texts too”</h2>
<p><a href="/?signin">Sign in to Funklist</a> or <a href="/?signup">create an account</a>, open <strong>Account</strong>, and choose <strong>Get texts too</strong> under Notifications.${smsAvailable ? '' : ' (We’re about to launch texts; the button appears once they’re switched on.)'}</p>
<img src="/text-signup/0-start.jpg" alt="Notifications on the Account page, with a “Get texts too” button">

<h2>2. Enter your mobile number and agree to get texts</h2>
<p>Tick the box, which starts unticked, and press <strong>Yes, text me a code</strong>. You can’t continue without ticking it. It says:</p>
<blockquote>I agree to get texts from Funklist about my bands’ events: new events, confirmations, cancellations, and RSVP reminders. Message frequency varies. Msg &amp; data rates may apply. Reply HELP for help or STOP to opt out.</blockquote>
<img src="/text-signup/1-form.jpg" alt="The sign-up form: a mobile number field, an unticked consent box, links to the Terms and Privacy Policy, and a “Yes, text me a code” button">

<h2>3. Enter the code we text you</h2>
<p>This is the first text you get. It proves the number is yours:</p>
<blockquote>Funklist: [123456] is your code to get band event texts. It expires in 10 minutes. Msg &amp; data rates may apply. Reply HELP for help, STOP to opt out.</blockquote>
<img src="/text-signup/2-code.jpg" alt="The form asking for the 6-digit code">

<h2>4. You’re signed up</h2>
<p>We text you to confirm:</p>
<blockquote>Funklist: You're signed up for band event texts. Msg frequency varies. Msg &amp; data rates may apply. Reply HELP for help, STOP to cancel.</blockquote>
<p>You can then choose email, text, or both, or remove your number, on the same page.</p>
<img src="/text-signup/3-done.jpg" alt="Notification settings with a confirmed number and choices of email, text, or both">`, 'January 1, 2027');

const router = express.Router();
const send = (html) => (req, res) => res.type('html').send(html);
router.get('/privacy', send(privacy));
router.get('/terms', send(terms));
router.get('/text-signup', send(textSignup));

module.exports = { router };
