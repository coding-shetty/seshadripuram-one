# Owner checklist: what only you can do

Claude can write and test the code. These steps need your accounts, your
decisions or the college's permission. Tick them off as you go.

## Now (free, about 1 hour in total)

- [ ] **App email account.** Create a new Gmail account just for the app, e.g.
      `seshadripuram.one.app@gmail.com`. Turn on 2-Step Verification, then go to
      Google Account → Security → App passwords and create one called
      "Seshadripuram One". **Never paste this password into chat or GitHub.**
      You will only type it into the hosting dashboard.
- [ ] **Hosting accounts (free tiers, sign in with GitHub):**
  - [ ] Turso: the database. Create one database in the region closest to India.
  - [ ] Render (or another free Node/Docker host): runs the API.
  - [ ] Cloudflare Pages or GitHub Pages: hosts the website.
  - Before you deploy, check each provider's current free limits. Turn off any
    paid overage if the provider offers that option.
- [ ] **Logo.** A square 1024×1024 PNG of the logo, and the college's OK to use it.
- [ ] **Android signing key.** Create it once and back it up to two places
      (for example Google Drive plus a USB stick). If it is lost, the app can
      never be updated. Claude will give you the exact command. Never commit it.

## Before the pilot

- [ ] **Pilot group.** Choose 1 class, 2–3 teachers and 1 admin.
- [ ] **Data from the college for that class only:** register numbers, names,
      emails, section, subjects, timetable and teacher list (a CSV or Excel file).
      Use fake sample data until the college agrees in writing.
- [ ] **Permission and privacy.** Get a short written OK from the principal or
      management to store student data. India's DPDP Act 2023 applies to
      student data, so the college should approve the privacy notice and
      decide how long data is kept.
- [ ] **A real phone test.** Install the APK on your own Android phone and on
      a teacher's phone.

## Each time Claude finishes a batch

- [ ] Review the pull request on GitHub and merge it.

## Later (only after the college pays)

- Apple Developer Program: $99/year. Needed for the iPhone/iPad app and the
  Mac App Store. Until then, iPhone users use the website.
- Google Play: $25 one-time. Until then, share the APK directly.
- A custom domain: optional. The free host URLs work for the pilot.
