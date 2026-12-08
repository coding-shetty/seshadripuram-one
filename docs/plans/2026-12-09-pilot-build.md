# Pilot build plan: Seshadripuram College (BBA + BCA, odd semester 2026-27)

Goal: every feature works end to end for a live demo, with real structure and
real students. Built in batches; each batch is its own pull request.

## Decisions (made by the owner, 9 Dec 2026)

- **Students:** 1,008 BBA/BCA students (sem 1, 3, 5), with number + name only.
  Numbers starting `26SDC` are temporary fresher numbers and will be replaced by
  university numbers later. Exam-room numbers in the source sheet are ignored.
- **Student data never goes into Git.** The repository is public. The parsed
  file lives in the gitignored `private-data/` folder and is loaded by an
  operator script.
- **Sign-up:** the student enters their number and a personal email, verifies
  the emailed code and sets a password. The **class teacher or the HOD
  approves** the account before first login. One email can belong to only one
  number.
- **Leave approval:** the class teacher, or the department HOD when the class
  teacher is unavailable.
- **Teachers:** the admin adds the real teachers in the app (no placeholder
  data). The admin also marks HODs, sets class teachers and assigns subjects.
- **App ID:** stays `in.seshadripuram.one`. It can still change freely until
  the first store release.
- **Scope:** everything is in the pilot, including marks, assignments,
  timetable editing, academic structure and the admin attendance review.

## Known data caveat

174 students were seated in mixed-section exam rooms ("A & B"). Their section
was inferred from their ID range and is marked **needs confirmation**. The
admin can move a student to another section in the app.

## Batches

1. **Brand:** college colours (purple `#3F1056`, gold `#F8B048`), the Outfit
   font, the college logo as the app icon and splash.
2. **College structure:** Seshadripuram College, 3 departments (Commerce,
   Management, Computer Applications), BCom/BCom A&F/BCom LSCM/BBA/BCA
   programmes, academic year 2026-27, semesters 1/3/5, every section with its
   room and floor (taken from the classroom allotment PDF), and the student
   import with a dry-run report.
3. **Self sign-up and approval:** email binding, a pending-approval state, a
   teacher approval queue with "Approve all".
4. **HOD and leave approval:** an HOD flag per department; leave is reviewable
   by the class teacher or the HOD.
5. **Admin academic setup:** subjects, subject-to-class offerings,
   teacher-to-subject assignments, class teachers, HODs and moving students.
6. **Timetable editor:** a weekly timetable per class, by the admin or the
   class teacher.
7. **Assignments:** teachers post them with a due date; students see what is
   due; marks are entered through the existing marks flow.
8. **Admin attendance review:** attendance % per class, a list of students
   below 75%, and drill-down to a student.

Each batch: tests first, then backend, then app, then analyze, test and build.

**Status (2026-12-09):** all 8 batches are built and tested on
`feat/pilot-college-setup`. Setting up the real college is in
`docs/owner-checklist.md` under "Setting up the college".
