# Seshadripuram One: deployment report

Source: `main` at `92e428d` plus the fixes on branch `fix/turso-batched-writes`, 22 December 2026. **Merge that branch into `main` before deploying.** No secret values were read into this report.

**For ChatGPT:** guide me one step at a time and wait for my confirmation after each step. Never ask me to paste a password, SMTP key, token or keystore. Use only the variable names and commands below. Where this report and the embedded hosting guide disagree, follow this report. First confirm that `fix/turso-batched-writes` is merged and CI on `main` is green.

## 1. Status

| Item | State |
|---|---|
| Gmail account, 2-Step Verification | Done |
| Brevo account, Gmail sender verified | Done |
| Brevo SMTP key | Not created yet (create it only at step C) |
| Turso, Render, Cloudflare accounts | Not confirmed |
| Automated tests | 440 backend and 34 Flutter tests pass on the fix branch |
| Production builds | Backend and release website compile; the compiled API starts in production mode against a local database file |
| CI on `main` | Failing at the dependency audit until the fix branch is merged; the audit is clean on that branch |
| Tested on real Turso, Render or Brevo | **No** |
| Docker image build | **Not tested** (Docker was not running) |

## 2. Architecture

| Part | Technology | Planned host |
|---|---|---|
| App and website | Flutter; Riverpod, go_router, Dio, flutter_secure_storage | Cloudflare Pages; signed Android APK |
| API | Node 22, TypeScript, Express 5, in `backend/` | Render free web service, Docker |
| Database | SQLite/libSQL through Drizzle ORM and `@libsql/client` | Turso |
| Email | Nodemailer SMTP, or the Resend HTTPS API | Brevo SMTP relay |

Flow: Flutter app -> HTTPS JSON at `/api/...` -> Express -> Turso over `libsql://`. Express -> Brevo SMTP -> user's inbox.

- **Sign-in:** 15-minute JWT access tokens plus refresh tokens.
- **API address:** compiled into the app by `--dart-define=API_BASE_URL=...`. Changing it means rebuilding the website and the APK. Release builds reject anything except non-localhost HTTPS.
- **Health checks:** `/healthz` (process is up) and `/readyz` (database is reachable and migrated).
- **File uploads:** none. Study resources are stored as `http(s)` links, so no file storage is needed. Admin imports are sent as JSON (5 MB limit).
- **Migrations do not run at startup.** They are a separate manual step.

## 3. Fix before deployment

### Blocker 1: large saves on Turso. Fixed on the branch, not yet tested on Turso

Turso documents a 5-second timeout on interactive transactions ([reference](https://docs.turso.tech/sdk/ts/reference)). Attendance, marks, timetable, admin imports and college setup made one or more network calls per row. They now use a few multi-row statements, still in one all-or-nothing transaction:

| Operation | Calls before | Calls now (limit enforced by tests) |
|---|---|---|
| Attendance or marks, 97 students | About 195 | 3 or fewer |
| Timetable, 80 periods | 82 | 4 or fewer |
| Import of 1,000 students or teachers | About 4,000 | 12 or fewer |
| College setup with 1,008 students | About 6,000 | 30 or fewer |

Tests simulate a 50 ms network delay and the 5-second limit. Acceptance test 6 below must still pass on a real Turso test database.

`demo:seed` still writes row by row, so it may time out against a remote database. To put demo data on Turso, seed a local file and upload it as in step B.

### Blocker 2: CI dependency audit. Fixed on the branch

`semver` moved from 7.8.5 to 7.8.6 in `backend/package-lock.json`. `npm audit` reports 0 vulnerabilities.

### Check during deployment

- **Free Render instance:** sleeps after 15 idle minutes and takes about a minute to wake. It has no shell, one-off jobs or persistent disk, so run migrations from your computer.
- **`TRUST_PROXY`:** start with `1`, then check it. Request logs include an `ip` field; it must match your own public IP. If every user shows the same address, they share one rate limit.
- **Shared campus Wi-Fi:** the default limit is 50 sign-ins per IP address per 15 minutes. Raise `RATE_LIMIT_LOGIN_IP_MAX` before a whole class signs in together.
- **CORS:** exact `https://` origins only, comma-separated, with no path, trailing slash or `*`. The API refuses to start otherwise. A blocked website gets HTTP 403.
- **Local `.env`:** operator commands also read `backend/.env`, which has its own `TURSO_DATABASE_URL`. Always set the variables explicitly, or a command can silently use the local database.

### Before real students

- Written permission from the college, and an approved privacy notice. The app has no privacy notice screen.
- The roster covers semesters 1, 3 and 5. Update it if launch is in the even semester. 174 students have an unconfirmed section.
- A backup and restore test. `backend/scripts/backup_sqlite.py` handles local files only, not Turso.
- A test on real Android phones.

## 4. Email

**All** email goes through `backend/src/services/otpService.ts`. The only emails are 6-digit codes, valid for 10 minutes:

| Purpose | Endpoint |
|---|---|
| Staff and admin activation | `POST /api/auth/request-activation` |
| Student sign-up | `POST /api/auth/signup/request` |
| Password reset | `POST /api/auth/forgot-password` |

All three use the same subject and text. There are no approval, leave, attendance or announcement emails.

**Provider setting:** `OTP_PROVIDER` accepts `smtp`, `gmail` or `resend` in production. `console` is for development only, and `brevo` is not a valid value.

**Brevo:** there is no Brevo API integration, but the generic `smtp` mode should work **without code changes**:

| Variable | Value |
|---|---|
| `OTP_PROVIDER` | `smtp` |
| `SMTP_HOST` | `smtp-relay.brevo.com` |
| `SMTP_PORT` | `2525` |
| `SMTP_SECURE` | `false` |
| `SMTP_USER` | The SMTP **login** shown in Brevo under SMTP & API (it may not be your Gmail address) |
| `SMTP_PASS` | A Brevo **SMTP key**: not an API key, Gmail password or Google App Password |
| `SMTP_FROM` | `Seshadripuram One <your-verified-gmail-address>` |

- **Why port 2525:** Render's free plan blocks ports 25, 465 and 587 ([Render](https://render.com/docs/free)). Brevo supports 2525 ([Brevo](https://developers.brevo.com/docs/smtp-integration)).
- **Encryption:** with `SMTP_SECURE=false` the code still **requires** STARTTLS. Port 2525 was tested from my computer and offered TLS 1.3 with a valid certificate. Sign-in, delivery and access from Render are untested.
- **Correction:** the hosting guide says a new Brevo sender must be written. That is only needed if port 2525 fails from Render.
- **Brevo IP security:** Brevo can block SMTP use from unknown IP addresses. If sending fails, check Settings > Security > Authorized IPs and compare with the outbound IPs Render shows for the service.
- **Gmail sender:** Gmail addresses cannot be domain-authenticated in Brevo. Brevo may replace the visible sender address, and codes may land in spam ([Brevo](https://help.brevo.com/hc/en-us/articles/14925263522578)). A custom domain is the reliable fix.
- **Daily limit:** check it in the Brevo dashboard before inviting a class.
- **Errors:** the API returns only a generic 503 when an email fails and does not log the reason. Use Brevo's transactional logs.

## 5. Production environment variables (Render)

| Variable | Required | Value |
|---|---|---|
| `NODE_ENV` | Yes | `production` (also set in the Dockerfile) |
| `TURSO_DATABASE_URL` | Yes | `libsql://...` |
| `TURSO_AUTH_TOKEN` | Yes, for Turso | Secret |
| `JWT_SECRET` | Yes | Secret, at least 32 characters |
| `CORS_ORIGINS` | Yes | `https://<project>.pages.dev` |
| `OTP_PROVIDER` and the `SMTP_*` variables | Yes | Section 4 |
| `TRUST_PROXY` | Recommended | `1`, then check it. `true` is rejected |
| `PORT` | No | Render supplies it |
| `JWT_ISSUER`, `JWT_AUDIENCE` | No | Defaults: `seshadripuram-one-api`, `seshadripuram-one-app` |
| `IMPORT_PAYLOAD_RETENTION_DAYS` | No | Default 7 |
| `RATE_LIMIT_ACTIVATION_MAX`, `RATE_LIMIT_VERIFY_OTP_MAX` | No | Default 5 each |
| `RATE_LIMIT_LOGIN_ACCOUNT_MAX`, `RATE_LIMIT_LOGIN_IP_MAX` | No | Defaults 10 and 50 |
| `RATE_LIMIT_REFRESH_MAX`, `RATE_LIMIT_ME_MAX` | No | Defaults 100 and 200 |
| `RATE_LIMIT_WINDOW_MS` | No | Default 900000 (15 minutes) |

`RESEND_API_KEY` and `EMAIL_FROM` are only needed with `OTP_PROVIDER=resend`.

Android build only: `ANDROID_KEYSTORE_PATH`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`.

## 6. Commands, in order

Run from the project root unless a step says otherwise. Replace everything in `<...>`.

### A. Verify the code

```bash
cd backend
npx --yes npm@11.14.1 ci
npm run typecheck
npm run db:check
npm test
npm run build
cd ..
flutter pub get --enforce-lockfile
flutter analyze
flutter test
```

### B. Database (Turso)

Install the CLI, sign in, and look at the locations. Choose one near the API: Render has no India region and Singapore is its nearest.

```bash
brew install tursodatabase/tap/turso
turso auth login
turso db locations
```

Build the first database as a local file. This version has the college structure but **no student data**. Run in `backend`:

```bash
cd backend
export TURSO_DATABASE_URL="file:../private-data/college.db"
export TURSO_AUTH_TOKEN=""
npm run db:migrate
npm run college:setup -- --structure data/seshadripuram-college-2026-27.json
npm run college:setup -- --structure data/seshadripuram-college-2026-27.json --commit
```

The first `college:setup` is a dry run. Copy the `collegeId` printed by the second, then create the first admin. No password is created; the admin activates by email.

```bash
COLLEGE_ID="<collegeId>" COLLEGE_CODE=SPC COLLEGE_NAME="Seshadripuram College" \
ADMIN_LOGIN_ID="<admin-login-id>" ADMIN_EMAIL="<admin-email>" npm run bootstrap:admin
```

Prepare and upload the file:

```bash
sqlite3 ../private-data/college.db "PRAGMA journal_mode=WAL; PRAGMA wal_checkpoint(TRUNCATE); PRAGMA integrity_check;"
turso db create seshadripuram-one --from-file ../private-data/college.db
turso db show seshadripuram-one --url
```

The local commands were tested; the upload was not. Create the token with `turso db tokens create seshadripuram-one` only when you are ready to paste it straight into Render.

**Student list, only after written permission:** add `--roster ../private-data/students-2026-27-odd.json` to both `college:setup` commands while building the local file. `--from-file` creates a **new** database. To add the roster to a live database later, take a backup, then run `college:setup` with the Turso variables set, dry run first.

**Later schema changes:** back up, then run this before deploying the new API:

```bash
cd backend
export TURSO_DATABASE_URL="$(turso db show seshadripuram-one --url)"
export TURSO_AUTH_TOKEN="$(turso db tokens create seshadripuram-one --expiration 1d)"
npm run db:migrate
unset TURSO_DATABASE_URL TURSO_AUTH_TOKEN
```

Never run `db:push`, `db:seed` or `demo:seed` on the college database.

### C. API (Render dashboard)

1. New > Web Service > repository `coding-shetty/seshadripuram-one`, branch `main`.
2. Language: Docker. Root Directory: `backend`. The Dockerfile is `backend/Dockerfile`. Region: Singapore. Instance: Free.
3. Create the Brevo SMTP key now and paste it directly into `SMTP_PASS`.
4. Generate `JWT_SECRET` with `openssl rand -base64 48` and paste it directly into Render.
5. Add the variables from section 5. Set `CORS_ORIGINS` to the Pages address you expect.
6. Health check path: `/readyz`. Deploy.

Render builds the Dockerfile, so there are no separate build or start commands. Check it:

```bash
curl https://<service>.onrender.com/healthz
curl https://<service>.onrender.com/readyz
```

Expected: `{"status":"ok"}` and `{"status":"ready"}`.

### D. Website (Cloudflare Pages)

```bash
flutter build web --release --dart-define=API_BASE_URL=https://<service>.onrender.com
npx wrangler login
npx wrangler pages project create seshadripuram-one
npx wrangler pages deploy build/web --project-name=seshadripuram-one
```

If the final address differs from what you entered in `CORS_ORIGINS`, correct it in Render and redeploy the API. The build has 45 files, within Pages limits, and needs no redirect file.

### E. Android APK

Create the key once, outside the repository, and back it up in two places:

```bash
keytool -genkeypair -v -keystore ~/seshadripuram-one-release.jks -alias seshadripuram-one -keyalg RSA -keysize 2048 -validity 10000
```

Set the four `ANDROID_*` variables privately in your terminal, then:

```bash
flutter build apk --release --dart-define=API_BASE_URL=https://<service>.onrender.com
```

Output: `build/app/outputs/flutter-apk/app-release.apk`.

### F. Acceptance test

1. The website loads and the API calls succeed (no CORS errors).
2. The admin receives an activation code, sets a password and signs in.
3. Password reset works.
4. The admin adds a teacher, who activates by email.
5. A made-up student signs up, and a class teacher approves them.
6. **Save attendance and marks for a class of about 97 made-up students.** This confirms the Blocker 1 fix on real Turso.
7. The logged `ip` matches your public IP.
8. The API wakes correctly after 15 idle minutes.

Use a separate test database for step 6, never the college's.

## 7. Full contents of `docs/hosting-guide.md`

Copied unchanged. Its Email section and its database loading step are superseded by sections 3, 4 and 6.

````markdown
# Hosting guide: every platform, zero cost

One API and one database serve everything. The website, Android app, iPhone
and computers all talk to the same API.

| Part | Free host | Notes |
|---|---|---|
| Database | Turso (free plan) | Pick the region closest to India |
| API (backend) | Render (free web service, Docker) | Sleeps after ~15 min idle; the first request then takes up to a minute |
| Website | Cloudflare Pages (free) | Upload the built website folder |
| Email (sign-up and reset codes) | See "Email" below | Render free blocks SMTP, so Gmail with an App Password will not work there |
| Android | Signed APK shared by link | Google Play later ($25 one-time) |
| iPhone / iPad | The website, "Add to Home Screen" | App Store needs Apple's $99/year programme and a Mac |
| Windows / Mac / Linux | The website, "Install app" in Chrome or Edge | No separate download needed |

Check each provider's current free limits before you start. Turn off paid
overage where the provider offers that option.

## 1. Database (Turso)

1. Sign in to turso.tech with GitHub and create a database, e.g. `seshadripuram-one`.
2. Copy its URL (`libsql://…`) and create an auth token. Keep the token secret:
   it goes only into Render and your own terminal, never into chat or GitHub.
3. From your computer, create the tables:
   ```bash
   cd backend
   TURSO_DATABASE_URL=libsql://… TURSO_AUTH_TOKEN=… npm run db:migrate
   ```
4. Load the college and create the first admin: follow "Setting up the
   college" in `docs/owner-checklist.md` with the same two variables set.

## 2. API (Render)

1. Sign in to render.com with GitHub → New → Web Service → this repository.
2. Root directory: `backend`. Runtime: Docker (it uses `backend/Dockerfile`).
   Instance type: Free.
3. Environment variables (Render → Environment):

   | Name | Value |
   |---|---|
   | `NODE_ENV` | `production` |
   | `TURSO_DATABASE_URL` / `TURSO_AUTH_TOKEN` | from step 1 |
   | `JWT_SECRET` | a long random value: run `openssl rand -base64 48` and paste the output |
   | `CORS_ORIGINS` | the website address from step 3, e.g. `https://seshadripuram-one.pages.dev` |
   | `TRUST_PROXY` | `1` (Render's load balancer). Check it after the first deploy: if the API sees every user as the same address, sign-in limits would lock everyone out together |
   | email variables | see "Email" below |

4. Deploy. Open `https://<your-service>.onrender.com/healthz`; it should answer OK.
5. Each time the database schema changes, run step 1.3 again before deploying.

## 3. Website (Cloudflare Pages)

1. Build it on your computer with the API address:
   ```bash
   flutter build web --release --dart-define=API_BASE_URL=https://<your-service>.onrender.com
   ```
2. dash.cloudflare.com → Workers & Pages → Create → Pages → Upload assets.
   Name it `seshadripuram-one` and upload the `build/web` folder.
3. The site is at `https://seshadripuram-one.pages.dev`. Put that address in
   Render's `CORS_ORIGINS` (step 2.3).
4. For each new version, build again and upload a new deployment.

## 4. Android (APK)

1. Create the signing key once (Claude gives you the exact command). Back it
   up in two places. If it is lost, the app can never be updated.
2. Build:
   ```bash
   ANDROID_KEYSTORE_PATH=… ANDROID_KEYSTORE_PASSWORD=… ANDROID_KEY_ALIAS=… ANDROID_KEY_PASSWORD=… \
   flutter build apk --release --dart-define=API_BASE_URL=https://<your-service>.onrender.com
   ```
3. Share `build/app/outputs/flutter-apk/app-release.apk` by a Google Drive
   link. Phones must allow "Install unknown apps" for the browser or Drive.
4. Later, for Google Play: `flutter build appbundle --release …` with the same
   variables, and upload it in the Play Console.

## 5. iPhone, iPad and computers

- **iPhone / iPad:** open the website in Safari → Share → Add to Home Screen.
  It opens full-screen like an app.
- **Windows / Mac / Linux / Chromebook:** open the website in Chrome or Edge →
  the install icon in the address bar → Install.
- **App Store (later, paid):** Apple Developer Program ($99/year), a Mac with
  Xcode, then `flutter build ipa` and upload through Xcode. The same code works;
  only the account is missing.

## Email

Students get a 6-digit code by email to sign up or reset a password. Render's
free plan blocks outgoing SMTP (ports 25, 465 and 587), so a Gmail App
Password cannot send mail from there. Zero-cost options that send over HTTPS:

- **Brevo (recommended):** free plan with a daily sending limit, works over
  HTTPS, and a single verified sender address can be used without owning a
  domain. Needs a small Brevo email sender in the API (not built yet).
- **Resend:** already supported (`OTP_PROVIDER=resend`). Sending to students
  needs a verified domain, which costs money (roughly ₹800–1,000 a year).
- **A paid Render instance:** keeps Gmail SMTP working on port 465 or 587.

## Before real students use it

Follow "7. Before inviting real users" in `docs/zero-cost-release.md`
(backups, restore drill, privacy notice and the college's written OK).
````

## 8. Full contents of `docs/demo-accounts.md`

Copied unchanged except that the shared demo password is removed.

````markdown
# Demo accounts: try every role

Made-up people in the real Seshadripuram College class list. Use this only on
your own computer or a separate showcase database, never the college's real
one (the script refuses a database that has real accounts).

## Start it

From the project folder:

```bash
bash scripts/run-demo.sh
```

Then open http://localhost:8098. Each run starts again with fresh demo data.
Add `--rebuild` after changing app code. Codes for sign-up and password reset
are printed in the terminal instead of being emailed. Press Ctrl+C to stop.

**Password for every demo account:** [removed from this report; see docs/demo-accounts.md]

## Accounts

| Login ID | Who | What to try |
|---|---|---|
| `DEMO-ADMIN` | College admin | Classes & departments (HODs, class teachers, subjects, move/confirm students), Faculty, Student sign-ups, Attendance review, announcements |
| `DEMO-HOD-CA` | Dr. Asha Rao, HOD of Computer Applications, teaches Statistics | Sees every Computer Applications class: leave approvals, sign-up approvals, timetables |
| `DEMO-CT-BCA` | Prof. Kiran Kumar, class teacher of BCA · Sem 3 · A, teaches Data Structures | Approve sign-ups (2 waiting), approve leave (pending requests), edit the class timetable, attendance, marks, post an assignment |
| `DEMO-ST-BCA` | Ms. Meera Nair, subject teacher (Operating Systems, DBMS) | Take attendance, enter marks, post assignments. Cannot approve sign-ups or leave; timetable is read-only |
| `DEMO-HOD-MGT` | Dr. Ravi Shankar, HOD of Management, teaches Financial Accounting | Same as the CA HOD, for Management classes |
| `DEMO-CT-BBA` | Ms. Lakshmi Iyer, class teacher of BBA · Sem 1 · A | Class teacher for BBA |
| `DEMO-BCA-01` … `DEMO-BCA-10` | Students in BCA · Sem 3 · A | Attendance, marks, timetable, assignments (due / past due / graded), apply for leave |
| `DEMO-BBA-01` … `DEMO-BBA-05` | Students in BBA · Sem 1 · A | Same, for BBA |

Students set up for particular checks:

- `DEMO-BCA-03`, `DEMO-BCA-07` and `DEMO-BBA-02` are below 75% attendance and
  appear in the admin's Attendance review.
- `DEMO-BCA-11` and `DEMO-BCA-12` have signed up and are waiting for approval.
  Signing in shows "waiting for approval" until the class teacher or HOD approves.
- `DEMO-BCA-13`, `DEMO-BCA-14` and `DEMO-BBA-06` have not signed up. Try
  "New student? Create your account" with any made-up email, then read the
  6-digit code from the terminal. One email can be linked to only one number.
- `DEMO-BCA-14` is marked "to confirm" (unsure section) for the admin to
  confirm or move.

## Load demo data into a separate online showcase

Only for a separate demo database (for example a second free Turso database),
never the college's real database:

```bash
cd backend
TURSO_DATABASE_URL=<demo database URL> TURSO_AUTH_TOKEN=<token> npm run db:migrate
TURSO_DATABASE_URL=<demo database URL> TURSO_AUTH_TOKEN=<token> npm run demo:seed -- --allow-remote-demo
```

Anyone who reads this file knows the demo password, so never put real people
in a demo database.
````
