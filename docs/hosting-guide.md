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
