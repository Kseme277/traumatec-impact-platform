# User guide — Processing Support Platform

This guide is generated from the application's **Documentation** page (Documentation menu), which also offers interactive guided tours. Do not edit it by hand: edit `frontend/src/config/docsContent.ts` then run `node scripts/export-docs.mjs` again.

## Contents

- [Getting started](#getting-started) — What the platform is for, how to sign in and find your way.
- [Dashboard](#dashboard) — An overview adapted to your role.
- [Events](#events) — Create, prepare and follow an event; its page gathers everything.
- [Participants](#participants) — List, import, adding and statistics for all people.
- [Badges and attendance](#badges-and-attendance) — Badges with QR code, check-in at the desk, live follow-up.
- [Certificates](#certificates) — Generate certificates and allow public verification.
- [Documents and packages](#documents-and-packages) — Generating an event's document package, templates.
- [Review and validation](#review-and-validation) — A package's approval flow, up to delivery.
- [Notifications and audit](#notifications-and-audit) — Get alerted, and find who did what.
- [Predictions](#predictions) — Budget risk and attendance estimated by machine learning.
- [Administration](#administration) — Users and roles, package types, audit.
- [Integrations](#integrations) — Link a Moodle course or SurveyMonkey survey to an event and follow participation.
- [Security](#security) — How your data and access are protected.
- [Troubleshooting](#troubleshooting) — Common problems and their fix.

## Getting started

*For : all roles*

What the platform is for, how to sign in and find your way.

### What the platform is for

Processing Support Platform (TIP) supports AO Alliance training events (seminars, courses) end to end: preparation, participant registration, badges, attendance, document package (programme, budget, agreements, lists…), review and validation flow, delivery to the national contact, certificates.

Each person only sees the modules for their role.

### Signing in

1. Open the sign-in page and enter your identifier (e-mail or username) and password, or use the Google button.
2. Tick “Stay signed in” for a longer session (30 days).
3. First sign-in: follow the invitation link you received by e-mail to choose a password.

> ℹ️ After 5 failed sign-ins the account is locked for a few minutes and administrators are alerted.

### Roles

| Role | What it does |
| --- | --- |
| Administrator | Full access: events, users, package catalogue, audit. |
| Administrative support | Prepares events, manages participants, badges, attendance and certificates, generates packages and submits them for review. |
| Procedure review | Checks each file of a package and approves or rejects. |
| Validator | Final validation of the package and delivery to the national contact. |

### Finding your way around

- Left menu: the modules for your role. The ☰ button collapses it (it expands on hover).
- Search bar: pages, events, users, audit log. Shortcut Ctrl+K.
- Moon / sun: dark or light theme. Flag: language (French / English).
- Envelope: notifications. A blinking red badge shows unread ones.
- Round button bottom right: the natural-language assistant (“show me the events in Ghana”).

> 💡 Each module has an interactive guided tour: “Guided tour” button at the top of its documentation page.


## Dashboard

*For : all roles*

An overview adapted to your role.

### What you see

The dashboard depends on the role: administrators and support see events, preparation progress and participation indicators; reviewers and validators see their package queues with deadlines and recent history.

- Tiles: key numbers (events, participants, packages in progress…).
- Charts: event types, package statuses, participation.
- Calendar: upcoming events.


## Events

*For : Administrator, Administrative support*

Create, prepare and follow an event; its page gathers everything.

### The events list

Search by project, city or country, filter by country, activity and status, sort by start date. Two views: table and calendar. Each row shows the progress of preparation tasks.

> 💡 “Import Projects.xlsx” loads the yearly event plan in one go.

### Creating an event

> ℹ️ Only administrators create events. Administrative support works on the events they are responsible for.

1. Events menu → Create an event.
2. Enter the project number, title, dates, city, country and manager.
3. Choose the preparation theme (PBO, Operatory or IEC): it determines the document package.

> ⚠️ Package generation requires an upcoming event with its dates and theme.

### The event page

The page is organised in tabs:

| Tab | Content |
| --- | --- |
| Information | Event data, online registration (public link, QR code, poster). |
| Participants | List with badge, attendance, payment, certificate; search and role filter. |
| Tasks | Preparation Kanban; feeds the progress bar. |
| Programme | Sessions per day (time, title, speaker, room); they fill the package programme. |
| Statistics | Attendance charts, arrivals per hour, who checked in. |
| Badges | Codes, e-mail sending, printing. |
| Documents | Generated packages and downloads. |
| Certificates | Issued certificates, status, generation. |

### Online registration

1. In Information, switch on “Open registrations”.
2. Share the public link or QR code (you can download the poster).
3. Each registrant receives their badge by e-mail; you are notified of new registrations (grouped).

> ℹ️ Paid registration marks registrants as “payment pending” until you set them to “paid”.

### Tasks and programme

Tasks move from column to column; the page progress bar reflects completed tasks. The programme is built session by session, with drag to reorder. Every programme change is traced in the audit log.


## Participants

*For : Administrator, Administrative support*

List, import, adding and statistics for all people.

### The list

Filter by event (searchable list), role, country, year and payment, or search a name, e-mail, phone or institution. Click a name to open their page (history, attendance per event).

### Adding and importing

1. Manual add: Participants → Add a participant.
2. Import: Actions button → import; choose the event then a CSV or Excel file.

> ⚠️ Duplicate e-mails or phones within an event are refused.

### Statistics

Participants by year, country, gender and institution, with the city map. Multiple filters.

### Exports

> ⚠️ Exporting a list (CSV or Excel) handles personal data: it is always recorded in the audit log.


## Badges and attendance

*For : Administrator, Administrative support*

Badges with QR code, check-in at the desk, live follow-up.

### Badges

Each participant has a unique badge code (10 characters, not guessable). The Word badge contains a QR code that only encodes that code.

- Print: event Badges tab → badges page (cards or sheet).
- Send: by e-mail, as PDF, to one person or everyone.
- Public “My badge” page: reachable with the code, no account.

### Checking people in

1. Open the event's Attendance page (Participants tab → “Attendance” button).
2. Choose the day (today by default).
3. Scan the badge QR code, or type the number, or find the name in the list.

Results: green card “Present”, orange border “Already checked in”, small red pop-up if the badge is unknown or the day is outside the period. A participant is counted once per day.

### Checking in with a phone

1. On the Attendance page, scan the “Check in with a phone” QR code (or open /presence/<id> on the phone).
2. Sign in with a support or administrator account: the camera opens by itself.

> ⚠️ A phone camera only works over HTTPS (except localhost). Check the address encoded under the QR code; it must be reachable from the phone.

### Without a camera

- “Scan from an image”: choose a photo or screenshot of the QR.
- Ctrl+V: paste a screenshot of the ticket straight onto the page.
- USB/Bluetooth “keyboard” reader: the number field stays active.
- Typing the badge number by hand.

### Following live

Each new check-in creates a (grouped) notification and an audit line with the agent, participant, day and method. The Statistics tab shows the arrivals curve and the “Who checked in” table.

> ℹ️ Attendance is recorded per day, not per workshop.


## Certificates

*For : Administrator, Administrative support*

Generate certificates and allow public verification.

### Generating

1. Certificates menu: choose the event (searchable list).
2. Check the participants and the proposed title.
3. Start generation: one Word file per role is produced and kept in the history.

### Verifying a certificate

Each certificate carries a 12-character code and a QR code. The public “Verify” page says whether the certificate is valid or revoked, for whom, and for which event. Searching by name only shows a masked code.


## Documents and packages

*For : Administrator, Administrative support*

Generating an event's document package, templates.

### Generating a package

1. Documents → Generation: choose the event.
2. Check the preparation theme, then start generation.
3. The package (ZIP) contains programme, budget, agreements, attendance lists, report, badges…, filled with the event data.

> 💡 The programme is filled from the event's Programme tab: prepare it before generating.

### Submitting for review

Choose a procedure reviewer in the searchable list and submit: the package enters the review flow (see the Review and validation module).

### Templates (administrator)

The Word, Excel and PowerPoint templates of each package type live in the catalogue. Seminar programmes are .docx: a .doc cannot have its text replaced without distorting the cover page.

> ⚠️ After changing a template, regenerate the package: already generated packages do not change.


## Review and validation

*For : Administrator, Procedure review, Validator*

A package's approval flow, up to delivery.

### The flow

| Step | Who | Deadline |
| --- | --- | --- |
| Package generated | Support | 7 days |
| Submitted | Support → reviewer | 3 days |
| Procedure review | Reviewer | 5 days |
| Final validation | Validator | 3 days |
| Delivery | Validator | 2 days |

> ℹ️ A rejected package goes back to support, with 5 days to fix it. Deadlines are set in workflow_deadlines.py.

### Procedure review

1. Procedure reviewer menu → To review.
2. Open a package; the document appears next to the decision panel.
3. Approve or reject each file (the remark is optional on approval, required on rejection).
4. When everything is handled, complete the review: the package goes to final validation.

> 💡 “Back” returns you to the list you came from (to review or history).

### Final validation and delivery

1. Final validation menu → Awaiting validation.
2. Approve or reject the whole package.
3. “Ready for delivery”: send the package to the national contact (e-mail with a download link).
4. “History”: approved or rejected packages.


## Notifications and audit

*For : all roles*

Get alerted, and find who did what.

### The bell

- A blinking red badge shows the number of unread notifications (“99+” beyond).
- Clicking a notification opens it and marks it read; it disappears from the bell.
- “Mark all read” empties the list. Opening or closing the bell marks nothing.
- The tab title shows “(3) …” while unread ones remain.

### System notifications

On the first click the browser asks permission to show system notifications. Accept: each news item (check-in, registration, package step, security alert) is shown even if the tab is in the background.

> ⚠️ These notifications only work while TIP is open in a tab, over HTTPS or on localhost.

### What is notified

| Event | Recipients |
| --- | --- |
| Participant checked in (grouped) | Administrators, manager, agent |
| New online registration (grouped) | Administrators, manager |
| Failed sign-ins on an account | Administrators |
| Package assigned, approved, rejected, to validate | The person concerned by the step |

### The audit log

Administration → Audit (administrator): who did what, when and on what, with search. Traced: sign-ins and failures, users and roles, events, participants (creation, import, payment, badge, export), check-ins, certificates, package generation, each flow step, programme, catalogue.


## Predictions

*For : Administrator*

Budget risk and attendance estimated by machine learning.

### What is predicted

The ML Predictions page estimates, for events, the risk of budget overrun and the expected attendance, from history. Gauges and tables let you compare events and sort by risk.


## Administration

*For : Administrator*

Users and roles, package types, audit.

### Users

1. Administration → Users → New.
2. Enter the identity and choose the role(s); an invitation is sent by e-mail (valid 7 days).
3. From the user page: change roles, enable / disable the account, resend the invitation.

### Package types

Define activity categories and package types (Op S, PBO S, IEC S, Op C, ORP C, NonOp C, FET), import a template ZIP, activate a version or delete it. Every operation is traced.


## Integrations

*For : Administrator, Administrative support*

Link a Moodle course or SurveyMonkey survey to an event and follow participation.

### Connecting a tool (administrator)

1. Administration → Integrations → the tool's “Details” → Configuration tab.
2. Enter the credentials (Moodle: address and token; SurveyMonkey: token) then “Save and test”.
3. The badge turns “Connected” if the test succeeds. Enable the integration with the switch.

> ℹ️ Entered credentials are encrypted (AES) before being stored and are never shown in full again (only the last 4 characters). Leave a field empty to keep it. If nothing is entered, the MOODLE_URL, MOODLE_TOKEN and SURVEYMONKEY_TOKEN variables of the .env file are used.

> ⚠️ Encryption depends on SESSION_JWT_SECRET (or INTEGRATIONS_ENCRYPTION_KEY). If that secret changes, stored credentials become unreadable: re-enter them.

### The catalogue and the details page

Administration → Integrations shows one card per tool (logo, description, status, enable switch). Logos are the brands' own (SVG files in frontend/public/images/integrations). Moodle and SurveyMonkey are operational; Google Meet, Zoom, Teams, Google Forms, WhatsApp, Slack and Google Calendar are marked “Soon”.

“Details” opens the tool's page with four tabs: Overview (what it enables, how to connect), Configuration (credentials entry, connection test, incoming API keys), Usage (linked events, invited, completion, average score) and Activity (action log).

### API keys

1. Administration → API keys → Add API key: give a name and choose the permissions.
2. Copy the displayed key: it will never be visible again (only its fingerprint is kept).
3. Configure the external tool to call POST /api/v1/integrations/inbound/participation with the X-API-Key header.

- Regenerate: the old key stops working immediately.
- Switch: disables a key without deleting it. Permanent deletion is possible.
- “Last used” column: spot unused keys to delete.

Why can't a key be copied later? As with GitHub or Stripe, the platform does not keep the key itself but only its fingerprint (SHA-256): even someone reading the database could not use it. The Copy button therefore works right after creation or regeneration (while you stay on the page); afterwards the key shows masked (tip_live_**********abcd). If you lost it, regenerate it.

> ⚠️ A key grants API access: do not share it or put it in public code.

### The event's “Online activities” tab

1. In the event page, open the Online activities tab.
2. For Moodle or SurveyMonkey: enter the ID, name and the link for participants, then save.
3. “Invite all participants” marks them as invited; then follow who started and completed.

Metrics (coverage, completion, average score) are computed from these statuses. Without an API connection you update each person's status by hand; with the connection, automatic sync can do it for you.


## Security

*For : all roles*

How your data and access are protected.

### Protections in place

- Role-based access: each module is only open to the relevant roles.
- Signed sessions (time-limited token); signing secret of at least 32 characters required.
- Rate limiting on sign-in attempts and public pages (badge, certificate verification, registration).
- Random, non-guessable badge and certificate codes; the QR holds no personal data.
- Audit log of sensitive actions, including personal data exports.

### Good practice

- Do not share your password; sign out of a shared computer.
- Give a named account to each agent who checks people in: traceability depends on it.
- Only export lists for a specific need.


## Troubleshooting

*For : all roles*

Common problems and their fix.

### The camera does not work

| Message | Cause and fix |
| --- | --- |
| No camera detected. | The computer has no webcam (or it dropped off the USB bus). Use “Scan from an image”, Ctrl+V, a USB reader, or a phone. |
| Camera not allowed. | Click the camera / lock icon in the address bar, allow, then retry. |
| Camera already in use. | Close the video call or the other tab using it. |
| Camera unavailable over HTTP. | Open TIP over HTTPS (public address or tunnel). |

### The QR code is not read

- Regenerate the badge: old badges held a “micro” format QR, unreadable.
- Keep the QR sharp, 15–30 cm away, no glare, screen at full brightness.
- As a last resort, type the badge number.

### I get no system notification

- Allow notifications when the browser asks (or via the bell button).
- Check the system “Do not disturb” mode is off.
- TIP must stay open in a tab.

### A package is “Overdue”

The deadline of its phase has passed (see the flow). Handle it, or ask the administrator to adjust deadlines.

