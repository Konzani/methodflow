# Google Play listing — MethodFlow AI (offline edition)

## App identity

- **Title (max 30):** `MethodFlow AI` (13)
- **Package:** `org.alethevis.methodflow`
- **Version:** 1.0.0 (versionCode 1)
- **Category:** Education
- **Contact email:** `contact@alethevis.org`
- **Website:** `https://methodflow.alethevis.org`
- **Privacy policy:** `https://methodflow.alethevis.org/privacy`

## Short description (max 80)

`Offline thesis methodology flowcharts: edit, export, print.` (61)

## Full description

```
MethodFlow AI is a focused, fully offline workspace for turning a research methodology into a clean, editable flowchart.

Built for postgraduate students, supervisors and researchers, MethodFlow AI opens straight into the editor. Paste your methodology text and generate an offline draft from built-in design blueprints, or start from established templates for quantitative, qualitative, mixed-methods, PRISMA 2020, CONSORT and design-science studies. Then shape every step by hand.

WHAT YOU CAN DO OFFLINE
• Generate a draft on the device — no account, no upload, no network
• Edit steps, decisions, phases, branches, colours and page layout
• Auto-layout and page-fit for A4 or A3, portrait or landscape
• Export PNG, SVG, vector PDF, Word (.docx) with a numbered caption, Mermaid, LaTeX (TikZ) and JSON
• Save exports through Android's share/save sheet
• Your current diagram autosaves on the device

BUILT FOR THE METHODS CHAPTER
MethodFlow AI understands the conventional stages of common research designs, keeps decision gates and revision loops, and produces a figure you can edit rather than a static picture. Labels, arrowheads and page breaks are designed to survive a thesis print.

OFFLINE EDITION, HONESTLY
This app is the offline edition. The hosted MethodFlow AI service adds cloud AI generation, AI refinement, document upload, cloud save and team features; those need an internet connection and are not included here. The offline draft is a deterministic design-blueprint starter, not a cloud language model. Always verify every step against your own method before submission.

PRIVACY
No account. No analytics. No personal data collected. Diagrams stay on your device unless you choose to share an export.
```

## Graphics

- App icon 512×512: `store/play-icon-512.png`
- Feature graphic 1024×500: `store/play-feature-1024x500.png`
- Screenshots (required, min 2 phone): capture on a device/emulator at 1080×1920 or similar:
  1. Editor with a completed sample diagram
  2. Create panel with methodology text + design selector
  3. Export menu showing PDF/Word/LaTeX options
  4. Page settings / A4 fit view
- Do **not** use synthetic mock-ups that imply cloud AI features the offline app does not have.

## Data safety answers

- Does the app collect or share any required user data types? **No.**
- Is data encrypted in transit? **Not applicable** — the app makes no network requests for user content.
- Can users request data deletion? **Yes** — delete the app or clear app storage; diagrams and drafts are local.
- Is data processed ephemerally? **No** — local drafts persist on the device until cleared.
- Account creation: **None.**
- Ads: **No.**
- In-app purchases: **No.**

## App content / policy answers

- App access: all features available without login.
- Ads: no ads.
- Content rating questionnaire: utility/productivity; no user-generated public content, no violence, no gambling.
- Target audience: 18+ (higher-education/research audience); not designed for children.
- News app: no. COVID app: no. Financial features: no.
- Government app: no.
- Permissions: `INTERNET` is present because Android WebView uses the standard network stack for its local origin; the app does not call a remote server. No location, camera, microphone, contacts, SMS or storage permissions are requested.
- Data deletion URL: `https://methodflow.alethevis.org/privacy` (plus on-device clear storage).

## Release checklist

1. Play Console → Create app → name `MethodFlow AI`, package `org.alethevis.methodflow`.
2. Upload `MethodFlow-AI-1.0.0-playstore.aab` to **Internal testing** first.
3. Complete Data safety, content rating, target audience, ads declaration.
4. Add store listing text and graphics above; capture real screenshots on a device.
5. Roll out to internal testers; install from the Play link and test on a real phone (the emulator on this build machine lacks a hypervisor driver).
6. Promote to production. Increment `versionCode` and `versionName` in `android/app/build.gradle` for every subsequent upload.
7. Keep `android/app/release-key.keystore` and `.env.signing` backed up; losing the upload key can block updates unless Play App Signing recovery is configured.
```

## Notes for a future online mode

If cloud AI is later added to the native app, it must go through Play-compliant billing for any paid features and the Data safety form must be updated. Do not enable `server.url`; use the hosted API only through explicit HTTPS calls with a privacy disclosure.
