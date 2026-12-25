import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:seshadripuram_one/core/theme/app_theme.dart';
import 'package:seshadripuram_one/features/academic/domain/academic_models.dart';
import 'package:seshadripuram_one/features/academic/presentation/academic_providers.dart';
import 'package:seshadripuram_one/features/academic/presentation/class_hub_screen.dart';
import 'package:seshadripuram_one/features/auth/domain/app_user.dart';
import 'package:seshadripuram_one/features/auth/domain/user_role.dart';
import 'package:seshadripuram_one/features/auth/presentation/auth_providers.dart';

import 'helpers/real_fonts.dart';

void main() {
  setUpAll(loadRealFonts);

  testWidgets('ClassHubScreen renders class groups, posts, and details accurately', (tester) async {
    const sampleSection = ClassSectionItem(
      id: 'sec-bca-4a',
      name: '4A',
      programName: 'Bachelor of Computer Applications',
      semesterNumber: 4,
      classTeacherId: 'tea-1',
      isClassTeacher: true,
      roleInGroup: 'CLASS_TEACHER',
      classTeacherName: 'Prof. Ramesh Kumar',
    );

    const sampleDetails = ClassHubDetails(
      section: sampleSection,
      classTeacher: ClassTeacherInfo(
        id: 'tea-1',
        fullName: 'Prof. Ramesh Kumar',
        contactEmail: 'ramesh.kumar@spm.edu',
        department: 'Computer Science',
        designation: 'Assistant Professor',
      ),
      invitedFaculty: [
        InvitedFacultyMember(
          membershipId: 'mem-1',
          teacherId: 'tea-2',
          fullName: 'Dr. Priya Rao',
          contactEmail: 'priya.rao@spm.edu',
          department: 'Computer Science',
          designation: 'Associate Professor',
          role: 'SUBJECT_TEACHER',
          addedAt: '2026-10-06T10:00:00Z',
        ),
      ],
      studentCount: 1,
      students: [
        EnrolledStudentInfo(
          id: 'stu-1',
          studentId: 'R22BC101',
          fullName: 'Aarav Sharma',
          contactEmail: 'aarav.sharma@spm.edu',
        ),
      ],
      currentUserRole: 'CLASS_TEACHER',
      canManageFaculty: true,
    );

    const samplePosts = [
      ClassPostItem(
        id: 'post-1',
        sectionId: 'sec-bca-4a',
        authorUserId: 'usr-teacher-1',
        authorName: 'Prof. Ramesh Kumar',
        authorRole: 'CLASS_TEACHER',
        title: 'Welcome to BCA 4A Class Hub',
        content: 'Official discussion group for BCA Section 4A. Important announcements will be pinned here.',
        isPinned: true,
        commentCount: 2,
        createdAt: '2026-10-06T09:00:00Z',
      ),
    ];

    const currentUser = AppUser(
      id: 'usr-teacher-1',
      name: 'Prof. Ramesh Kumar',
      role: UserRole.teacher,
      institutionId: 'inst-1',
    );

    // A phone-width screen with the real theme; tall so everything is built.
    tester.view.physicalSize = const Size(360, 2400);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);

    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          currentUserProvider.overrideWithValue(currentUser),
          myClassesProvider.overrideWith((ref) async => [sampleSection]),
          classHubDetailsProvider('sec-bca-4a').overrideWith((ref) async => sampleDetails),
          classPostsProvider('sec-bca-4a').overrideWith((ref) async => samplePosts),
        ],
        child: MaterialApp(
          theme: AppTheme.lightTheme,
          home: const ClassHubScreen(),
        ),
      ),
    );

    await tester.pumpAndSettle();

    // Verify Title and Section header
    expect(find.text('Class Hub & Group'), findsOneWidget);
    expect(find.text('4A Class Group'), findsOneWidget);
    expect(find.textContaining('Bachelor of Computer Applications'), findsOneWidget);

    // Verify Class Teacher card
    expect(find.text('Class Teacher: '), findsOneWidget);
    expect(find.text('Prof. Ramesh Kumar'), findsAtLeastNWidgets(1));
    // Verify Feed and actions
    expect(find.text('Class Announcements & Feed'), findsOneWidget);
    expect(find.text('New Post'), findsOneWidget);
    expect(find.text('Dr. Priya Rao'), findsOneWidget);
    expect(find.text('Invite Faculty'), findsOneWidget);
    expect(find.text('1 Students'), findsOneWidget);

    // Verify Post contents
    expect(find.text('Welcome to BCA 4A Class Hub'), findsOneWidget);
    expect(find.text('PINNED NOTICE'), findsOneWidget);
    expect(find.textContaining('Official discussion group for BCA Section 4A'), findsOneWidget);
    expect(find.text('2 Discussion & Comments'), findsOneWidget);
  });
}
