import { useState } from 'react';
import { api } from '../api';

const CHOICES = [
  { value: 'email', label: 'Email' },
  { value: 'sms', label: 'Text' },
  { value: 'both', label: 'Email and text' },
];

// '+15552013344' → '(555) 201-3344'; other countries' numbers are shown as they are.
const formatPhone = (phone) => phone.replace(/^\+1(\d{3})(\d{3})(\d{4})$/, '($1) $2-$3');

// Where band notifications go. Texts need a mobile number, confirmed with a texted code.
export default function NotificationSettings({ user, onUserUpdated }) {
  const [step, setStep] = useState(null); // null | 'phone' | 'code'
  const [phone, setPhone] = useState('');
  const [agreed, setAgreed] = useState(false); // carriers require this to start unticked
  const [sentTo, setSentTo] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function run(action) {
    setError('');
    setBusy(true);
    try {
      await action();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const sendCode = (e) => {
    e.preventDefault();
    run(async () => {
      setSentTo((await api.sendPhoneCode(phone)).phone);
      setCode('');
      setStep('code');
    });
  };
  const verify = (e) => {
    e.preventDefault();
    run(async () => {
      onUserUpdated((await api.verifyPhone(code)).user);
      setPhone('');
      setAgreed(false);
      setStep(null);
    });
  };
  const choose = (value) => run(async () => onUserUpdated((await api.setNotifyBy(value)).user));
  const removePhone = () => {
    if (!window.confirm('Remove your mobile number? You’ll get band notifications by email only.')) return;
    run(async () => onUserUpdated((await api.removePhone()).user));
  };
  const goTo = (next) => {
    setError('');
    setStep(next);
  };

  return (
    <section className="account-section" aria-labelledby="notifications-heading">
      <h2 id="notifications-heading">Notifications</h2>
      <p className="muted small-text">
        New events, confirmations, cancellations, and weekly RSVP reminders, for all your bands.
      </p>

      {user.phone && (
        <>
          <fieldset className="notify-choices" disabled={busy}>
            <legend className="label">Send them by</legend>
            {CHOICES.map(({ value, label }) => (
              <label key={value} className="checkbox">
                <input type="radio" name="notify-by" checked={user.notify_by === value} onChange={() => choose(value)} />
                <span>{label}</span>
              </label>
            ))}
          </fieldset>
          {!step && (
            <p className="notify-phone">
              Texts go to <strong>{formatPhone(user.phone)}</strong>
              <button type="button" className="link" onClick={() => goTo('phone')}>Change</button>
              <button type="button" className="link" onClick={removePhone} disabled={busy}>Remove</button>
            </p>
          )}
        </>
      )}
      {!user.phone && !step && (
        <div className="notify-phone">
          <span>You get these by email.</span>
          <button type="button" className="ghost" onClick={() => goTo('phone')}>Get texts too</button>
        </div>
      )}

      {step === 'phone' && (
        <form onSubmit={sendCode} className="notify-form">
          <label className="field">
            <span className="label">Mobile number</span>
            <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="(555) 201-3344"
              autoComplete="tel" required autoFocus />
          </label>
          <label className="checkbox notify-consent">
            <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} required />
            <span>
              I agree to get texts from Funklist about my bands’ events: new events, confirmations, cancellations,
              and RSVP reminders. Message frequency varies. Msg &amp; data rates may apply. Reply HELP for help or
              STOP to opt out.
            </span>
          </label>
          <p className="muted small-text">
            Texts are optional, and bandmates can’t see your number. We’ll text you a code to confirm it.
            See the <a href="/terms" target="_blank">Terms</a> and <a href="/privacy" target="_blank">Privacy Policy</a>.
          </p>
          <div className="form-actions">
            <button type="button" className="ghost" onClick={() => goTo(null)}>Cancel</button>
            <button type="submit" className="primary" disabled={busy}>{busy ? 'Sending…' : 'Yes, text me a code'}</button>
          </div>
        </form>
      )}
      {step === 'code' && (
        <form onSubmit={verify} className="notify-form">
          <label className="field">
            <span className="label">Code sent to {formatPhone(sentTo)}</span>
            <input value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" maxLength={7}
              autoComplete="one-time-code" placeholder="6-digit code" required autoFocus />
          </label>
          <div className="form-actions">
            <button type="button" className="ghost" onClick={() => goTo('phone')}>Back</button>
            <button type="submit" className="primary" disabled={busy}>{busy ? 'Checking…' : 'Confirm'}</button>
          </div>
        </form>
      )}
      {error && <p className="form-error" role="alert">{error}</p>}
    </section>
  );
}
