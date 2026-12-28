# Twilio A2P 10DLC campaign answers

Copy these into the Twilio Console when registering the campaign. Based on Twilio's
[Campaign Onboarding Guide](https://help.twilio.com/articles/11847054539547), read December 28, 2026.
**Deploy first**: reviewers open the links, so all three pages have to be live.

Reviewers check that everything matches. The brand name you register has to appear on the privacy page. These pages and
texts say "Funklist"; if you register under another name, add it to `server/legal.js` (for example "Funklist, run by NAME").

## Use case
- Sole Proprietor brand (no EIN): **Sole Proprietor**, the only choice offered.
- Brand with an EIN: **Low Volume Mixed** (event notifications plus the codes that confirm a number).

## Campaign description
> Messages are sent by Funklist, a website that bands use to track attendance at rehearsals and gigs, to band members who have an account and opted in to texts. Messages include one-time codes to confirm the member's phone number, notices when a rehearsal or gig in their band is added, confirmed, or cancelled, and weekly reminders to RSVP. No marketing messages are sent.

## How users sign up (1,000 characters max)
> Members sign in at https://funklist.fly.dev, open their Account page, and choose "Get texts too" under Notifications. They enter their mobile number and tick a consent box, which is not pre-selected, agreeing to get texts from Funklist about their bands' events. The form states the types of messages, that message frequency varies, that message and data rates may apply, and to reply HELP for help or STOP to opt out, and links to the Terms and Privacy Policy. They press "Yes, text me a code", then enter the 6-digit code texted to them to prove the number is theirs. They then get a text confirming they are signed up. Texts are optional and not needed to use Funklist. The form is behind a login, so screenshots of each step are at https://funklist.fly.dev/text-signup.

## Links
| Field | URL |
|---|---|
| Public URL showing the sign-up flow | https://funklist.fly.dev/text-signup |
| Privacy policy | https://funklist.fly.dev/privacy |
| Terms and conditions | https://funklist.fly.dev/terms |

## Sample messages
1. > Funklist: New gig for [Band name]: "[Event title]" - [Fri, Feb 1], call [6:30 PM], [Venue]. Can you make it? https://funklist.fly.dev/?event=[123]
2. > Funklist: "[Event title]" with [Band name] is confirmed - [Fri, Feb 1], call [6:30 PM], [Venue]. You haven't RSVP'd yet: https://funklist.fly.dev/?event=[123]
3. > Funklist: CANCELLED - "[Event title]" with [Band name] on [Fri, Feb 1] is no longer happening. https://funklist.fly.dev/?event=[123]
4. > Funklist: [Band name] needs a Yes or No from you for "[Event title]" ([Fri, Feb 1]). https://funklist.fly.dev/?event=[123] Reply STOP to opt out.
5. > Funklist: [123456] is your code to get band event texts. It expires in 10 minutes. Msg & data rates may apply. Reply HELP for help, STOP to opt out.

Tick **Messages will include embedded links**. Leave phone numbers, direct lending, and age-gated content unticked.

## Keywords and automatic replies
- **Opt-in keywords:** leave empty; nobody signs up by texting a keyword.
- **Opt-in confirmation (the app sends this):**
  > Funklist: You're signed up for band event texts. Msg frequency varies. Msg & data rates may apply. Reply HELP for help, STOP to cancel.
- **Opt-out and help:** Twilio answers STOP and HELP. If the Console lets you set the replies (Advanced Opt-Out on the
  messaging service), use these, with the contact address shown on the privacy page:
  > Funklist: You're unsubscribed from band event texts. No more messages will be sent. Reply START to resubscribe.

  > Funklist band event texts: for help, email [contact email]. Msg frequency varies. Msg & data rates may apply. Reply STOP to cancel.
