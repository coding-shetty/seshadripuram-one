import { Router } from 'express';
import { and, count, desc, eq } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { db } from '../db';
import {
  classGroupComments,
  classGroupMembers,
  classGroupPosts,
  enrollments,
  programs,
  sections,
  semesters,
  students,
  teachers,
  users,
} from '../db/schema';
import { requireAuthentication } from '../middleware/auth';
import type { AppRole } from '../services/tokenService';

export const classHubRouter = Router();

function getParam(param: unknown): string {
  return typeof param === 'string' ? param.trim() : '';
}

// Helper to resolve caller profile
async function getCallerProfile(userId: string, role: AppRole) {
  if (role === 'TEACHER') {
    const teacher = await db.select().from(teachers).where(eq(teachers.userId, userId)).get();
    return { teacherId: teacher?.id ?? null, studentId: null, teacherName: teacher?.fullName ?? null };
  }
  if (role === 'STUDENT') {
    const student = await db.select().from(students).where(eq(students.userId, userId)).get();
    return { teacherId: null, studentId: student?.id ?? null, studentName: student?.fullName ?? null };
  }
  return { teacherId: null, studentId: null, teacherName: null, studentName: null };
}

// Check membership in a class group
async function checkSectionAccess(sectionId: string, userId: string, role: AppRole) {
  if (role === 'ADMIN') {
    return { hasAccess: true, isClassTeacher: true, isSubjectTeacher: false, isStudent: false, isAdmin: true, canManageFaculty: true };
  }

  const section = await db.select().from(sections).where(eq(sections.id, sectionId)).get();
  if (!section) return { hasAccess: false, section: null, isClassTeacher: false, isSubjectTeacher: false, isStudent: false, isAdmin: false, canManageFaculty: false };

  if (role === 'TEACHER') {
    const teacher = await db.select().from(teachers).where(eq(teachers.userId, userId)).get();
    if (!teacher) return { hasAccess: false, section, isClassTeacher: false, isSubjectTeacher: false, isStudent: false, isAdmin: false, canManageFaculty: false };

    const isClassTeacher = section.classTeacherId === teacher.id;
    if (isClassTeacher) {
      return { hasAccess: true, isClassTeacher: true, isSubjectTeacher: false, isStudent: false, isAdmin: false, canManageFaculty: true, teacher };
    }

    const membership = await db.select().from(classGroupMembers).where(and(
      eq(classGroupMembers.sectionId, sectionId),
      eq(classGroupMembers.teacherId, teacher.id),
    )).get();

    if (membership) {
      return {
        hasAccess: true,
        isClassTeacher: membership.role === 'CLASS_TEACHER',
        isSubjectTeacher: membership.role === 'SUBJECT_TEACHER',
        isStudent: false,
        isAdmin: false,
        canManageFaculty: membership.role === 'CLASS_TEACHER',
        teacher,
      };
    }

    return { hasAccess: false, section, teacher, isClassTeacher: false, isSubjectTeacher: false, isStudent: false, isAdmin: false, canManageFaculty: false };
  }

  if (role === 'STUDENT') {
    const student = await db.select().from(students).where(eq(students.userId, userId)).get();
    if (!student) return { hasAccess: false, section, isClassTeacher: false, isSubjectTeacher: false, isStudent: false, isAdmin: false, canManageFaculty: false };

    const enrollment = await db.select().from(enrollments).where(and(
      eq(enrollments.studentId, student.id),
      eq(enrollments.sectionId, sectionId),
      eq(enrollments.status, 'ACTIVE'),
    )).get();

    if (enrollment) {
      return { hasAccess: true, isClassTeacher: false, isSubjectTeacher: false, isStudent: true, isAdmin: false, canManageFaculty: false, student };
    }

    return { hasAccess: false, section, student, isClassTeacher: false, isSubjectTeacher: false, isStudent: false, isAdmin: false, canManageFaculty: false };
  }

  return { hasAccess: false, section, isClassTeacher: false, isSubjectTeacher: false, isStudent: false, isAdmin: false, canManageFaculty: false };
}

// 1. My Classes
classHubRouter.get('/my-classes', requireAuthentication, async (req, res) => {
  const { sub: userId, role } = req.auth!;

  if (role === 'ADMIN') {
    const allSections = await db
      .select({
        id: sections.id,
        name: sections.name,
        capacity: sections.capacity,
        classTeacherId: sections.classTeacherId,
        programName: programs.name,
        semesterNumber: semesters.number,
      })
      .from(sections)
      .innerJoin(programs, eq(sections.programId, programs.id))
      .innerJoin(semesters, eq(sections.semesterId, semesters.id));

    return res.json({
      sections: allSections.map((s) => ({
        ...s,
        isClassTeacher: true,
        roleInGroup: 'ADMIN',
      })),
    });
  }

  if (role === 'TEACHER') {
    const teacher = await db.select().from(teachers).where(eq(teachers.userId, userId)).get();
    if (!teacher) return res.json({ sections: [] });

    // Sections where teacher is Class Teacher
    const ownedSections = await db
      .select({
        id: sections.id,
        name: sections.name,
        capacity: sections.capacity,
        classTeacherId: sections.classTeacherId,
        programName: programs.name,
        semesterNumber: semesters.number,
      })
      .from(sections)
      .innerJoin(programs, eq(sections.programId, programs.id))
      .innerJoin(semesters, eq(sections.semesterId, semesters.id))
      .where(eq(sections.classTeacherId, teacher.id));

    // Sections where teacher is member via classGroupMembers
    const memberRows = await db
      .select({
        id: sections.id,
        name: sections.name,
        capacity: sections.capacity,
        classTeacherId: sections.classTeacherId,
        programName: programs.name,
        semesterNumber: semesters.number,
        role: classGroupMembers.role,
      })
      .from(classGroupMembers)
      .innerJoin(sections, eq(classGroupMembers.sectionId, sections.id))
      .innerJoin(programs, eq(sections.programId, programs.id))
      .innerJoin(semesters, eq(sections.semesterId, semesters.id))
      .where(eq(classGroupMembers.teacherId, teacher.id));

    const sectionMap = new Map<string, any>();
    for (const s of ownedSections) {
      sectionMap.set(s.id, { ...s, isClassTeacher: true, roleInGroup: 'CLASS_TEACHER' });
    }
    for (const m of memberRows) {
      if (!sectionMap.has(m.id)) {
        sectionMap.set(m.id, {
          id: m.id,
          name: m.name,
          capacity: m.capacity,
          classTeacherId: m.classTeacherId,
          programName: m.programName,
          semesterNumber: m.semesterNumber,
          isClassTeacher: m.role === 'CLASS_TEACHER',
          roleInGroup: m.role,
        });
      }
    }

    return res.json({ sections: Array.from(sectionMap.values()) });
  }

  if (role === 'STUDENT') {
    const student = await db.select().from(students).where(eq(students.userId, userId)).get();
    if (!student) return res.json({ sections: [] });

    const activeEnrollment = await db
      .select({
        id: sections.id,
        name: sections.name,
        capacity: sections.capacity,
        classTeacherId: sections.classTeacherId,
        programName: programs.name,
        semesterNumber: semesters.number,
      })
      .from(enrollments)
      .innerJoin(sections, eq(enrollments.sectionId, sections.id))
      .innerJoin(programs, eq(sections.programId, programs.id))
      .innerJoin(semesters, eq(sections.semesterId, semesters.id))
      .where(and(eq(enrollments.studentId, student.id), eq(enrollments.status, 'ACTIVE')))
      .get();

    if (!activeEnrollment) return res.json({ sections: [] });

    let classTeacherName: string | null = null;
    if (activeEnrollment.classTeacherId) {
      const ct = await db.select().from(teachers).where(eq(teachers.id, activeEnrollment.classTeacherId)).get();
      classTeacherName = ct?.fullName ?? null;
    }

    return res.json({
      sections: [{
        ...activeEnrollment,
        isClassTeacher: false,
        roleInGroup: 'STUDENT',
        classTeacherName,
      }],
    });
  }

  return res.json({ sections: [] });
});

// 2. Class Hub Details for a Section
classHubRouter.get('/sections/:sectionId', requireAuthentication, async (req, res) => {
  const sectionId = getParam(req.params.sectionId);
  if (!sectionId) return res.status(400).json({ error: 'Section ID is required' });

  const access = await checkSectionAccess(sectionId, req.auth!.sub, req.auth!.role);
  if (!access.hasAccess) {
    return res.status(403).json({ error: 'You do not have access to this class group' });
  }

  const section = await db
    .select({
      id: sections.id,
      name: sections.name,
      capacity: sections.capacity,
      classTeacherId: sections.classTeacherId,
      programName: programs.name,
      semesterNumber: semesters.number,
    })
    .from(sections)
    .innerJoin(programs, eq(sections.programId, programs.id))
    .innerJoin(semesters, eq(sections.semesterId, semesters.id))
    .where(eq(sections.id, sectionId))
    .get();

  if (!section) return res.status(404).json({ error: 'Section not found' });

  // Class Teacher details
  let classTeacher: any = null;
  if (section.classTeacherId) {
    const ct = await db
      .select({
        id: teachers.id,
        fullName: teachers.fullName,
        contactEmail: teachers.contactEmail,
        department: teachers.department,
        designation: teachers.designation,
      })
      .from(teachers)
      .where(eq(teachers.id, section.classTeacherId))
      .get();
    classTeacher = ct ?? null;
  }

  // Invited Subject Teachers
  const invitedFaculty = await db
    .select({
      membershipId: classGroupMembers.id,
      teacherId: teachers.id,
      fullName: teachers.fullName,
      contactEmail: teachers.contactEmail,
      department: teachers.department,
      designation: teachers.designation,
      role: classGroupMembers.role,
      addedAt: classGroupMembers.addedAt,
    })
    .from(classGroupMembers)
    .innerJoin(teachers, eq(classGroupMembers.teacherId, teachers.id))
    .where(and(
      eq(classGroupMembers.sectionId, sectionId),
      eq(classGroupMembers.role, 'SUBJECT_TEACHER'),
    ));

  // Enrolled Students
  const enrolledStudentRows = await db
    .select({
      id: students.id,
      studentId: students.studentId,
      fullName: students.fullName,
      contactEmail: students.contactEmail,
    })
    .from(enrollments)
    .innerJoin(students, eq(enrollments.studentId, students.id))
    .where(and(eq(enrollments.sectionId, sectionId), eq(enrollments.status, 'ACTIVE')));

  return res.json({
    section,
    classTeacher,
    invitedFaculty,
    studentCount: enrolledStudentRows.length,
    students: enrolledStudentRows,
    currentUserRole: access.isAdmin
      ? 'ADMIN'
      : access.isClassTeacher
        ? 'CLASS_TEACHER'
        : access.isSubjectTeacher
          ? 'SUBJECT_TEACHER'
          : 'STUDENT',
    canManageFaculty: access.canManageFaculty,
  });
});

// 3. Available Faculty to Invite
classHubRouter.get('/sections/:sectionId/available-faculty', requireAuthentication, async (req, res) => {
  const sectionId = getParam(req.params.sectionId);
  if (!sectionId) return res.status(400).json({ error: 'Section ID is required' });

  const access = await checkSectionAccess(sectionId, req.auth!.sub, req.auth!.role);
  if (!access.canManageFaculty) {
    return res.status(403).json({ error: 'Only the Class Teacher or Admin can invite faculty' });
  }

  const section = await db.select().from(sections).where(eq(sections.id, sectionId)).get();
  if (!section) return res.status(404).json({ error: 'Section not found' });

  // Get current members
  const existingMembers = await db
    .select({ teacherId: classGroupMembers.teacherId })
    .from(classGroupMembers)
    .where(eq(classGroupMembers.sectionId, sectionId));

  const excludedIds = new Set(existingMembers.map((m) => m.teacherId));
  if (section.classTeacherId) excludedIds.add(section.classTeacherId);

  const allFaculty = await db
    .select({
      id: teachers.id,
      fullName: teachers.fullName,
      employeeId: teachers.employeeId,
      contactEmail: teachers.contactEmail,
      department: teachers.department,
      designation: teachers.designation,
    })
    .from(teachers)
    .where(eq(teachers.isActive, true));

  const available = allFaculty.filter((f) => !excludedIds.has(f.id));
  return res.json({ faculty: available });
});

// 4. Invite Subject Teacher
const inviteFacultySchema = z.object({
  teacherId: z.string().trim().min(1, 'Teacher ID is required'),
});

classHubRouter.post('/sections/:sectionId/faculty', requireAuthentication, async (req, res) => {
  const sectionId = getParam(req.params.sectionId);
  if (!sectionId) return res.status(400).json({ error: 'Section ID is required' });

  const access = await checkSectionAccess(sectionId, req.auth!.sub, req.auth!.role);
  if (!access.canManageFaculty) {
    return res.status(403).json({ error: 'Only the Class Teacher or Admin can invite subject teachers to this group' });
  }

  const parseResult = inviteFacultySchema.safeParse(req.body);
  if (!parseResult.success) {
    return res.status(400).json({ error: parseResult.error.issues[0]?.message ?? 'Invalid request' });
  }
  const { teacherId } = parseResult.data;

  const targetTeacher = await db.select().from(teachers).where(eq(teachers.id, teacherId)).get();
  if (!targetTeacher) return res.status(404).json({ error: 'Teacher not found' });

  const existing = await db
    .select()
    .from(classGroupMembers)
    .where(and(eq(classGroupMembers.sectionId, sectionId), eq(classGroupMembers.teacherId, teacherId)))
    .get();

  if (existing) {
    return res.status(409).json({ error: 'Faculty member is already part of this class group' });
  }

  const callerProfile = await getCallerProfile(req.auth!.sub, req.auth!.role);

  const membershipId = randomUUID();
  await db.insert(classGroupMembers).values({
    id: membershipId,
    sectionId,
    teacherId,
    role: 'SUBJECT_TEACHER',
    addedByTeacherId: callerProfile.teacherId ?? null,
  });

  return res.status(201).json({
    message: `${targetTeacher.fullName} has been added to the class group`,
    member: {
      membershipId,
      teacherId,
      fullName: targetTeacher.fullName,
      contactEmail: targetTeacher.contactEmail,
      role: 'SUBJECT_TEACHER',
    },
  });
});

// 5. Remove Subject Teacher
classHubRouter.delete('/sections/:sectionId/faculty/:teacherId', requireAuthentication, async (req, res) => {
  const sectionId = getParam(req.params.sectionId);
  const teacherId = getParam(req.params.teacherId);
  if (!sectionId || !teacherId) return res.status(400).json({ error: 'Section ID and Teacher ID are required' });

  const access = await checkSectionAccess(sectionId, req.auth!.sub, req.auth!.role);
  if (!access.canManageFaculty) {
    return res.status(403).json({ error: 'Only the Class Teacher or Admin can remove faculty from this group' });
  }

  const section = await db.select().from(sections).where(eq(sections.id, sectionId)).get();
  if (section?.classTeacherId === teacherId) {
    return res.status(400).json({ error: 'Cannot remove the primary Class Teacher from the group' });
  }

  const existing = await db
    .select()
    .from(classGroupMembers)
    .where(and(eq(classGroupMembers.sectionId, sectionId), eq(classGroupMembers.teacherId, teacherId)))
    .get();

  if (!existing) {
    return res.status(404).json({ error: 'Faculty member is not a member of this class group' });
  }

  await db.delete(classGroupMembers).where(eq(classGroupMembers.id, existing.id));

  return res.json({ message: 'Faculty member removed from class group successfully' });
});

// 6. Posts List
classHubRouter.get('/sections/:sectionId/posts', requireAuthentication, async (req, res) => {
  const sectionId = getParam(req.params.sectionId);
  if (!sectionId) return res.status(400).json({ error: 'Section ID is required' });

  const access = await checkSectionAccess(sectionId, req.auth!.sub, req.auth!.role);
  if (!access.hasAccess) {
    return res.status(403).json({ error: 'You do not have access to this class group feed' });
  }

  const posts = await db
    .select({
      id: classGroupPosts.id,
      sectionId: classGroupPosts.sectionId,
      authorUserId: classGroupPosts.authorUserId,
      title: classGroupPosts.title,
      content: classGroupPosts.content,
      attachmentUrl: classGroupPosts.attachmentUrl,
      isPinned: classGroupPosts.isPinned,
      createdAt: classGroupPosts.createdAt,
    })
    .from(classGroupPosts)
    .where(eq(classGroupPosts.sectionId, sectionId))
    .orderBy(desc(classGroupPosts.isPinned), desc(classGroupPosts.createdAt));

  // Enrich posts with author name and comment counts
  const enriched = await Promise.all(
    posts.map(async (p) => {
      const authorUser = await db.select().from(users).where(eq(users.id, p.authorUserId)).get();
      let authorName = 'User';
      let authorRole = authorUser?.role ?? 'MEMBER';

      if (authorUser?.role === 'TEACHER') {
        const t = await db.select().from(teachers).where(eq(teachers.userId, p.authorUserId)).get();
        if (t) authorName = t.fullName;
      } else if (authorUser?.role === 'STUDENT') {
        const s = await db.select().from(students).where(eq(students.userId, p.authorUserId)).get();
        if (s) authorName = s.fullName;
      } else if (authorUser?.role === 'ADMIN') {
        authorName = 'College Administrator';
      }

      const commentCountResult = await db
        .select({ count: count() })
        .from(classGroupComments)
        .where(eq(classGroupComments.postId, p.id));

      return {
        ...p,
        authorName,
        authorRole,
        commentCount: commentCountResult[0]?.count ?? 0,
      };
    })
  );

  return res.json({ posts: enriched });
});

// 7. Create Post
const createPostSchema = z.object({
  title: z.string().trim().min(2, 'Title is required'),
  content: z.string().trim().min(3, 'Content is required'),
  attachmentUrl: z.string().trim().optional(),
  isPinned: z.boolean().optional(),
});

classHubRouter.post('/sections/:sectionId/posts', requireAuthentication, async (req, res) => {
  const sectionId = getParam(req.params.sectionId);
  if (!sectionId) return res.status(400).json({ error: 'Section ID is required' });

  const access = await checkSectionAccess(sectionId, req.auth!.sub, req.auth!.role);
  if (!access.hasAccess) {
    return res.status(403).json({ error: 'You do not have permission to post in this class group' });
  }

  const parseResult = createPostSchema.safeParse(req.body);
  if (!parseResult.success) {
    return res.status(400).json({ error: parseResult.error.issues[0]?.message ?? 'Invalid input' });
  }
  const { title, content, attachmentUrl, isPinned } = parseResult.data;

  // Only Class Teacher or Admin can pin posts
  const pinStatus = (isPinned && (access.isClassTeacher || access.isAdmin)) ? true : false;

  const postId = randomUUID();
  await db.insert(classGroupPosts).values({
    id: postId,
    sectionId,
    authorUserId: req.auth!.sub,
    title,
    content,
    attachmentUrl: attachmentUrl ?? null,
    isPinned: pinStatus,
  });

  return res.status(201).json({
    message: 'Post created successfully',
    post: {
      id: postId,
      sectionId,
      authorUserId: req.auth!.sub,
      title,
      content,
      attachmentUrl: attachmentUrl ?? null,
      isPinned: pinStatus,
      createdAt: new Date().toISOString(),
    },
  });
});

// 8. Comments for Post
classHubRouter.get('/posts/:postId/comments', requireAuthentication, async (req, res) => {
  const postId = getParam(req.params.postId);
  if (!postId) return res.status(400).json({ error: 'Post ID is required' });

  const post = await db.select().from(classGroupPosts).where(eq(classGroupPosts.id, postId)).get();
  if (!post) return res.status(404).json({ error: 'Post not found' });

  const access = await checkSectionAccess(post.sectionId, req.auth!.sub, req.auth!.role);
  if (!access.hasAccess) {
    return res.status(403).json({ error: 'You do not have access to this discussion' });
  }

  const comments = await db
    .select({
      id: classGroupComments.id,
      postId: classGroupComments.postId,
      authorUserId: classGroupComments.authorUserId,
      content: classGroupComments.content,
      createdAt: classGroupComments.createdAt,
    })
    .from(classGroupComments)
    .where(eq(classGroupComments.postId, postId))
    .orderBy(classGroupComments.createdAt);

  const enrichedComments = await Promise.all(
    comments.map(async (c) => {
      const authorUser = await db.select().from(users).where(eq(users.id, c.authorUserId)).get();
      let authorName = 'User';
      let authorRole = authorUser?.role ?? 'MEMBER';

      if (authorUser?.role === 'TEACHER') {
        const t = await db.select().from(teachers).where(eq(teachers.userId, c.authorUserId)).get();
        if (t) authorName = t.fullName;
      } else if (authorUser?.role === 'STUDENT') {
        const s = await db.select().from(students).where(eq(students.userId, c.authorUserId)).get();
        if (s) authorName = s.fullName;
      } else if (authorUser?.role === 'ADMIN') {
        authorName = 'College Administrator';
      }

      return {
        ...c,
        authorName,
        authorRole,
      };
    })
  );

  return res.json({ comments: enrichedComments });
});

// 9. Add Comment
const createCommentSchema = z.object({
  content: z.string().trim().min(1, 'Comment text is required'),
});

classHubRouter.post('/posts/:postId/comments', requireAuthentication, async (req, res) => {
  const postId = getParam(req.params.postId);
  if (!postId) return res.status(400).json({ error: 'Post ID is required' });

  const post = await db.select().from(classGroupPosts).where(eq(classGroupPosts.id, postId)).get();
  if (!post) return res.status(404).json({ error: 'Post not found' });

  const access = await checkSectionAccess(post.sectionId, req.auth!.sub, req.auth!.role);
  if (!access.hasAccess) {
    return res.status(403).json({ error: 'You do not have access to comment on this post' });
  }

  const parseResult = createCommentSchema.safeParse(req.body);
  if (!parseResult.success) {
    return res.status(400).json({ error: parseResult.error.issues[0]?.message ?? 'Invalid comment' });
  }
  const { content } = parseResult.data;

  const commentId = randomUUID();
  await db.insert(classGroupComments).values({
    id: commentId,
    postId,
    authorUserId: req.auth!.sub,
    content,
  });

  return res.status(201).json({
    message: 'Comment posted',
    comment: {
      id: commentId,
      postId,
      authorUserId: req.auth!.sub,
      content,
      createdAt: new Date().toISOString(),
    },
  });
});
