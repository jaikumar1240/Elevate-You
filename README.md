# DebugYourCareer

A mobile-first website for booking 1:1 career coaching sessions for Indian students and recent graduates. ₹89 diagnosis sessions, resume reviews, mock interviews, and placement-prep packs — booked online via Razorpay.

## What it does

- Sells five tiers of paid coaching (₹89 → ₹1,499) with Razorpay-hosted payment links
- Captures user details and session bookings into a lightweight SQLite store
- Exposes an admin dashboard at `/admin` for viewing users, payments, and event analytics
- Tracks page-views, payment completions, and bookings via custom events (Google Analytics / Facebook Pixel ready)

## Quick start

```bash
npm install
npm start
```

Then open http://localhost:3000.

## Tech

- **Frontend:** Static HTML + CSS + vanilla JS (no framework)
- **Backend:** Express (Node 14+), SQLite via `sqlite3`
- **Payments:** Razorpay payment-button links (no SDK integration yet — the buttons go straight to hosted checkout)
- **Hosting:** Firebase Hosting (config in `firebase.json` / `.firebaserc`)

## Project layout

```
.
├── index.html                  # Main landing page
├── styles.css                  # All styles (source; pages load styles.min.css)
├── theme.css                   # Shared homepage and blog theme (loaded after styles.css)
├── motion.js                   # Homepage hero mosaic, problem chips, stacking process cards (skipped for reduced motion)
├── script.js                   # Mobile menu, FAQ toggle, Razorpay fallback
├── server.js                   # Express + SQLite API
├── admin.html                  # Admin dashboard
├── tools/                      # Free tools hub and tool pages (tools.js logic + UI, tools.css; resume-builder.js/.css for the resume builder)
├── downloads/                  # Downloadable DOCX resume template and CSV tracker template
├── view_db.py                  # CLI utility to inspect the SQLite DB
├── personality_sessions.db     # Local SQLite database (auto-created)
├── package.json
├── firebase.json / .firebaserc # Firebase Hosting config
└── assets/                     # Images + favicon
```

## Configuration

### Razorpay
The Razorpay payment-button URLs are hardcoded in `index.html` (search for `razorpay.com/payment-button`). To use your own, replace the `pl_…` IDs with your payment-link IDs from the Razorpay dashboard.

If you switch to the Razorpay JS SDK later, add your `key_id` in `script.js` and put `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` in a `.env` file (read on the server side).

**Important:** In the Razorpay dashboard, set each payment button's success redirect URL to `https://<your-domain>/?payment=success` so the booking flow below triggers when the user returns.

### Calendly
After a successful payment, `script.js` detects the `?payment=success` redirect, reveals the **Book your slot** section, and embeds the Calendly scheduler inline. Set your event URL in `script.js` under `BOOKING_CONFIG.url` (currently `https://calendly.com/jaikumar1240/debugyourcareer`).

### Analytics
Paste your GA4 / Facebook Pixel snippets into the `<head>` of `index.html`. Custom events fired by `script.js`:
- `page_view` — page visits
- `payment_completed` — successful payments
- `details_submitted` — form submission
- `session_booked` — booking confirmed

## API endpoints

| Method | Path                              | Purpose                       |
|--------|-----------------------------------|-------------------------------|
| GET    | `/`                               | Serve the landing page        |
| POST   | `/api/users`                      | Create or update a user       |
| GET    | `/api/users/:email`               | Fetch user by email           |
| GET    | `/api/users`                      | List all users (admin)        |
| POST   | `/api/events`                     | Track an analytics event      |
| GET    | `/api/analytics`                  | Aggregate analytics data      |
| POST   | `/api/sessions`                   | Create a session              |
| GET    | `/api/users/:userId/sessions`     | List a user's sessions        |
| PUT    | `/api/sessions/:sessionId`        | Update session status         |

## Database

SQLite, stored at `personality_sessions.db` (legacy filename — kept to avoid breaking the existing schema). Three tables:

- **users** — id, email, name, phone, age, profession, goals, experience, payment_method, payment_amount, payment_status, session_booked, session_id, created_at, updated_at
- **events** — id, user_id, event_name, event_data, timestamp
- **sessions** — id, user_id, session_date, session_type, status, notes, created_at

For production, swap to PostgreSQL or MySQL.

## Search discovery and public analytics

Public pages load `/analytics.js?v=1` once to initialise GA4. Only exact canonical/legacy hosting
domains and the Firebase console are ignored as referral sources; external search, social referrals
and campaign URLs remain intact. This corrects future attribution, not historical reports or internal
visit counts. For campaign links use `utm_source=linkedin`, `utm_medium=social` and a descriptive
`utm_campaign`; never use campaign tags on internal site links.

When publishing a blog article, add its canonical URL to `sitemap.xml`, the blog index and the homepage.
Keep Article structured data consistent with the visible heading and publication date, cite factual
sources, and label AI-assisted content. Bump stylesheet/script query versions when changing cached assets.
The submitted Search Console sitemap is `https://debugyourcareer.in/sitemap.xml`; submission is not
a guarantee that Google will index or rank a page.

Validate public content with Node 22:

```bash
node --test functions/test/seo-content.test.js functions/test/frontend.test.js
FIREBASE_HOSTING_TEST_URL=http://127.0.0.1:5002 node --test functions/test/seo-hosting.test.js
```

Use the actual port printed by the Hosting emulator for the second command.

## Managing plans and storefront settings

The production site uses the Firebase Functions API and Firestore, not the legacy SQLite server described above.
Every plan's **Book now** button opens the booking form, whose **Continue** button creates a Razorpay order
at the plan's current admin price and opens Razorpay Standard Checkout. Both button texts can be changed under
**Plans → Your website → Button text** (up to 40 characters each); every change is recorded in the version history. New plans need no separate Razorpay Dashboard
"Payment Button" ID; such embedded buttons would bypass the CRM, price snapshot and booking verification flow.
Do not edit HTML or Razorpay payment links to change production prices.

1. Open `/admin` on Firebase Hosting and sign in with the configured, verified admin Google account.
2. Open **Plans**. (**Leads** is the CRM; **Reports** shows results by source. Use Left/Right Arrow, Home or End to move between them by keyboard.)
3. Press **Edit** on a plan to change its name, INR price (up to two decimal places), description, what's included,
   text after the price and card label. Use the arrows to set the public display order.
4. Use **Add a plan** for a new offering. New plans start hidden: fill in their details and tick **Show on website**.
   IDs must be unique lowercase letters/numbers/hyphens and cannot change once published.
5. Untick **Show on website** to archive an offering; tick it again to restore it. Existing IDs cannot be removed,
   so historic orders and reminder links keep their identity. Up to 20 plans, including archived plans, are supported.
6. Optionally set a plain-text announcement (300 characters maximum) or untick **Take new bookings** to pause sales.
7. Click **Publish**. Edits are drafts until published and stay intact when switching sections;
   **Undo changes** loads the last saved version.
   The last 20 saves record who changed what and when. If another admin/tab saved first, your save is rejected;
   preserve your edits, reload the latest version, then reapply them.
   The editor is locked while loading or publishing so a completed request cannot overwrite edits made during the save.

The server stores the catalog in `site/catalog`. Without that document, the original six plans remain the defaults.
The public page fetches `/api/catalog` with caching disabled, renders active plans, and prevents checkout if pricing cannot
be loaded. Visitors already on the page must reload to see published changes. If a price changes after a form opens,
the server rejects its stale price and asks the customer to reload rather than silently charging a different amount.

Orders and payments retain their original name and amount. Pausing sales or archiving a plan does not cancel
existing Razorpay orders or block payment verification and paid booking access. All plans currently share the existing
Calendly flow; pack fulfilment and additional sessions are arranged manually. This does not add subscriptions or per-plan calendars.

`GET /api/admin/catalog` and `POST /api/admin/catalog` require a Firebase ID token for the verified `ADMIN_EMAIL` account.
Browser Firestore access to the catalog remains denied; only the authenticated server API may modify it.
Do not place API keys, personal information or private notes in descriptions, features, badges or announcements.

Deploy the API first and verify the catalog endpoint **before** deploying Hosting:

```bash
firebase deploy --only functions:api --project elevate-personality
curl --fail-with-body "https://debugyourcareer.in/api/catalog?release=$(date +%s)"
# Continue only after the response contains the expected catalog JSON.
firebase deploy --only hosting --project elevate-personality
```

The unauthenticated catalog request must return HTTP 200 with `plans`, `revision`, `checkoutEnabled` and `announcement`.
The query parameter avoids reusing a previously cached 404. `/api/health` alone is not a readiness check:
older API deployments also return `{"ok":true}` but have no catalog routes.
Without a token, `/api/admin/catalog` must return JSON HTTP 401, not an HTML 404.
Then verify real admin sign-in and that loading the public page displays the current plans.

If the frontend is deployed without the matching API, both catalog routes return `Cannot GET ...` (404), the admin
editor cannot load and public checkout is intentionally blocked rather than offering unverified prices.
Deploy the matching API; changing DNS, weakening authorization or putting a bearer token in source code will not fix this.
HTML service errors now show a readable message and HTTP status while retaining the current draft.
After a failed publish, preserve that draft and inspect the latest saved version before retrying:
an interrupted response does not prove that the server failed to save.

The admin account must match `ADMIN_EMAIL` in Functions and `ADMIN_EMAIL` in `admin.html`; existing CRM Firestore
rules have the same allowlisted email. Changing admin identity requires updating all three.
For local development use the Firebase Hosting, Functions and Firestore emulators with Node.js 22.
`npm start` runs the legacy SQLite app and does not provide the managed catalog API.

## Deployment

The repo is configured for **Firebase Hosting** (`firebase.json`). To deploy:

```bash
firebase deploy
```

Pages load the minified `styles.min.css`, `theme.min.css`, `script.min.js`, `motion.min.js`, `blog/blog.min.css`, `tools/tools.min.css` and `tools/tools.min.js`; the tool pages also load `tools/lead.min.js`, and the resume builder page also loads `tools/resume-builder.min.css` and `tools/resume-builder.min.js`. After editing `styles.css`, `theme.css`, `script.js`, `motion.js`, `blog/blog.css`, `tools/tools.css`, `tools/tools.js`, `tools/lead.js`, `tools/resume-builder.css` or `tools/resume-builder.js`, run `npm run build` to regenerate them and bump the `?v=` number in the HTML that loads them before you deploy.

## Blog, tool and service page design

`blog/blog.css` styles every page except the homepage; `tools/tools.css` adds the tool parts. `motion.js` runs on all of them.

- Each page has a `<header class="page-head">` (`.page-hero` on the two hubs) with a handwritten `.page-note`, the `<h1>` and an empty `.page-art` that `motion.js` fills with shapes (`data-cols`, `data-rows` and an optional `data-seed`). The text goes in `<div class="article-card">`.
- Add `data-guide` to a blog article's `.article-card` to get the reading progress bar and the "On this page" list.
- Hub cards need a `.card-icon` whose icon exists in `icons.css` (a test checks this).
- Only content below the first screen is hidden before its scroll animation. Keep animations inside `@media (prefers-reduced-motion: no-preference)`; `functions/test/content-design.test.js` checks this.

## Free tools (`/tools/`)

`/tools/` is a hub for free, client-side tools that earn search traffic and lead students to the paid services: a **resume builder** (`/tools/resume-builder`), a resume checker (`/tools/resume-checklist`, reads PDF or Word files in the browser), "Tell me about yourself" builder, placement planner, interview rejection quiz, LinkedIn headline generator, job application tracker, a printable interview workbook and a DOCX resume template. The templates live in `downloads/`.

- The logic (scoring, planning, CSV handling) is plain functions in `tools/tools.js` and is unit-tested in `functions/test/tools.test.js`; the same file wires up the pages.
- The resume builder lives in its own files, `tools/resume-builder.js` and `tools/resume-builder.css`, so other tool pages do not load them. Resume data is cleaned in `buildResumeModel`, which feeds the on-screen preview, the print/PDF output, the plain-text copy and a hand-written DOCX export (a store-only ZIP, no libraries). Tests are in `functions/test/resume-builder.test.js`.
- To add a resume template: add a row to `TEMPLATE_DEFS` in `tools/resume-builder.js` (`[id, name, blurb, bestFor, columns, colour, order, side]`; use `columns` 1 unless it truly needs two) and a `.rb-t-<id>` block in `tools/resume-builder.css`; a test fails if a template has no CSS. Keep the print rules (`@page` A4, `.no-print`) intact.
- What a student types stays in the browser unless they choose to share it (see "Free-tool leads" below). The tool scripts render text with `textContent` only and have no network calls (a test enforces both); the only network call is the consented submit in `tools/lead.js`. The tracker stores its list in the browser's `localStorage`, and the resume builder saves a draft there under `dyc-resume-builder-v1` (on by default; a checkbox turns it off and deletes it, and "Clear all my data" wipes the form and the draft).
- GA4 events (no typed text): `tool_result` (first successful use on a page), `tool_copy`, `tool_download`, `tool_cta_click`, `tool_lead_submit` (a student chose to share their details; carries only `tool_name`). Each carries `tool_name` (the page). Mark `tool_lead_submit`, `tool_cta_click` and `tool_result` as key events in GA4 to see which tools lead to contacts and bookings. The resume builder also sends the chosen `template` and, for downloads, `file_name` (`resume.pdf` or `resume.docx`), never any resume content.
- The site stylesheet styles bare `section`, `h1` and `h2` tags. The resume paper and the builder panes reset those in `tools/resume-builder.css`; keep the reset if you restructure the markup (a test checks it).
- Each new tool needs a page in `tools/`, a card on `tools/index.html`, an entry in `sitemap.xml` and `llms.txt`, and links from the homepage and at least one related guide (tests check all of these).
- Keep prices out of tool pages. They link to `/#plans`, so the admin catalog stays the single source of truth.

### Free-tool leads (opt-in CRM capture)

After a tool produces a result, `tools/lead.js` shows an optional card: name, mobile, email and a "Send my details" button, with one line under it saying what pressing it agrees to and a link to `/privacy`. Nothing is sent until the student presses the button. Keep that line: the tool pages promise that typing stays in the browser, and India's DPDP Act 2023 needs free, specific, informed, unconditional and affirmative consent, which the business must be able to prove.

- **Flow:** each tool announces its output with a `dyc:tool-output` event (`{ data }`, already minimised: the tracker sends only status counts, the workbook and template send only that they were used). `lead.js` keeps it in memory, and on submit POSTs `/api/tool-lead` (`functions/lib/app.js`, rate-limited 5 a minute, honeypot field `website`).
- **Storage:** the student becomes (or updates) a CRM lead with id `91<phone>`, status `tool_lead`, and `toolLead { tools[], lastTool, count }`. An existing buyer's status, plan, payments and notes are never changed. The full submission (what they entered, the consent wording and version, IP and browser, attribution) goes to the `toolSubmissions` collection, which only the admin can read (`firestore.rules`). It is shown on demand in the lead's details ("Show what they entered"), so the live leads query stays small.
- **Never:** no checkout, no Razorpay order, no payment reminder, and nothing goes to Meta or Google Ads.
- **Consent version:** `CONSENT_VERSION` in `tools/lead.js` must equal `TOOL_CONSENT_VERSION` in `functions/lib/validate.js` (a test enforces it). Change both, bump the date on `/privacy`, and rebuild whenever the consent wording or what a tool shares changes. The server stores the exact wording the student saw.
- **Erasure:** the lead's details have "Erase tool data" (`POST /api/admin/leads/:id/erase-tool-data`, admin ID token). It deletes that lead's submissions, removes the lead if it exists only because of a free tool, and otherwise keeps payment and booking records.
- **Adding a tool:** add its slug to `TOOL_SLUGS` in `functions/lib/validate.js` and `TOOL_NAMES` in `admin.html`, call `share(...)` with minimal data, load `lead.min.js` on the page and describe what it shares on `privacy.html`. Tests fail if these drift apart.
- **Limits:** the mobile number and email are not verified (no OTP), and the age check is a self-declaration. The consent wording and `/privacy` are a draft; have a lawyer review them. The retention period is a business decision (the notice currently says "until you ask us to delete them").
- Deploying this needs functions, hosting **and** `firestore:rules`.

Alternative targets — Vercel, Heroku, or any static-friendly host — work too. Only `server.js` requires Node; the rest is static.

## Search visibility

The site publishes `/robots.txt`, `/sitemap.xml`, and the articles under `/blog/`. After deploying Hosting changes:

1. Verify the `https://debugyourcareer.in/` URL-prefix property in [Google Search Console](https://search.google.com/search-console).
2. Open **Sitemaps**, submit `sitemap.xml`, and check for processing errors.
3. Use **URL Inspection** on the homepage and individual articles. Test the live URL and request indexing for important pages.
4. Do not create a Google Business Profile unless you have a physical location where you meet customers, or you visit them in person. Google's [guidelines](https://support.google.com/business/answer/3038177) exclude online-only businesses.

`www.debugyourcareer.in` is a Firebase Hosting custom domain that permanently redirects to the apex domain, preserving the path and query string. Its GoDaddy DNS record is a `www` CNAME pointing to the site's default Firebase Hosting hostname.

The previous Firebase Hosting hostname still serves the same site, so canonical tags alone do not redirect its visitors. Before completing the migration, configure a host-level permanent redirect from each old URL to its matching `https://debugyourcareer.in` URL; a path-only redirect in `firebase.json` would also affect the new domain. Verify both properties in Search Console and use its Change of Address tool if available.

Google says [crawling can take days to weeks](https://developers.google.com/search/docs/crawling-indexing/ask-google-to-recrawl), and neither sitemap submission nor an indexing request guarantees search placement. For future domain changes, update the canonical URLs, sitemap, and `robots.txt` together.

To check Hosting's sitemap and 404 behavior locally with Node.js 22 and the Firebase CLI:

```bash
firebase emulators:exec --project demo-elevate-seo --only hosting \
  'FIREBASE_HOSTING_TEST_URL=http://127.0.0.1:5000 node --test functions/test/seo-hosting.test.js'
```

Replace port `5000` with the Hosting emulator port if configured differently.

### Social preview cards

Every indexable page declares a 1200×630 JPEG card (`og:image` plus width, height and alt), because WhatsApp,
LinkedIn and X crop a square image. `assets/og-tools.jpg` is used on `/tools/` and each tool; `assets/og-default.jpg`
is used everywhere else. A test checks that each page's card exists, is 1.91:1 and stays under 300 KB (WhatsApp
may skip larger images). To change the wording, edit `design/og-card.html` (excluded from Hosting), serve the repo
root locally, open `/design/og-card.html?tools` or `?default` at a 1200×630 viewport with a device scale factor of 1,
and save a JPEG screenshot (quality 90) over the matching file in `assets/`. Social platforms cache previews, so use
LinkedIn's Post Inspector or Facebook's Sharing Debugger to refresh them.

### After a deploy: tell search engines

Search Console's sitemap and URL Inspection are the authoritative route for Google. For Bing, Yandex and other
IndexNow participants, the key file at the site root is `ce92cad1a05938978650131d22f6fa34.txt`:

```bash
curl -s -o /dev/null -w "%{http_code}\n" "https://api.indexnow.org/indexnow?url=https://debugyourcareer.in/tools/resume-builder&key=ce92cad1a05938978650131d22f6fa34"
```

Run it only after the page is live, once per changed URL. A `200` or `202` means the ping was accepted, not that the page is indexed.

## License

MIT

## Lead-first booking funnel (Firebase)

**Flow:** Book button → lead form (name, WhatsApp, email, status) → lead saved in Firestore → prefilled Razorpay popup → server verifies the payment → compact paid confirmation → prefilled Calendly page in the **same tab**.
Leads who don't pay stay in `/admin` with their stage (form filled / checkout closed / payment failed), so you can call them.

After payment, the same browser retains a "Continue booking" link without charging again. Refresh/Back never automatically redirects. Returning customers with a pending payment see a paid confirmation with automatic status checks every 30 seconds while the page is visible; checks pause when leaving or hiding the page and resume on return. Customers who already booked are told not to book or pay again while synchronization catches up. A review already shown is dismissed on a later refresh or visit as described below. An API-confirmed receipt is retained across refreshes without storing contact prefill or a scheduling URL; if saving it fails, the existing paid recovery state is kept. If local storage is unavailable, the immediate link and redirect still work; WhatsApp support can recover the paid booking. There is no dependency on Calendly's embed JavaScript or browser popup permissions.

**Payment reminder:** about 30 minutes after an unpaid form submission, the `paymentReminders` function (runs every 10 min) emails the lead once from your Gmail. The email has a one-click link (`/?resume=<token>`) that reopens the form already filled in, plus a WhatsApp help link. Leads older than 24h are skipped. Clicks show up in the lead's timeline in `/admin` and as the GA4 event `reminder_click`.

### One-time setup
1. In the Firebase console (project `elevate-personality`):
   - Enable **Firestore** (region asia-south1).
   - Turn on **Authentication → Google** sign-in.
2. Set the secrets. Enter `none` to switch an integration off.
   ```bash
   firebase functions:secrets:set RAZORPAY_KEY_ID
   firebase functions:secrets:set RAZORPAY_KEY_SECRET
   firebase functions:secrets:set RAZORPAY_WEBHOOK_SECRET
   firebase functions:secrets:set META_CAPI_TOKEN      # Events Manager → Pixel → Settings → Conversions API
   firebase functions:secrets:set GMAIL_APP_PASSWORD   # Google account → App passwords (for lead/payment alerts)
   firebase functions:secrets:set CALENDLY_TOKEN       # keep "none"; optional single-use links are separate from sync
   firebase functions:secrets:set CALENDLY_SYNC_TOKEN --project elevate-personality
   firebase functions:secrets:set GA4_API_SECRET --project elevate-personality
   ```
   Enter secrets only at the CLI's private prompt, never in chat, frontend code, or Git:
   - **Calendly Free:** Profile menu → Developer → Personal access tokens (or Integrations if Developer is unavailable). Create a token with `users:read`, `event_types:read`, and `scheduled_events:read`; the last scope includes invitee reads. This is `CALENDLY_SYNC_TOKEN`, not the optional single-use-link token.
   - **GA4:** Admin → Data streams → the web stream `G-TQDPKWBBW0` → Measurement Protocol API secrets → Create. Store the secret value as `GA4_API_SECRET`.
   - Both new secrets are bound only to `bookingSync`; they are not added to the public `api` function. Missing secret versions must be configured before deployment.
   Set these non-secret values in `functions/.env.elevate-personality` before a non-interactive deployment:
   ```dotenv
   GA4_MEASUREMENT_ID=G-TQDPKWBBW0
   GA4_BOOKING_DEBUG=false
   ```
3. Deploy the backend first, then the site:
   ```bash
   cd functions && npm ci && npm test && cd ..
   firebase deploy --only functions,firestore
   firebase deploy --only hosting
   ```
   Firebase Hosting deploys exclude hidden directories and logs. The Hosting emulator serves from the repository root and does not apply those exclusions; keep it bound to localhost.
   Automatic cleanup of old function images is disabled in `elevate-personality`; monitor Artifact Registry storage and configure retention when appropriate.
4. **Razorpay webhook** (Dashboard → Webhooks):
   - URL: `https://debugyourcareer.in/api/razorpay-webhook`
   - Events: `payment.captured`, `order.paid`
   - Secret: same value as `RAZORPAY_WEBHOOK_SECRET`
5. **Calendly:** make the event's first custom question "WhatsApp number". It is prefilled as `a1`.

### Initial booking synchronization

`bookingSync` runs every five minutes. Each invocation examines at most 20 due payments and makes at most 50 Calendly requests, preserving pagination progress and backing off on errors/rate limits. Fair due-time ordering avoids repeatedly favoring new payments. A full unmatched scan waits ten minutes before checking again; no expiry is imposed on paid booking entitlement. Polling incurs Firebase reads/execution costs.

Each payment has an opaque reference passed in Calendly's `utm_term`. Original ad UTMs, including the original keyword, remain unchanged in Firestore. Confirmation requires that reference, the configured event type, the snapshotted email, active event/invitee status, and a creation timestamp after payment. Browser `/api/booked` assertions cannot mark a booking confirmed. Transactions/leases prevent duplicate history entries, and older payments cannot overwrite a newer payment's lead status.

This records **initial booking only**, not live appointment status. Use Calendly for cancellations/rescheduling. Old paid-but-unbooked records gain a reference when a fresh link is issued; uncorrelated historical bookings need manual review. Legacy browser-confirmed bookings are labeled separately in the CRM and are not automatically backfilled as API-confirmed conversions. Returning customers with such records are asked to check their confirmation email or contact support instead of being prompted to book again.

Multiple valid matches produce `ambiguous_match` review instead of choosing a meeting. The return screen hides the scheduling action, explains the review, and continues checking for confirmation while that page stays open. After the customer has seen a review, a later refresh or visit clears it from the browser instead of showing it again; the payment's review state remains on the server and in `/admin`. Opening any plan hides the earlier booking panel, cancels its polling and redirect, and ignores outstanding checks; checks for a newly verified payment still run. A subsequent due worker retry starts a fresh scan so a stale or cancelled duplicate cannot permanently poison matching; paginated retries resume from their saved progress. The server retains the review state if a later scan finds no match or encounters an error, and clears it only after a unique booking is verified. The CRM displays any retry error separately from the review reason. Errors back off for at least 30 minutes; browser checks read the stored state and do not force an immediate Calendly scan. If multiple active matches remain, review the Calendly confirmations and retain the intended appointment before retrying; the worker never cancels or chooses one automatically.

The worker uses single-field `bookingSyncAt` and `conversionAt` due-time queries; Firestore's default single-field indexes suffice. No new composite index is required.

### Analytics (event dictionary)
| Step | Meta | GA4 |
|---|---|---|
| Book button clicked | — (not a conversion) | `select_item`, `lead_form_open` |
| New lead submitted | `Lead` (`lead_<phone>`) | `generate_lead` |
| Razorpay popup opened | `InitiateCheckout` (`checkout_<orderId>`) | `begin_checkout` |
| Payment verified | `Purchase` (`purchase_<paymentId>`) | `purchase` (transaction_id = paymentId) |
| API-confirmed initial booking | Server-only `Schedule` (`schedule_<paymentId>`) | Server-only `schedule` |

- Lead and Purchase retain their existing browser/server behavior. Schedule is produced only after API confirmation, never on a redirect, calendar open, or browser message.
- **Meta:** test with `META_TEST_EVENT_CODE` in Events Manager → Test events. Retries reuse `schedule_<paymentId>`. Bookings outside the seven-day send window are visibly skipped rather than restamped.
- **ChatGPT Ads:** the OpenAI Measurement Pixel is initialized in `index.html` with debug logging enabled. Initialization alone does not send page-view or conversion events; those require explicit `oaiq("measure", ...)` calls and any applicable measurement consent.
- **GA4 / Google Ads:**
  - Real `client_id` and available `session_id` are read through `gtag('get', ...)`, without waiting for analytics during submission/navigation. Missing IDs remain missing; phone-derived lead IDs are never used as Google user IDs.
  - The payload contains no name, email, phone, or prefilled booking URL. Explicit `ga-disable-G-TQDPKWBBW0`, Do Not Track, Global Privacy Control, and `window.dycAnalyticsConsent` are honored at capture/submission. An existing consent manager can set `analyticsStorage`, `adUserData`, and `adPersonalization` to `GRANTED`/`DENIED` on that object. Contact-form consent does not grant analytics consent.
  - Bookings older than 72 hours are skipped; session association is included only within the session's 24-hour window. Platform attribution/processing and browser blocking still apply.
  - `accepted` means HTTP acceptance, **not verified reporting**. Ambiguous network sends and interrupted GA4 sends are flagged for review and are not automatically resent. Custom events do not have a general exactly-once delivery guarantee.
  - Verify payloads first with `sendGa4Booking({ ..., validateOnly: true })`, which uses `/debug/mp/collect` and does not ingest events or validate the API secret. For a designated test booking, set `GA4_BOOKING_DEBUG=true` in `functions/.env`, deploy the function, and confirm `schedule` in DebugView. Remove the debug setting after verification.
  - After confirming reporting, mark `schedule` as a GA4 key event. If importing to Google Ads (Goals → Conversions → Import → GA4), first check for an existing booking conversion to avoid duplicate actions. Campaign goals/bidding are not changed by this code.
- **UTMs:** tag every ad with `utm_source`, `utm_medium`, `utm_campaign` and `utm_content`. They are stored first-touch on each lead and shown in `/admin`.

### Rollout and recovery

Run the Node.js 22 backend tests, configure both private secrets, then deploy Functions/Firestore before Hosting. Verify an agreed test-mode payment/booking and its Meta Test Events/GA4 reporting before treating the integration as live. Do not create real charges or appointments as an automated check.

For real transaction-concurrency coverage, use Java 21+ and the local Firestore emulator (the test hardcodes an isolated demo project and never calls Calendly/analytics):
```bash
firebase emulators:exec --project demo-dyc-booking --only firestore \
  'cd functions && node --test test/booking-emulator.test.js'
```
The ordinary `cd functions && npm test` run skips this one emulator-only test when no emulator is configured.

`/admin` shows each recent payment's pending/error/review/confirmed sync state and independent Meta/GA4 delivery states. `ambiguous_match`, `missing_booking_identity`, or `legacy_booking_unverified` needs review rather than guessed association; `unconfirmed_booking` means conversions were held because no API confirmation exists. Stale booked records are removed from the polling queue so they cannot block other payments. Authentication failures and rate limits retain the paid state and apply shared backoff. Conversion failures cannot undo a booking or send the customer back to payment. The initial-booking KPI is a historical milestone, not an appointment-status guarantee.

For missing credentials, configure the secret and redeploy `bookingSync`; retryable delivery states are revisited automatically. Do not blindly reset a GA4 `ambiguous`/`rejected` state: check reporting and request history first. The admin displays up to the latest 2,000 leads/payments; use Firestore for older records.

### Admin CRM
`https://debugyourcareer.in/admin` has:
- Google sign-in, limited to jaikumar1240@gmail.com.
- **Leads**: a list on the left and one person on the right (one at a time on a phone). Every lead is in exactly one list, decided by `groupOf` in `admin.html`:
  - **To do**: came in within 24 hours and not contacted; paid but no slot; follow-up due today or earlier; not contacted yet.
  - **In progress**: follow-up planned, or contacted with no follow-up date.
  - **Finished**: booked, converted, not interested or wrong number.
- "What to do next" explains each lead in one sentence (`nextStep`). Search looks through every list; the other filters and the CSV download are under **Filters**.
- **Reports** has its own date and plan filters, separate from Leads.
- An activity timeline showing the newest 12 events first, with local timestamps, payment amounts, and API-verified versus unverified booking labels. The count indicates when older events are hidden.
- Call, WhatsApp and Email buttons, and one-press logging of what happened.
- Your status, follow-up date and notes, saved automatically.
- CSV download of the list on screen.

**Email alerts:** every form sends an email to `ADMIN_EMAIL` from that Gmail account using `GMAIL_APP_PASSWORD`. That covers the contact form, a free-tool "Send my details", the booking form (new and returning people) and a payment. Each email has the person's name in the subject, one sentence about what they did, their details, Call and WhatsApp links, and an **Open in admin** button. The button links to `/admin?lead=91<phone>`, which opens that person in the list they belong to after sign-in, then removes the number from the address bar. Every accepted submission is emailed, including repeats by the same person; retrying a payment reuses the same order, so it is not a new submission. These emails share Gmail's limit of 500 sent emails a day with the payment reminders.

The homepage contact form submits to `POST /api/contact`. It saves the latest inquiry on the CRM lead matched by Indian mobile number and emails the submitted details to `ADMIN_EMAIL` (see Email alerts above). It does not create an order or schedule a payment reminder. If the mailer reports a delivery failure, the lead stays saved and the CRM timeline flags that the alert was not sent.

`server.js` (Express/SQLite) is legacy and is not deployed.
