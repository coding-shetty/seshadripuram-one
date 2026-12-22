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

**Password for every demo account:** `Demo@Seshadripuram1`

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
