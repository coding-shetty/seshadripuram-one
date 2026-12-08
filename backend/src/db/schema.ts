import { index, integer, real, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";

export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  role: text("role").notNull(), // 'STUDENT' | 'TEACHER' | 'ADMIN'
  passwordHash: text("password_hash"),
  accountStatus: text("account_status").notNull().default("PRE_PROVISIONED"),
  // Legacy login identifier (student/employee ID), NOT a college ID.
  institutionId: text("institution_id"),
  collegeId: text("college_id").references(() => institutions.id),
  contactEmail: text("contact_email"),
  isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
  createdAt: text("created_at").default(sql`CURRENT_TIMESTAMP`),
  updatedAt: text("updated_at").default(sql`CURRENT_TIMESTAMP`),
}, (table) => [
  uniqueIndex("users_institution_id_unique").on(table.institutionId),
  index("users_college_idx").on(table.collegeId),
  // One email can belong to only one account (case-insensitive).
  uniqueIndex("users_contact_email_unique").on(sql`lower(${table.contactEmail})`),
]);

export const students = sqliteTable("students", {
  id: text("id").primaryKey(),
  userId: text("user_id").references(() => users.id).unique(),
  studentId: text("student_id").notNull().unique(),
  fullName: text("full_name").notNull(),
  contactEmail: text("contact_email").notNull(),
  isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
});

export const teachers = sqliteTable("teachers", {
  id: text("id").primaryKey(),
  userId: text("user_id").references(() => users.id).unique(),
  employeeId: text("employee_id").notNull().unique(),
  fullName: text("full_name").notNull(),
  contactEmail: text("contact_email").notNull(),
  department: text("department"),
  designation: text("designation"),
  isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
});

export const auditLogs = sqliteTable("audit_logs", {
  id: text("id").primaryKey(),
  action: text("action").notNull(),
  collegeId: text("college_id").references(() => institutions.id),
  details: text("details"),
  timestamp: text("timestamp").default(sql`CURRENT_TIMESTAMP`),
}, (table) => [
  index("audit_logs_college_idx").on(table.collegeId),
  index("audit_logs_action_idx").on(table.action),
  index("audit_logs_timestamp_idx").on(table.timestamp),
]);

export const otpSessions = sqliteTable("otp_sessions", {
  institutionId: text("institution_id").primaryKey(),
  otpHash: text("otp_hash").notNull(),
  expiresAt: integer("expires_at").notNull(),
  attempts: integer("attempts").notNull().default(0),
  // Self sign-up: the personal email the code was sent to, bound on success.
  pendingEmail: text("pending_email"),
});

export const activationGrants = sqliteTable("activation_grants", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => users.id),
  tokenHash: text("token_hash").notNull().unique(),
  expiresAt: integer("expires_at").notNull(),
  usedAt: integer("used_at"),
  createdAt: text("created_at").default(sql`CURRENT_TIMESTAMP`),
}, (table) => [
  index("activation_grants_user_id_idx").on(table.userId),
  index("activation_grants_expires_at_idx").on(table.expiresAt),
]);

export const authSessions = sqliteTable("auth_sessions", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => users.id),
  familyId: text("family_id"),
  refreshTokenHash: text("refresh_token_hash").notNull().unique(),
  expiresAt: integer("expires_at").notNull(),
  revokedAt: integer("revoked_at"),
  createdAt: text("created_at").default(sql`CURRENT_TIMESTAMP`),
}, (table) => [
  index("auth_sessions_user_id_idx").on(table.userId),
  index("auth_sessions_family_id_idx").on(table.familyId),
  index("auth_sessions_expires_at_idx").on(table.expiresAt),
  index("auth_sessions_revoked_at_idx").on(table.revokedAt),
]);


export const institutions = sqliteTable('institutions', {
  id: text('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  city: text('city'),
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
  createdAt: text('created_at').default(sql`CURRENT_TIMESTAMP`),
  updatedAt: text('updated_at').default(sql`CURRENT_TIMESTAMP`),
});

export const departments = sqliteTable('departments', {
  id: text('id').primaryKey(),
  institutionId: text('institution_id').notNull().references(() => institutions.id),
  code: text('code').notNull(),
  name: text('name').notNull(),
  hodTeacherId: text('hod_teacher_id').references(() => teachers.id),
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
  createdAt: text('created_at').default(sql`CURRENT_TIMESTAMP`),
}, (table) => [
  uniqueIndex('departments_institution_code_unique').on(table.institutionId, table.code),
  index('departments_institution_idx').on(table.institutionId),
]);

export const programs = sqliteTable('programs', {
  id: text('id').primaryKey(),
  departmentId: text('department_id').notNull().references(() => departments.id),
  code: text('code').notNull(),
  name: text('name').notNull(),
  level: text('level').notNull(), // UG | PG
  durationSemesters: integer('duration_semesters').notNull(),
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
  createdAt: text('created_at').default(sql`CURRENT_TIMESTAMP`),
}, (table) => [
  uniqueIndex('programs_department_code_unique').on(table.departmentId, table.code),
  index('programs_department_idx').on(table.departmentId),
]);

export const academicYears = sqliteTable('academic_years', {
  id: text('id').primaryKey(),
  institutionId: text('institution_id').notNull().references(() => institutions.id),
  label: text('label').notNull(),
  startDate: text('start_date').notNull(),
  endDate: text('end_date').notNull(),
  isCurrent: integer('is_current', { mode: 'boolean' }).notNull().default(false),
  createdAt: text('created_at').default(sql`CURRENT_TIMESTAMP`),
}, (table) => [
  uniqueIndex('academic_years_institution_label_unique').on(table.institutionId, table.label),
  index('academic_years_institution_idx').on(table.institutionId),
]);

export const semesters = sqliteTable('semesters', {
  id: text('id').primaryKey(),
  academicYearId: text('academic_year_id').notNull().references(() => academicYears.id),
  number: integer('number').notNull(),
  label: text('label').notNull(),
  isCurrent: integer('is_current', { mode: 'boolean' }).notNull().default(false),
}, (table) => [
  uniqueIndex('semesters_academic_year_number_unique').on(table.academicYearId, table.number),
  index('semesters_academic_year_idx').on(table.academicYearId),
]);

export const sections = sqliteTable('sections', {
  id: text('id').primaryKey(),
  programId: text('program_id').notNull().references(() => programs.id),
  academicYearId: text('academic_year_id').notNull().references(() => academicYears.id),
  semesterId: text('semester_id').notNull().references(() => semesters.id),
  name: text('name').notNull(),
  capacity: integer('capacity'),
  room: text('room'),
  floor: text('floor'),
  classTeacherId: text('class_teacher_id').references(() => teachers.id),
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
}, (table) => [
  uniqueIndex('sections_program_year_semester_name_unique').on(table.programId, table.academicYearId, table.semesterId, table.name),
  index('sections_program_idx').on(table.programId),
  index('sections_semester_idx').on(table.semesterId),
  index('sections_class_teacher_idx').on(table.classTeacherId),
]);

export const subjects = sqliteTable('subjects', {
  id: text('id').primaryKey(),
  departmentId: text('department_id').notNull().references(() => departments.id),
  code: text('code').notNull(),
  name: text('name').notNull(),
  credits: integer('credits'),
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
}, (table) => [
  uniqueIndex('subjects_department_code_unique').on(table.departmentId, table.code),
  index('subjects_department_idx').on(table.departmentId),
]);

export const subjectOfferings = sqliteTable('subject_offerings', {
  id: text('id').primaryKey(),
  subjectId: text('subject_id').notNull().references(() => subjects.id),
  sectionId: text('section_id').notNull().references(() => sections.id),
  semesterId: text('semester_id').notNull().references(() => semesters.id),
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
}, (table) => [
  uniqueIndex('subject_offerings_subject_section_semester_unique').on(table.subjectId, table.sectionId, table.semesterId),
  index('subject_offerings_section_idx').on(table.sectionId),
  index('subject_offerings_semester_idx').on(table.semesterId),
]);

export const enrollments = sqliteTable('enrollments', {
  id: text('id').primaryKey(),
  studentId: text('student_id').notNull().references(() => students.id),
  sectionId: text('section_id').notNull().references(() => sections.id),
  academicYearId: text('academic_year_id').notNull().references(() => academicYears.id),
  semesterId: text('semester_id').notNull().references(() => semesters.id),
  status: text('status').notNull().default('ACTIVE'), // ACTIVE | COMPLETED | TRANSFERRED | WITHDRAWN
  // True when the section was inferred during import and an admin should confirm it.
  needsReview: integer('needs_review', { mode: 'boolean' }).notNull().default(false),
  enrolledAt: text('enrolled_at').default(sql`CURRENT_TIMESTAMP`),
}, (table) => [
  uniqueIndex('enrollments_student_section_semester_unique').on(table.studentId, table.sectionId, table.semesterId),
  index('enrollments_student_idx').on(table.studentId),
  index('enrollments_section_idx').on(table.sectionId),
]);

export const teachingAssignments = sqliteTable('teaching_assignments', {
  id: text('id').primaryKey(),
  teacherId: text('teacher_id').notNull().references(() => teachers.id),
  subjectOfferingId: text('subject_offering_id').notNull().references(() => subjectOfferings.id),
  assignmentRole: text('assignment_role').notNull().default('PRIMARY'), // PRIMARY | ASSISTANT
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
  assignedAt: text('assigned_at').default(sql`CURRENT_TIMESTAMP`),
}, (table) => [
  uniqueIndex('teaching_assignments_teacher_offering_unique').on(table.teacherId, table.subjectOfferingId),
  index('teaching_assignments_teacher_idx').on(table.teacherId),
  index('teaching_assignments_offering_idx').on(table.subjectOfferingId),
]);


export const importJobs = sqliteTable('import_jobs', {
  id: text('id').primaryKey(),
  actorUserId: text('actor_user_id').notNull().references(() => users.id),
  collegeId: text('college_id').references(() => institutions.id),
  entity: text('entity').notNull(),
  status: text('status').notNull().default('PREVIEWED'), // PREVIEWED | COMMITTED | FAILED
  totalRows: integer('total_rows').notNull(),
  validRows: integer('valid_rows').notNull(),
  invalidRows: integer('invalid_rows').notNull(),
  errorsJson: text('errors_json').notNull(),
  payloadJson: text('payload_json'),
  purgedAt: text('purged_at'),
  createdAt: text('created_at').default(sql`CURRENT_TIMESTAMP`),
}, (table) => [
  index('import_jobs_actor_idx').on(table.actorUserId),
  index('import_jobs_created_idx').on(table.createdAt),
  index('import_jobs_college_idx').on(table.collegeId),
  index('import_jobs_status_idx').on(table.status),
]);


export const announcements = sqliteTable('announcements', {
  id: text('id').primaryKey(),
  institutionId: text('institution_id').references(() => institutions.id),
  departmentId: text('department_id').references(() => departments.id),
  sectionId: text('section_id').references(() => sections.id),
  title: text('title').notNull(),
  body: text('body').notNull(),
  category: text('category').notNull().default('GENERAL'),
  audienceRole: text('audience_role'),
  publishedAt: text('published_at').notNull(),
  isPublished: integer('is_published', { mode: 'boolean' }).notNull().default(false),
  createdByUserId: text('created_by_user_id').references(() => users.id),
}, (table) => [
  index('announcements_published_idx').on(table.isPublished, table.publishedAt),
  index('announcements_audience_role_idx').on(table.audienceRole),
  index('announcements_institution_idx').on(table.institutionId),
  index('announcements_department_idx').on(table.departmentId),
  index('announcements_section_idx').on(table.sectionId),
]);

export const timetableEntries = sqliteTable('timetable_entries', {
  id: text('id').primaryKey(),
  institutionId: text('institution_id').references(() => institutions.id),
  sectionId: text('section_id').references(() => sections.id),
  teacherId: text('teacher_id').references(() => teachers.id),
  dayOfWeek: integer('day_of_week').notNull(),
  startTime: text('start_time').notNull(),
  endTime: text('end_time').notNull(),
  subject: text('subject').notNull(),
  teacherName: text('teacher_name').notNull(),
  room: text('room').notNull(),
  sectionName: text('section_name'),
  isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
}, (table) => [
  index('timetable_day_idx').on(table.dayOfWeek, table.startTime),
  index('timetable_section_idx').on(table.sectionName),
  index('timetable_institution_idx').on(table.institutionId),
  index('timetable_section_id_idx').on(table.sectionId),
  index('timetable_teacher_id_idx').on(table.teacherId),
]);

export const attendanceRecords = sqliteTable('attendance_records', {
  id: text('id').primaryKey(),
  institutionId: text('institution_id').references(() => institutions.id),
  sectionId: text('section_id').notNull().references(() => sections.id),
  subjectId: text('subject_id').references(() => subjects.id),
  teacherId: text('teacher_id').references(() => teachers.id),
  date: text('date').notNull(),
  period: integer('period').notNull().default(1),
  studentId: text('student_id').notNull().references(() => students.id),
  status: text('status').notNull(), // 'PRESENT' | 'ABSENT' | 'LATE' | 'EXCUSED'
  remarks: text('remarks'),
  recordedByUserId: text('recorded_by_user_id').references(() => users.id),
  createdAt: text('created_at').default(sql`CURRENT_TIMESTAMP`),
  updatedAt: text('updated_at').default(sql`CURRENT_TIMESTAMP`),
}, (table) => [
  uniqueIndex('attendance_unique_entry_idx').on(table.sectionId, table.date, table.period, table.studentId),
  index('attendance_student_idx').on(table.studentId, table.date),
  index('attendance_section_idx').on(table.sectionId, table.date),
  index('attendance_subject_idx').on(table.subjectId),
]);

export const assessments = sqliteTable('assessments', {
  id: text('id').primaryKey(),
  institutionId: text('institution_id').references(() => institutions.id),
  sectionId: text('section_id').notNull().references(() => sections.id),
  subjectId: text('subject_id').notNull().references(() => subjects.id),
  title: text('title').notNull(),
  assessmentType: text('assessment_type').notNull(), // 'IA1' | 'IA2' | 'IA3' | 'ASSIGNMENT' | 'LAB' | 'SEMESTER_EXAM'
  maxMarks: real('max_marks').notNull(),
  weightage: integer('weightage').notNull().default(100),
  date: text('date').notNull(),
  description: text('description'),
  dueDate: text('due_date'), // 'YYYY-MM-DD', used by ASSIGNMENT
  createdById: text('created_by_id').references(() => users.id),
  createdAt: text('created_at').default(sql`CURRENT_TIMESTAMP`),
  updatedAt: text('updated_at').default(sql`CURRENT_TIMESTAMP`),
}, (table) => [
  uniqueIndex('assessments_section_subject_title_unique').on(table.sectionId, table.subjectId, table.title),
  index('assessments_section_idx').on(table.sectionId),
  index('assessments_subject_idx').on(table.subjectId),
  index('assessments_institution_idx').on(table.institutionId),
]);

export const studentMarks = sqliteTable('student_marks', {
  id: text('id').primaryKey(),
  assessmentId: text('assessment_id').notNull().references(() => assessments.id),
  studentId: text('student_id').notNull().references(() => students.id),
  marksObtained: real('marks_obtained'),
  status: text('status').notNull().default('PRESENT'), // 'PRESENT' | 'ABSENT' | 'EXEMPTED'
  remarks: text('remarks'),
  gradedByUserId: text('graded_by_user_id').references(() => users.id),
  createdAt: text('created_at').default(sql`CURRENT_TIMESTAMP`),
  updatedAt: text('updated_at').default(sql`CURRENT_TIMESTAMP`),
}, (table) => [
  uniqueIndex('student_marks_assessment_student_unique').on(table.assessmentId, table.studentId),
  index('student_marks_student_idx').on(table.studentId),
  index('student_marks_assessment_idx').on(table.assessmentId),
]);

export const leaveRequests = sqliteTable('leave_requests', {
  id: text('id').primaryKey(),
  institutionId: text('institution_id').references(() => institutions.id),
  studentId: text('student_id').notNull().references(() => students.id),
  leaveType: text('leave_type').notNull(), // 'MEDICAL' | 'ON_DUTY_SPORTS' | 'ON_DUTY_CULTURAL' | 'ON_DUTY_ACADEMIC' | 'PERSONAL'
  startDate: text('start_date').notNull(), // 'YYYY-MM-DD'
  endDate: text('end_date').notNull(), // 'YYYY-MM-DD'
  reason: text('reason').notNull(),
  documentUrl: text('document_url'),
  status: text('status').notNull().default('PENDING'), // 'PENDING' | 'APPROVED' | 'REJECTED'
  reviewedByTeacherId: text('reviewed_by_teacher_id').references(() => teachers.id),
  reviewRemarks: text('review_remarks'),
  reviewedAt: text('reviewed_at'),
  createdAt: text('created_at').default(sql`CURRENT_TIMESTAMP`),
  updatedAt: text('updated_at').default(sql`CURRENT_TIMESTAMP`),
}, (table) => [
  index('leave_requests_student_idx').on(table.studentId),
  index('leave_requests_status_idx').on(table.status),
  index('leave_requests_institution_idx').on(table.institutionId),
  index('leave_requests_dates_idx').on(table.startDate, table.endDate),
]);

export const classGroupMembers = sqliteTable('class_group_members', {
  id: text('id').primaryKey(),
  sectionId: text('section_id').notNull().references(() => sections.id),
  teacherId: text('teacher_id').notNull().references(() => teachers.id),
  role: text('role').notNull().default('SUBJECT_TEACHER'), // 'CLASS_TEACHER' | 'SUBJECT_TEACHER'
  addedByTeacherId: text('added_by_teacher_id').references(() => teachers.id),
  addedAt: text('added_at').default(sql`CURRENT_TIMESTAMP`),
}, (table) => [
  uniqueIndex('class_group_members_section_teacher_unique').on(table.sectionId, table.teacherId),
  index('class_group_members_section_idx').on(table.sectionId),
  index('class_group_members_teacher_idx').on(table.teacherId),
]);

export const classGroupPosts = sqliteTable('class_group_posts', {
  id: text('id').primaryKey(),
  sectionId: text('section_id').notNull().references(() => sections.id),
  authorUserId: text('author_user_id').notNull().references(() => users.id),
  title: text('title').notNull(),
  content: text('content').notNull(),
  attachmentUrl: text('attachment_url'),
  isPinned: integer('is_pinned', { mode: 'boolean' }).notNull().default(false),
  createdAt: text('created_at').default(sql`CURRENT_TIMESTAMP`),
  updatedAt: text('updated_at').default(sql`CURRENT_TIMESTAMP`),
}, (table) => [
  index('class_group_posts_section_idx').on(table.sectionId),
  index('class_group_posts_author_idx').on(table.authorUserId),
  index('class_group_posts_pinned_idx').on(table.sectionId, table.isPinned),
]);

export const classGroupComments = sqliteTable('class_group_comments', {
  id: text('id').primaryKey(),
  postId: text('post_id').notNull().references(() => classGroupPosts.id),
  authorUserId: text('author_user_id').notNull().references(() => users.id),
  content: text('content').notNull(),
  createdAt: text('created_at').default(sql`CURRENT_TIMESTAMP`),
}, (table) => [
  index('class_group_comments_post_idx').on(table.postId),
  index('class_group_comments_author_idx').on(table.authorUserId),
]);

export const subjectResources = sqliteTable('subject_resources', {
  id: text('id').primaryKey(),
  institutionId: text('institution_id').references(() => institutions.id),
  subjectId: text('subject_id').notNull().references(() => subjects.id),
  sectionId: text('section_id').references(() => sections.id),
  uploadedByTeacherId: text('uploaded_by_teacher_id').notNull().references(() => teachers.id),
  title: text('title').notNull(),
  description: text('description'),
  resourceType: text('resource_type').notNull(), // 'NOTES' | 'SYLLABUS' | 'QUESTION_BANK' | 'SLIDES' | 'OTHER'
  unitNumber: integer('unit_number'),
  fileUrl: text('file_url').notNull(),
  fileName: text('file_name').notNull(),
  fileSize: text('file_size'),
  createdAt: text('created_at').default(sql`CURRENT_TIMESTAMP`),
  updatedAt: text('updated_at').default(sql`CURRENT_TIMESTAMP`),
}, (table) => [
  index('subject_resources_subject_idx').on(table.subjectId),
  index('subject_resources_section_idx').on(table.sectionId),
  index('subject_resources_type_idx').on(table.resourceType),
  index('subject_resources_unit_idx').on(table.subjectId, table.unitNumber),
]);

// Shared durable auth throttling: no paid Redis service is required.
export const rateLimitBuckets = sqliteTable('rate_limit_buckets', {
  key: text('key').primaryKey(),
  hits: integer('hits').notNull(),
  resetAt: integer('reset_at').notNull(),
}, (table) => [index('rate_limit_reset_idx').on(table.resetAt)]);
