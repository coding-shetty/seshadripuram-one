import { db } from "./index";
import {
  academicYears,
  announcements,
  assessments,
  classGroupComments,
  classGroupMembers,
  classGroupPosts,
  departments,
  enrollments,
  institutions,
  leaveRequests,
  programs,
  sections,
  semesters,
  studentMarks,
  students,
  subjectOfferings,
  subjectResources,
  subjects,
  teachers,
  teachingAssignments,
  timetableEntries,
  users,
} from "./schema";
import { v4 as uuidv4 } from "uuid";
import { eq } from "drizzle-orm";
import bcrypt from "bcrypt";

async function seed() {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Development seed data must never run in production");
  }
  console.log("Seeding database with Seshadripuram College academic structure...");

  const instId = "inst-seshadripuram-01";
  const deptId = "dept-cs-01";
  const progId = "prog-bca-01";
  const ayId = "ay-2026-01";
  const semId = "sem-04-01";
  const secId = "sec-bca-4a-01";

  // 1. Institution
  try {
    await db.insert(institutions).values({
      id: instId,
      code: "SET-001",
      name: "Seshadripuram College",
      city: "Bengaluru",
      isActive: true,
    });
    console.log("Inserted Seshadripuram College institution");
  } catch (e) {
    console.log("Institution might already exist");
  }

  // 2. Department & Program
  try {
    await db.insert(departments).values({
      id: deptId,
      institutionId: instId,
      code: "CS",
      name: "Department of Computer Applications",
      isActive: true,
    });
  } catch (e) {
    console.log("Department might already exist");
  }

  try {
    await db.insert(programs).values({
      id: progId,
      departmentId: deptId,
      code: "BCA",
      name: "Bachelor of Computer Applications",
      level: "UG",
      durationSemesters: 6,
      isActive: true,
    });
  } catch (e) {
    console.log("Program might already exist");
  }

  // 3. Academic Year & Semester
  try {
    await db.insert(academicYears).values({
      id: ayId,
      institutionId: instId,
      label: "2026-2027",
      startDate: "2026-08-01",
      endDate: "2027-05-31",
      isCurrent: true,
    });
  } catch (e) {
    console.log("Academic year might already exist");
  }

  try {
    await db.insert(semesters).values({
      id: semId,
      academicYearId: ayId,
      number: 4,
      label: "Semester 4",
      isCurrent: true,
    });
  } catch (e) {
    console.log("Semester might already exist");
  }

  // 4. Section
  try {
    await db.insert(sections).values({
      id: secId,
      programId: progId,
      academicYearId: ayId,
      semesterId: semId,
      name: "BCA 4A",
      capacity: 60,
      isActive: true,
    });
  } catch (e) {
    console.log("Section might already exist");
  }

  // 5. Subjects
  const sub1Id = "sub-bca-401";
  const sub2Id = "sub-bca-402";
  const sub3Id = "sub-bca-403";

  try {
    await db.insert(subjects).values([
      { id: sub1Id, departmentId: deptId, code: "BCA401", name: "Web Application Development", credits: 4, isActive: true },
      { id: sub2Id, departmentId: deptId, code: "BCA402", name: "Database Management Systems", credits: 4, isActive: true },
      { id: sub3Id, departmentId: deptId, code: "BCA403", name: "Operating Systems & Linux", credits: 3, isActive: true },
    ]);
  } catch (e) {
    console.log("Subjects might already exist");
  }

  // 6. Offerings
  const off1Id = "off-bca-401";
  const off2Id = "off-bca-402";
  const off3Id = "off-bca-403";

  try {
    await db.insert(subjectOfferings).values([
      { id: off1Id, subjectId: sub1Id, sectionId: secId, semesterId: semId, isActive: true },
      { id: off2Id, subjectId: sub2Id, sectionId: secId, semesterId: semId, isActive: true },
      { id: off3Id, subjectId: sub3Id, sectionId: secId, semesterId: semId, isActive: true },
    ]);
  } catch (e) {
    console.log("Offerings might already exist");
  }

  // 7. Users
  const defaultPasswordHash = await bcrypt.hash("Password@1234", 12);

  let studentUserId = "";
  let studentRecordId = "";
  const existingStudentUser = await db.select().from(users).where(eq(users.institutionId, "TEST-STUDENT-001")).get();
  if (!existingStudentUser) {
    studentUserId = uuidv4();
    studentRecordId = uuidv4();
    await db.insert(users).values({
      id: studentUserId,
      institutionId: "TEST-STUDENT-001",
      role: "STUDENT",
      collegeId: instId,
      contactEmail: "student@example.com",
      passwordHash: defaultPasswordHash,
      accountStatus: "ACTIVE",
    });
    await db.insert(students).values({
      id: studentRecordId,
      userId: studentUserId,
      studentId: "TEST-STUDENT-001",
      fullName: "Aarav Sharma",
      contactEmail: "student@example.com",
    });
  } else {
    studentUserId = existingStudentUser.id;
    await db.update(users).set({
      collegeId: instId,
      passwordHash: defaultPasswordHash,
      accountStatus: "ACTIVE",
    }).where(eq(users.id, studentUserId));
    const stu = await db.select().from(students).where(eq(students.userId, studentUserId)).get();
    studentRecordId = stu?.id ?? "";
  }

  let teacherUserId = "";
  let teacherRecordId = "";
  const existingTeacherUser = await db.select().from(users).where(eq(users.institutionId, "TEST-TEACHER-001")).get();
  if (!existingTeacherUser) {
    teacherUserId = uuidv4();
    teacherRecordId = uuidv4();
    await db.insert(users).values({
      id: teacherUserId,
      institutionId: "TEST-TEACHER-001",
      role: "TEACHER",
      collegeId: instId,
      contactEmail: "teacher@example.com",
      passwordHash: defaultPasswordHash,
      accountStatus: "ACTIVE",
    });
    await db.insert(teachers).values({
      id: teacherRecordId,
      userId: teacherUserId,
      employeeId: "TEST-TEACHER-001",
      fullName: "Prof. Ramesh Kumar",
      contactEmail: "teacher@example.com",
      department: "Department of Computer Applications",
      designation: "Assistant Professor",
    });
  } else {
    teacherUserId = existingTeacherUser.id;
    await db.update(users).set({
      collegeId: instId,
      passwordHash: defaultPasswordHash,
      accountStatus: "ACTIVE",
    }).where(eq(users.id, teacherUserId));
    const tch = await db.select().from(teachers).where(eq(teachers.userId, teacherUserId)).get();
    teacherRecordId = tch?.id ?? "";
    if (teacherRecordId) {
      await db.update(teachers).set({
        department: "Department of Computer Applications",
        designation: "Assistant Professor",
      }).where(eq(teachers.id, teacherRecordId));
    }
  }

  let teacher2UserId = "";
  let teacher2RecordId = "";
  const existingTeacher2 = await db.select().from(users).where(eq(users.institutionId, "TEST-TEACHER-002")).get();
  if (!existingTeacher2) {
    teacher2UserId = uuidv4();
    teacher2RecordId = uuidv4();
    await db.insert(users).values({
      id: teacher2UserId,
      institutionId: "TEST-TEACHER-002",
      role: "TEACHER",
      collegeId: instId,
      contactEmail: "priya.rao@seshadripuram.ac.in",
      passwordHash: defaultPasswordHash,
      accountStatus: "ACTIVE",
    });
    await db.insert(teachers).values({
      id: teacher2RecordId,
      userId: teacher2UserId,
      employeeId: "TEST-TEACHER-002",
      fullName: "Dr. Priya Rao",
      contactEmail: "priya.rao@seshadripuram.ac.in",
      department: "Department of Computer Applications",
      designation: "Associate Professor",
    });
  } else {
    teacher2UserId = existingTeacher2.id;
    await db.update(users).set({
      collegeId: instId,
      passwordHash: defaultPasswordHash,
      accountStatus: "ACTIVE",
    }).where(eq(users.id, teacher2UserId));
    const tch2 = await db.select().from(teachers).where(eq(teachers.userId, teacher2UserId)).get();
    teacher2RecordId = tch2?.id ?? "";
  }

  const existingAdminUser = await db.select().from(users).where(eq(users.institutionId, "TEST-ADMIN-001")).get();
  if (!existingAdminUser) {
    await db.insert(users).values({
      id: uuidv4(),
      institutionId: "TEST-ADMIN-001",
      role: "ADMIN",
      collegeId: instId,
      contactEmail: "admin@example.com",
      passwordHash: defaultPasswordHash,
      accountStatus: "ACTIVE",
    });
  } else {
    await db.update(users).set({
      collegeId: instId,
      passwordHash: defaultPasswordHash,
      accountStatus: "ACTIVE",
    }).where(eq(users.id, existingAdminUser.id));
  }

  // 8. Teaching Assignments
  if (teacherRecordId) {
    const existingAssign = await db.select().from(teachingAssignments).where(eq(teachingAssignments.teacherId, teacherRecordId));
    if (existingAssign.length === 0) {
      await db.insert(teachingAssignments).values([
        { id: uuidv4(), teacherId: teacherRecordId, subjectOfferingId: off1Id, assignmentRole: "PRIMARY", isActive: true },
        { id: uuidv4(), teacherId: teacherRecordId, subjectOfferingId: off2Id, assignmentRole: "PRIMARY", isActive: true },
      ]);
      console.log("Assigned teacher to BCA401 and BCA402");
    }
  }

  // 9. Student Enrollment
  if (studentRecordId) {
    const existingEnroll = await db.select().from(enrollments).where(eq(enrollments.studentId, studentRecordId));
    if (existingEnroll.length === 0) {
      await db.insert(enrollments).values({
        id: uuidv4(),
        studentId: studentRecordId,
        sectionId: secId,
        academicYearId: ayId,
        semesterId: semId,
        status: "ACTIVE",
      });
      console.log("Enrolled TEST-STUDENT-001 in BCA 4A");
    }
  }

  // 10. Sample Assessment & Marks
  const existingAssessment = await db.select().from(assessments).where(eq(assessments.sectionId, secId));
  if (existingAssessment.length === 0) {
    const assessId1 = uuidv4();
    await db.insert(assessments).values({
      id: assessId1,
      institutionId: instId,
      sectionId: secId,
      subjectId: sub1Id,
      title: "IA-1 Midterm",
      assessmentType: "IA1",
      maxMarks: 25,
      weightage: 100,
      date: "2026-09-20",
      createdById: teacherUserId,
    });

    if (studentRecordId) {
      await db.insert(studentMarks).values({
        id: uuidv4(),
        assessmentId: assessId1,
        studentId: studentRecordId,
        marksObtained: 22.5,
        status: "PRESENT",
        remarks: "Excellent performance in UI and architecture",
        gradedByUserId: teacherUserId,
      });
    }

    const assessId2 = uuidv4();
    await db.insert(assessments).values({
      id: assessId2,
      institutionId: instId,
      sectionId: secId,
      subjectId: sub2Id,
      title: "IA-1 Midterm",
      assessmentType: "IA1",
      maxMarks: 25,
      weightage: 100,
      date: "2026-09-22",
      createdById: teacherUserId,
    });

    if (studentRecordId) {
      await db.insert(studentMarks).values({
        id: uuidv4(),
        assessmentId: assessId2,
        studentId: studentRecordId,
        marksObtained: 21.0,
        status: "PRESENT",
        remarks: "Good understanding of schema and joins",
        gradedByUserId: teacherUserId,
      });
    }

    console.log("Inserted sample assessments and student marks");
  }

  // 11. Timetable Entries
  if ((await db.select({ id: timetableEntries.id }).from(timetableEntries).limit(1)).length === 0) {
    await db.insert(timetableEntries).values([
      { id: uuidv4(), institutionId: instId, sectionId: secId, teacherId: teacherRecordId, dayOfWeek: 2, startTime: "09:00", endTime: "10:00", subject: "Web Application Development", teacherName: "Prof. Ramesh Kumar", room: "Lab 3", sectionName: "BCA 4A", isActive: true },
      { id: uuidv4(), institutionId: instId, sectionId: secId, teacherId: teacherRecordId, dayOfWeek: 2, startTime: "11:00", endTime: "12:00", subject: "Database Management Systems", teacherName: "Prof. Ramesh Kumar", room: "Room 204", sectionName: "BCA 4A", isActive: true },
      { id: uuidv4(), institutionId: instId, sectionId: secId, teacherId: teacherRecordId, dayOfWeek: 2, startTime: "14:00", endTime: "15:00", subject: "Operating Systems & Linux", teacherName: "Prof. Ramesh Kumar", room: "Seminar Hall", sectionName: "BCA 4A", isActive: true },
    ]);
  } else {
    // Update existing timetable entries to link sectionId and teacherId
    await db.update(timetableEntries).set({
      institutionId: instId,
      sectionId: secId,
      teacherId: teacherRecordId || null,
    });
  }

  // 13. Sample Leave & On-Duty (OD) Requests
  if ((await db.select({ id: leaveRequests.id }).from(leaveRequests).limit(1)).length === 0 && studentRecordId) {
    await db.insert(leaveRequests).values([
      {
        id: uuidv4(),
        institutionId: instId,
        studentId: studentRecordId,
        leaveType: 'ON_DUTY_SPORTS',
        startDate: '2026-10-08',
        endDate: '2026-10-10',
        reason: 'Bangalore University Inter-Collegiate Football Championship at Central College Grounds',
        documentUrl: 'https://docs.seshadripuram.ac.in/od/sports-selection-letter.pdf',
        status: 'APPROVED',
        reviewedByTeacherId: teacherRecordId || null,
        reviewRemarks: 'OD approved for university representation. Excused attendance granted.',
        reviewedAt: '2026-10-02T11:30:00.000Z',
        createdAt: '2026-10-01T09:15:00.000Z',
      },
      {
        id: uuidv4(),
        institutionId: instId,
        studentId: studentRecordId,
        leaveType: 'ON_DUTY_CULTURAL',
        startDate: '2026-10-22',
        endDate: '2026-10-23',
        reason: 'State Level Youth Fest Classical Music Competition representing Seshadripuram College',
        status: 'PENDING',
        createdAt: '2026-10-03T14:20:00.000Z',
      },
    ]);
    console.log('Inserted sample Leave and On-Duty requests');
  }

  // 14. Class Hub & Section Class Teacher Assignment
  if (teacherRecordId) {
    await db.update(sections).set({ classTeacherId: teacherRecordId }).where(eq(sections.id, secId));

    const existingMembers = await db.select().from(classGroupMembers).where(eq(classGroupMembers.sectionId, secId));
    if (existingMembers.length === 0) {
      await db.insert(classGroupMembers).values([
        {
          id: uuidv4(),
          sectionId: secId,
          teacherId: teacherRecordId,
          role: 'CLASS_TEACHER',
          addedByTeacherId: null,
        },
        ...(teacher2RecordId ? [{
          id: uuidv4(),
          sectionId: secId,
          teacherId: teacher2RecordId,
          role: 'SUBJECT_TEACHER',
          addedByTeacherId: teacherRecordId,
        }] : []),
      ]);
      console.log('Inserted Class Hub members for BCA 4A');
    }

    const existingPosts = await db.select().from(classGroupPosts).where(eq(classGroupPosts.sectionId, secId));
    if (existingPosts.length === 0) {
      const post1Id = uuidv4();
      const post2Id = uuidv4();

      await db.insert(classGroupPosts).values([
        {
          id: post1Id,
          sectionId: secId,
          authorUserId: teacherUserId,
          title: 'Welcome to BCA 4A Class Hub! 🎓',
          content: 'Dear students, welcome to our official class group. All internal circulars, timetable shifts, and project reviews will be coordinated right here. Feel free to ask queries!',
          attachmentUrl: 'https://docs.seshadripuram.ac.in/handbook/bca-student-handbook-2026.pdf',
          isPinned: true,
        },
        {
          id: post2Id,
          sectionId: secId,
          authorUserId: teacherUserId,
          title: 'Unit 1 Midterm Clarifications & Discussion Forum',
          content: 'Please post any questions regarding Web Architecture and Database Normalization below. Discussion closes prior to IA-1.',
          isPinned: false,
        },
      ]);

      if (studentUserId) {
        await db.insert(classGroupComments).values([
          {
            id: uuidv4(),
            postId: post2Id,
            authorUserId: studentUserId,
            content: 'Sir, will the IA-1 include CSS Grid and Flexbox layout questions?',
          },
          {
            id: uuidv4(),
            postId: post2Id,
            authorUserId: teacherUserId,
            content: 'Yes Aarav, both Flexbox and CSS Grid layout algorithms are strictly covered in Unit 1.',
          },
        ]);
      }
      console.log('Inserted Class Hub posts and comments');
    }
  }

  // 15. Subject Notes & Digital Study Resources
  const existingResources = await db.select().from(subjectResources).limit(1);
  if (existingResources.length === 0 && teacherRecordId) {
    await db.insert(subjectResources).values([
      {
        id: uuidv4(),
        institutionId: instId,
        subjectId: sub1Id,
        sectionId: secId,
        uploadedByTeacherId: teacherRecordId,
        title: 'Unit 1: Modern Web Application Architectures & Responsive Styling',
        description: 'Complete lecture slides and reference notes covering HTML5 semantics, CSS Grid, Flexbox, and state architectures.',
        resourceType: 'NOTES',
        unitNumber: 1,
        fileUrl: 'https://resources.seshadripuram.ac.in/notes/bca401-unit1-web.pdf',
        fileName: 'bca401_unit1_web_arch.pdf',
        fileSize: '2.4 MB',
      },
      {
        id: uuidv4(),
        institutionId: instId,
        subjectId: sub1Id,
        sectionId: secId,
        uploadedByTeacherId: teacherRecordId,
        title: 'Unit 2: Client-Side Routing & RESTful API Consumption',
        description: 'Covers modern single page application design, HTTP lifecycle, and token authentication integration.',
        resourceType: 'NOTES',
        unitNumber: 2,
        fileUrl: 'https://resources.seshadripuram.ac.in/notes/bca401-unit2-apis.pdf',
        fileName: 'bca401_unit2_state_mgmt.pdf',
        fileSize: '3.1 MB',
      },
      {
        id: uuidv4(),
        institutionId: instId,
        subjectId: sub1Id,
        sectionId: null,
        uploadedByTeacherId: teacherRecordId,
        title: 'BCA 4th Sem NEP Curriculum & Scheme of Evaluation',
        description: 'Official university syllabus copy and internal assessment grading schemes for academic year 2026-27.',
        resourceType: 'SYLLABUS',
        unitNumber: null,
        fileUrl: 'https://resources.seshadripuram.ac.in/syllabus/bca-sem4-nep.pdf',
        fileName: 'bca_sem4_nep_curriculum.pdf',
        fileSize: '1.2 MB',
      },
      {
        id: uuidv4(),
        institutionId: instId,
        subjectId: sub2Id,
        sectionId: secId,
        uploadedByTeacherId: teacherRecordId,
        title: 'Unit 1: Relational Algebra & Normal Forms (1NF through BCNF)',
        description: 'Comprehensive study material on functional dependencies, schema decomposition, and ER diagram mappings.',
        resourceType: 'NOTES',
        unitNumber: 1,
        fileUrl: 'https://resources.seshadripuram.ac.in/notes/bca402-unit1-dbms.pdf',
        fileName: 'bca402_unit1_rdbms.pdf',
        fileSize: '4.0 MB',
      },
      {
        id: uuidv4(),
        institutionId: instId,
        subjectId: sub3Id,
        sectionId: secId,
        uploadedByTeacherId: teacherRecordId,
        title: 'Unit 1: Process Management & Linux Kernel Primitives',
        description: 'Process control blocks, context switching, CPU scheduling algorithms, and POSIX system call demonstrations.',
        resourceType: 'NOTES',
        unitNumber: 1,
        fileUrl: 'https://resources.seshadripuram.ac.in/notes/bca403-unit1-os.pdf',
        fileName: 'bca403_unit1_os_linux.pdf',
        fileSize: '3.8 MB',
      },
    ]);
    console.log('Inserted Subject Notes and Digital Study Resources');
  }

  console.log("Seeding complete!");
}

seed().catch(console.error).finally(() => process.exit(0));
