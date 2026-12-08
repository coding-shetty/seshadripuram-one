import { describe, expect, it, beforeEach } from 'vitest';
import request from 'supertest';
import { eq } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { db } from '../src/db';
import {
  academicYears,
  auditLogs,
  classGroupComments,
  classGroupMembers,
  classGroupPosts,
  departments,
  enrollments,
  institutions,
  programs,
  sections,
  semesters,
  students,
  subjectOfferings,
  subjectResources,
  subjects,
  teachers,
  teachingAssignments,
  users,
} from '../src/db/schema';
import { createApp } from '../src';
import { createAccessToken } from '../src/services/tokenService';
import { assertSafeCleanup } from './helpers/cleanDb';

describe('Admin Faculty Management, Class Hub, and Subject Resources', () => {
  const app = createApp();

  const instId = 'inst-hub-test';
  let deptId: string;
  let progId: string;
  let ayId: string;
  let semId: string;
  let secId: string;
  let subId: string;

  let adminUserId: string;
  let adminToken: string;

  let classTeacherUserId: string;
  let classTeacherId: string;
  let classTeacherToken: string;

  let subjectTeacherUserId: string;
  let subjectTeacherId: string;
  let subjectTeacherToken: string;

  let studentUserId: string;
  let studentId: string;
  let studentToken: string;

  let otherStudentUserId: string;
  let otherStudentToken: string;

  beforeEach(async () => {
    assertSafeCleanup();
    await db.delete(classGroupComments);
    await db.delete(classGroupPosts);
    await db.delete(classGroupMembers);
    await db.delete(subjectResources);
    await db.delete(teachingAssignments);
    await db.delete(subjectOfferings);
    await db.delete(subjects);
    await db.delete(enrollments);
    await db.update(sections).set({ classTeacherId: null });
    await db.delete(sections);
    await db.delete(auditLogs);
    await db.delete(students);
    await db.delete(teachers);
    await db.delete(users);
    await db.delete(semesters);
    await db.delete(programs);
    await db.delete(departments);
    await db.delete(academicYears);
    await db.delete(institutions);

    // 1. Institution & Structure
    await db.insert(institutions).values({
      id: instId,
      name: 'Seshadripuram College Main',
      code: 'SCM-HUB',
      city: 'Bengaluru',
      isActive: true,
    });

    deptId = randomUUID();
    await db.insert(departments).values({
      id: deptId,
      institutionId: instId,
      code: 'CS',
      name: 'Computer Applications',
      isActive: true,
    });

    progId = randomUUID();
    await db.insert(programs).values({
      id: progId,
      departmentId: deptId,
      code: 'BCA',
      name: 'Bachelor of Computer Applications',
      level: 'UG',
      durationSemesters: 6,
      isActive: true,
    });

    ayId = randomUUID();
    await db.insert(academicYears).values({
      id: ayId,
      institutionId: instId,
      label: '2026-2027',
      startDate: '2026-08-01',
      endDate: '2027-05-31',
      isCurrent: true,
    });

    semId = randomUUID();
    await db.insert(semesters).values({
      id: semId,
      academicYearId: ayId,
      number: 4,
      label: 'Semester 4',
      isCurrent: true,
    });

    secId = randomUUID();
    await db.insert(sections).values({
      id: secId,
      programId: progId,
      academicYearId: ayId,
      semesterId: semId,
      name: 'BCA 4A',
      capacity: 60,
      isActive: true,
    });

    subId = randomUUID();
    await db.insert(subjects).values({
      id: subId,
      departmentId: deptId,
      code: 'BCA401',
      name: 'Web Application Development',
      credits: 4,
      isActive: true,
    });

    // 2. Admin User
    adminUserId = randomUUID();
    await db.insert(users).values({
      id: adminUserId,
      institutionId: 'ADMIN-001',
      role: 'ADMIN',
      collegeId: instId,
      accountStatus: 'ACTIVE',
      contactEmail: 'admin@seshadripuram.ac.in',
      isActive: true,
    });
    adminToken = createAccessToken({ sub: adminUserId, role: 'ADMIN', institutionId: 'ADMIN-001' });

    // 3. Class Teacher
    classTeacherUserId = randomUUID();
    classTeacherId = randomUUID();
    await db.insert(users).values({
      id: classTeacherUserId,
      institutionId: 'TCH-001',
      role: 'TEACHER',
      collegeId: instId,
      accountStatus: 'ACTIVE',
      contactEmail: 'ramesh@seshadripuram.ac.in',
      isActive: true,
    });
    await db.insert(teachers).values({
      id: classTeacherId,
      userId: classTeacherUserId,
      employeeId: 'TCH-001',
      fullName: 'Prof. Ramesh Kumar',
      contactEmail: 'ramesh@seshadripuram.ac.in',
      department: 'Computer Applications',
      designation: 'Assistant Professor',
      isActive: true,
    });
    classTeacherToken = createAccessToken({ sub: classTeacherUserId, role: 'TEACHER', institutionId: 'TCH-001' });

    // Set classTeacher on section
    await db.update(sections).set({ classTeacherId: classTeacherId }).where(eq(sections.id, secId));

    // 4. Subject Teacher
    subjectTeacherUserId = randomUUID();
    subjectTeacherId = randomUUID();
    await db.insert(users).values({
      id: subjectTeacherUserId,
      institutionId: 'TCH-002',
      role: 'TEACHER',
      collegeId: instId,
      accountStatus: 'ACTIVE',
      contactEmail: 'priya@seshadripuram.ac.in',
      isActive: true,
    });
    await db.insert(teachers).values({
      id: subjectTeacherId,
      userId: subjectTeacherUserId,
      employeeId: 'TCH-002',
      fullName: 'Dr. Priya Rao',
      contactEmail: 'priya@seshadripuram.ac.in',
      department: 'Computer Applications',
      designation: 'Associate Professor',
      isActive: true,
    });
    subjectTeacherToken = createAccessToken({ sub: subjectTeacherUserId, role: 'TEACHER', institutionId: 'TCH-002' });

    // 5. Enrolled Student
    studentUserId = randomUUID();
    studentId = randomUUID();
    await db.insert(users).values({
      id: studentUserId,
      institutionId: 'STU-001',
      role: 'STUDENT',
      collegeId: instId,
      accountStatus: 'ACTIVE',
      contactEmail: 'aarav@seshadripuram.ac.in',
      isActive: true,
    });
    await db.insert(students).values({
      id: studentId,
      userId: studentUserId,
      studentId: 'STU-001',
      fullName: 'Aarav Sharma',
      contactEmail: 'aarav@seshadripuram.ac.in',
      isActive: true,
    });
    await db.insert(enrollments).values({
      id: randomUUID(),
      studentId,
      sectionId: secId,
      academicYearId: ayId,
      semesterId: semId,
      status: 'ACTIVE',
    });
    studentToken = createAccessToken({ sub: studentUserId, role: 'STUDENT', institutionId: 'STU-001' });

    // 6. Other Student (Not Enrolled)
    otherStudentUserId = randomUUID();
    const otherStudentId = randomUUID();
    await db.insert(users).values({
      id: otherStudentUserId,
      institutionId: 'STU-999',
      role: 'STUDENT',
      collegeId: instId,
      accountStatus: 'ACTIVE',
      contactEmail: 'other@seshadripuram.ac.in',
      isActive: true,
    });
    await db.insert(students).values({
      id: otherStudentId,
      userId: otherStudentUserId,
      studentId: 'STU-999',
      fullName: 'Other Student',
      contactEmail: 'other@seshadripuram.ac.in',
      isActive: true,
    });
    otherStudentToken = createAccessToken({ sub: otherStudentUserId, role: 'STUDENT', institutionId: 'STU-999' });
  });

  describe('Admin Faculty Management', () => {
    it('allows admin to list faculty roster', async () => {
      const res = await request(app)
        .get('/api/admin/teachers')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.teachers).toHaveLength(2);
      expect(res.body.teachers.some((t: any) => t.fullName === 'Prof. Ramesh Kumar')).toBe(true);
      expect(res.body.teachers.some((t: any) => t.fullName === 'Dr. Priya Rao')).toBe(true);
    });

    it('allows admin to provision a new faculty member', async () => {
      const res = await request(app)
        .post('/api/admin/teachers')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          fullName: 'Prof. Suresh Nair',
          employeeId: 'TCH-003',
          contactEmail: 'suresh@seshadripuram.ac.in',
          department: 'Computer Applications',
          designation: 'Assistant Professor',
        });

      expect(res.status).toBe(201);
      expect(res.body.teacher.fullName).toBe('Prof. Suresh Nair');
      expect(res.body.teacher.employeeId).toBe('TCH-003');

      // Verify in database
      const dbTeacher = await db.select().from(teachers).where(eq(teachers.employeeId, 'TCH-003')).get();
      expect(dbTeacher).toBeDefined();
      expect(dbTeacher?.fullName).toBe('Prof. Suresh Nair');
    });

    it('prevents duplicate faculty employee IDs', async () => {
      const res = await request(app)
        .post('/api/admin/teachers')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          fullName: 'Duplicate Teacher',
          employeeId: 'TCH-001', // Already belongs to Ramesh Kumar
          contactEmail: 'duplicate@seshadripuram.ac.in',
        });

      expect(res.status).toBe(409);
    });

    it('denies non-admin roles from creating teachers', async () => {
      const res = await request(app)
        .post('/api/admin/teachers')
        .set('Authorization', `Bearer ${studentToken}`)
        .send({
          fullName: 'Unauthorized Attempt',
          employeeId: 'TCH-999',
          contactEmail: 'unauth@seshadripuram.ac.in',
        });

      expect(res.status).toBe(403);
    });

    it('allows admin to assign a class teacher to a section', async () => {
      const res = await request(app)
        .put(`/api/admin/sections/${secId}/class-teacher`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ teacherId: subjectTeacherId });

      expect(res.status).toBe(200);
      expect(res.body.classTeacherId).toBe(subjectTeacherId);

      const updatedSection = await db.select().from(sections).where(eq(sections.id, secId)).get();
      expect(updatedSection?.classTeacherId).toBe(subjectTeacherId);
    });
  });

  describe('Class Hub Group & Membership', () => {
    it('returns my-classes for enrolled student and class teacher', async () => {
      const studentRes = await request(app)
        .get('/api/class-hub/my-classes')
        .set('Authorization', `Bearer ${studentToken}`);

      expect(studentRes.status).toBe(200);
      expect(studentRes.body.sections).toHaveLength(1);
      expect(studentRes.body.sections[0].name).toBe('BCA 4A');

      const teacherRes = await request(app)
        .get('/api/class-hub/my-classes')
        .set('Authorization', `Bearer ${classTeacherToken}`);

      expect(teacherRes.status).toBe(200);
      expect(teacherRes.body.sections).toHaveLength(1);
      expect(teacherRes.body.sections[0].isClassTeacher).toBe(true);
    });

    it('allows class teacher and enrolled student to view class hub details', async () => {
      const res = await request(app)
        .get(`/api/class-hub/sections/${secId}`)
        .set('Authorization', `Bearer ${classTeacherToken}`);

      expect(res.status).toBe(200);
      expect(res.body.section.name).toBe('BCA 4A');
      expect(res.body.classTeacher.fullName).toBe('Prof. Ramesh Kumar');
      expect(res.body.studentCount).toBe(1);
      expect(res.body.canManageFaculty).toBe(true);

      const stuRes = await request(app)
        .get(`/api/class-hub/sections/${secId}`)
        .set('Authorization', `Bearer ${studentToken}`);

      expect(stuRes.status).toBe(200);
      expect(stuRes.body.canManageFaculty).toBe(false);
      expect(stuRes.body.currentUserRole).toBe('STUDENT');
    });

    it('denies access to student not enrolled in the section', async () => {
      const res = await request(app)
        .get(`/api/class-hub/sections/${secId}`)
        .set('Authorization', `Bearer ${otherStudentToken}`);

      expect(res.status).toBe(403);
    });

    it('allows class teacher to invite and remove subject teacher', async () => {
      // 1. Available faculty list
      const availRes = await request(app)
        .get(`/api/class-hub/sections/${secId}/available-faculty`)
        .set('Authorization', `Bearer ${classTeacherToken}`);

      expect(availRes.status).toBe(200);
      expect(availRes.body.faculty.some((f: any) => f.id === subjectTeacherId)).toBe(true);

      // 2. Invite Dr. Priya Rao
      const inviteRes = await request(app)
        .post(`/api/class-hub/sections/${secId}/faculty`)
        .set('Authorization', `Bearer ${classTeacherToken}`)
        .send({ teacherId: subjectTeacherId });

      expect(inviteRes.status).toBe(201);
      expect(inviteRes.body.member.role).toBe('SUBJECT_TEACHER');

      // 3. Dr. Priya Rao can now access the class hub
      const priyaRes = await request(app)
        .get(`/api/class-hub/sections/${secId}`)
        .set('Authorization', `Bearer ${subjectTeacherToken}`);

      expect(priyaRes.status).toBe(200);
      expect(priyaRes.body.currentUserRole).toBe('SUBJECT_TEACHER');

      // 4. Remove Dr. Priya Rao from the group
      const delRes = await request(app)
        .delete(`/api/class-hub/sections/${secId}/faculty/${subjectTeacherId}`)
        .set('Authorization', `Bearer ${classTeacherToken}`);

      expect(delRes.status).toBe(200);

      // 5. Dr. Priya Rao no longer has access
      const priyaAfterRes = await request(app)
        .get(`/api/class-hub/sections/${secId}`)
        .set('Authorization', `Bearer ${subjectTeacherToken}`);

      expect(priyaAfterRes.status).toBe(403);
    });

    it('denies student from inviting subject teachers', async () => {
      const res = await request(app)
        .post(`/api/class-hub/sections/${secId}/faculty`)
        .set('Authorization', `Bearer ${studentToken}`)
        .send({ teacherId: subjectTeacherId });

      expect(res.status).toBe(403);
    });
  });

  describe('Class Hub Feed & Discussion', () => {
    it('allows class teacher to create pinned posts and student to comment', async () => {
      // Post creation
      const postRes = await request(app)
        .post(`/api/class-hub/sections/${secId}/posts`)
        .set('Authorization', `Bearer ${classTeacherToken}`)
        .send({
          title: 'IA-1 Midterm Topics',
          content: 'Units 1 and 2 will be tested next Monday.',
          isPinned: true,
        });

      expect(postRes.status).toBe(201);
      const postId = postRes.body.post.id;
      expect(postRes.body.post.isPinned).toBe(true);

      // Student comments on the post
      const commentRes = await request(app)
        .post(`/api/class-hub/posts/${postId}/comments`)
        .set('Authorization', `Bearer ${studentToken}`)
        .send({ content: 'Sir, will there be numerical problems from Unit 1?' });

      expect(commentRes.status).toBe(201);

      // View comments
      const getCommentsRes = await request(app)
        .get(`/api/class-hub/posts/${postId}/comments`)
        .set('Authorization', `Bearer ${studentToken}`);

      expect(getCommentsRes.status).toBe(200);
      expect(getCommentsRes.body.comments).toHaveLength(1);
      expect(getCommentsRes.body.comments[0].authorName).toBe('Aarav Sharma');
      expect(getCommentsRes.body.comments[0].content).toContain('numerical problems');
    });
  });

  describe('Subject Notes & Digital Study Resources', () => {
    beforeEach(async () => {
      // Materials are scoped to subjects actually offered to a class; the class teacher of BCA 4A may manage them.
      await db.insert(subjectOfferings).values({ id: randomUUID(), subjectId: subId, sectionId: secId, semesterId: semId, isActive: true });
    });

    it('allows teacher to upload study notes with unit numbers', async () => {
      const res = await request(app)
        .post(`/api/resources/subjects/${subId}`)
        .set('Authorization', `Bearer ${classTeacherToken}`)
        .send({
          title: 'Unit 1: Modern CSS Architectures',
          description: 'Grid, Flexbox, and subgrid specifications',
          resourceType: 'NOTES',
          unitNumber: 1,
          fileUrl: 'https://cdn.seshadripuram.ac.in/notes/unit1.pdf',
          fileName: 'unit1_css.pdf',
          fileSize: '2.1 MB',
          sectionId: secId,
        });

      expect(res.status).toBe(201);
      expect(res.body.resource.title).toBe('Unit 1: Modern CSS Architectures');
      expect(res.body.resource.unitNumber).toBe(1);
    });

    it('allows students and teachers to fetch and filter resources by unit', async () => {
      // Add Unit 1 and Unit 2 resources
      await request(app)
        .post(`/api/resources/subjects/${subId}`)
        .set('Authorization', `Bearer ${classTeacherToken}`)
        .send({
          title: 'Unit 1 Notes',
          resourceType: 'NOTES',
          unitNumber: 1,
          fileUrl: 'https://cdn.seshadripuram.ac.in/notes/u1.pdf',
          fileName: 'u1.pdf',
        });

      await request(app)
        .post(`/api/resources/subjects/${subId}`)
        .set('Authorization', `Bearer ${classTeacherToken}`)
        .send({
          title: 'Unit 2 Notes',
          resourceType: 'NOTES',
          unitNumber: 2,
          fileUrl: 'https://cdn.seshadripuram.ac.in/notes/u2.pdf',
          fileName: 'u2.pdf',
        });

      // Filter by unit 1
      const res = await request(app)
        .get(`/api/resources/subjects/${subId}?unit=1`)
        .set('Authorization', `Bearer ${studentToken}`);

      expect(res.status).toBe(200);
      expect(res.body.resources).toHaveLength(1);
      expect(res.body.resources[0].title).toBe('Unit 1 Notes');
      expect(res.body.resources[0].teacherName).toBe('Prof. Ramesh Kumar');
    });

    it('allows uploader or admin to delete a resource', async () => {
      const createRes = await request(app)
        .post(`/api/resources/subjects/${subId}`)
        .set('Authorization', `Bearer ${classTeacherToken}`)
        .send({
          title: 'Temporary Question Bank',
          resourceType: 'QUESTION_BANK',
          fileUrl: 'https://cdn.seshadripuram.ac.in/qb.pdf',
          fileName: 'qb.pdf',
        });

      const resourceId = createRes.body.resource.id;

      // Student attempt to delete must fail
      const stuDelRes = await request(app)
        .delete(`/api/resources/${resourceId}`)
        .set('Authorization', `Bearer ${studentToken}`);

      expect(stuDelRes.status).toBe(403);

      // Teacher uploader deletes
      const delRes = await request(app)
        .delete(`/api/resources/${resourceId}`)
        .set('Authorization', `Bearer ${classTeacherToken}`);

      expect(delRes.status).toBe(200);
    });
  });
});
