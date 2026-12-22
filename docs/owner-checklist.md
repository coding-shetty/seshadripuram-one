# Owner checklist: what only you can do

Claude can write and test the code. These steps need your accounts, your
decisions or the college's permission. Tick them off as you go.

## Now (free, about 1 hour in total)

The full hosting steps are in `docs/hosting-guide.md`. To try every role on
your own computer first, see `docs/demo-accounts.md`.

- [ ] **App email account.** Create a new Gmail account just for the app, e.g.
      `seshadripuram.one.app@gmail.com`, and turn on 2-Step Verification. It is
      the sender address for sign-up codes. Render's free plan blocks Gmail's
      SMTP, so codes will go out through an email service such as Brevo; see
      "Email" in `docs/hosting-guide.md`. **Never paste any password or API key
      into chat or GitHub**; they go only into the hosting dashboard.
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

## Setting up the college (once the database is live)

Run these from the `backend` folder with the Turso URL and token set in your
terminal (never commit them). The student list stays in `private-data/`,
which Git ignores.

1. **Dry run first.** Shows what would be created and saves nothing:
   `npm run college:setup -- --structure data/seshadripuram-college-2026-27.json --roster ../private-data/students-2026-27-odd.json`
   Check the counts: about 1,008 students in 42 classes, 0 errors.
2. **Save it.** Run the same command again with `--commit` at the end.
   Copy the `collegeId` it prints.
3. **Create the first admin** with that `collegeId` (see
   `docs/zero-cost-release.md`, "first administrator"). The admin activates
   the account by email.
4. **In the app, as admin:**
   - Faculty: add each teacher (name, staff ID, email). They activate by
     email from the login screen ("Staff: activate your account").
   - Classes & departments: set the HOD of each department, then open each
     class and set its class teacher.
   - In each class, add its subjects and pick the teacher for each.
   - Classes marked "to confirm" came from the PDF without a clear section.
     Open the class and confirm or move those students.
5. **Class teachers** build their class timetable (Teacher home → Class
   timetable) and approve student sign-ups (Approve all).
6. **Students** tap "New student? Create your account" with their college
   number and a personal email. One email can be used for only one number.
   The 26SDC freshers' numbers are temporary. When the college issues the
   real numbers, Claude can add a renumbering step.

## Each time Claude finishes a batch

- [ ] Review the pull request on GitHub and merge it.

## Later (only after the college pays)

- Apple Developer Program: $99/year. Needed for the iPhone/iPad app and the
  Mac App Store. Until then, iPhone users use the website.
- Google Play: $25 one-time. Until then, share the APK directly.
- A custom domain: optional. The free host URLs work for the pilot.
