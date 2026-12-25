import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';
import 'package:seshadripuram_one/app.dart';
import 'package:seshadripuram_one/core/theme/app_theme.dart';
import 'package:seshadripuram_one/core/widgets/dashboard_components.dart';
import 'package:seshadripuram_one/features/academic/data/academic_repository.dart';
import 'package:seshadripuram_one/features/academic/domain/academic_models.dart';
import 'package:seshadripuram_one/features/academic/presentation/academic_live_screen.dart';
import 'package:seshadripuram_one/features/academic/presentation/academic_providers.dart';
import 'package:seshadripuram_one/features/academic/presentation/teacher_attendance_screen.dart';
import 'package:seshadripuram_one/features/academic/presentation/teacher_leave_approval_screen.dart';
import 'package:seshadripuram_one/features/academic/presentation/teacher_marks_screen.dart';
import 'package:seshadripuram_one/features/admin/dashboard/presentation/admin_dashboard_screen.dart';
import 'package:seshadripuram_one/features/admin/data/admin_repository.dart';
import 'package:seshadripuram_one/features/admin/domain/admin_models.dart';
import 'package:seshadripuram_one/features/admin/presentation/admin_faculty_screen.dart';
import 'package:seshadripuram_one/features/admin/presentation/admin_providers.dart';
import 'package:seshadripuram_one/features/approvals/approvals_data.dart';
import 'package:seshadripuram_one/features/approvals/student_approvals_screen.dart';
import 'package:seshadripuram_one/features/auth/domain/app_user.dart';
import 'package:seshadripuram_one/features/auth/domain/user_role.dart';
import 'package:seshadripuram_one/features/auth/presentation/auth_providers.dart';
import 'package:seshadripuram_one/features/settings/presentation/settings_screen.dart';

import 'helpers/real_fonts.dart';

class _MockAcademic extends Mock implements AcademicRepository {}

class _MockAdmin extends Mock implements AdminRepository {}

const _navBar = 48.0;
const _phone = Size(360, 780);

const _assessment = AssessmentItem(
  id: 'a1', title: 'Internal Assessment 1', assessmentType: 'IA', maxMarks: 50, weightage: 10, date: '2026-12-01',
  subjectId: 'sub1', subjectName: 'Data Structures and Algorithms', subjectCode: 'BCA301', marksEnteredCount: 0, totalStudentsCount: 1,
);

AppUser _user(UserRole role) => AppUser(id: 'u1', institutionId: 'TEST-1', name: 'Test Person', role: role);

/// The real app theme and frame, on a small Android phone with on-screen buttons.
Future<void> _pumpPhone(WidgetTester tester, Widget home, {UserRole role = UserRole.admin, AdminRepository? admin, AcademicRepository? academic}) async {
  tester.view.physicalSize = _phone;
  tester.view.devicePixelRatio = 1;
  tester.view.padding = const FakeViewPadding(top: 32, bottom: _navBar);
  tester.view.viewPadding = const FakeViewPadding(top: 32, bottom: _navBar);
  addTearDown(tester.view.reset);
  await tester.pumpWidget(ProviderScope(
    overrides: [
      currentUserProvider.overrideWithValue(_user(role)),
      if (academic != null) academicRepositoryProvider.overrideWithValue(academic),
      if (admin != null) adminRepositoryProvider.overrideWithValue(admin),
      adminTeachersProvider.overrideWith((ref) async => const []),
      adminAuditLogsProvider.overrideWith((ref) async => const []),
      adminStatsProvider.overrideWith((ref) async => const AdminStats(activeStudents: 1, facultyMembers: 1, pendingImports: 0, activeSections: 42)),
      announcementsProvider.overrideWith((ref) async => const <AcademicAnnouncement>[]),
      timetableProvider.overrideWith((ref) async => const []),
      sectionStudentsProvider.overrideWith((ref, id) async => SectionStudentRoster(
            sectionId: id, sectionName: 'A',
            // Only the real class ID has students, exactly like the server.
            students: [if (id == 'sec1') const SectionStudent(id: 's1', studentId: 'TEST-S1', fullName: 'Test Student With A Long Name')],
          )),
      mySectionsProvider.overrideWith((ref) async => const [{'id': 'sec1', 'name': 'BCA Sem 3 A'}]),
      sectionAssessmentsProvider.overrideWith((ref, id) async => const SectionAssessmentsResponse(
            sectionId: 'sec1', sectionName: 'BCA Sem 3 A',
            subjects: [SectionSubject(id: 'sub1', name: 'Data Structures and Algorithms', code: 'BCA301')], assessments: [_assessment],
          )),
      assessmentMarksProvider.overrideWith((ref, id) async => const AssessmentMarksRosterResponse(
            assessment: _assessment,
            students: [StudentMarksRosterItem(studentId: 's1', studentInstitutionId: 'TEST-S1', fullName: 'Test Student', status: 'PRESENT')],
          )),
      sectionLeavesProvider.overrideWith((ref, status) async => const [
            SectionLeaveRequestItem(
              id: 'l1', leaveType: 'OD', startDate: '2026-12-01', endDate: '2026-12-02', reason: 'College fest', status: 'PENDING',
              createdAt: '2026-11-30T10:00:00Z', studentId: 's1', studentInstitutionId: 'TEST-S1', studentFullName: 'Test Student', sectionName: 'BCA Sem 3 A',
            ),
          ]),
      pendingSignupsProvider.overrideWith((ref) async => const [PendingSignup(userId: 's1', studentNumber: 'TEST-S1', fullName: 'Test Student')]),
    ],
    child: MaterialApp(theme: AppTheme.lightTheme, builder: appFrame, home: home),
  ));
  await tester.pumpAndSettle();
}

void main() {
  setUpAll(loadRealFonts);

  testWidgets('settings: the Clear row stays a normal row', (tester) async {
    await _pumpPhone(tester, const SettingsScreen());
    await tester.scrollUntilVisible(find.text('Clear Cached Files'), 200, scrollable: find.byType(Scrollable).first);
    expect(tester.takeException(), isNull);
    expect(tester.getSize(find.text('Clear Cached Files')).height, lessThan(60));
    expect(tester.getSize(find.widgetWithText(OutlinedButton, 'Clear')).width, lessThan(130));
  });

  testWidgets('add faculty: the save button is above the phone buttons', (tester) async {
    await _pumpPhone(tester, const AdminFacultyScreen());
    await tester.tap(find.text('Add Faculty'));
    await tester.pumpAndSettle();
    final button = find.widgetWithText(FilledButton, 'Provision Faculty Member');
    await tester.ensureVisible(button);
    await tester.pumpAndSettle();
    expect(tester.getRect(button).bottom, lessThanOrEqualTo(_phone.height - _navBar));
  });

  testWidgets('admin dashboard: number boxes are two per row', (tester) async {
    await _pumpPhone(tester, const AdminDashboardScreen());
    expect(tester.takeException(), isNull);
    final boxes = [for (final l in ['Active students', 'Faculty members', 'Pending imports', 'Classes']) tester.getRect(find.widgetWithText(StatCard, l))];
    expect(boxes[0].top, boxes[1].top);
    expect(boxes[2].top, boxes[3].top);
    expect(boxes[2].top, greaterThan(boxes[0].top));
    expect(boxes[0].left, boxes[2].left);
    expect({for (final b in boxes) b.width.round()}, hasLength(1));
    expect(boxes[0].height, boxes[1].height);
  });

  testWidgets('screen titles are not broken in the middle of a word', (tester) async {
    await _pumpPhone(tester, const TeacherAttendanceScreen(), role: UserRole.teacher);
    expect(tester.getSize(find.text('Take Attendance')).height, lessThan(40));
  });

  testWidgets('buttons use the college font', (tester) async {
    await _pumpPhone(tester, const StudentApprovalsScreen());
    final text = tester.widget<RichText>(find.descendant(of: find.byKey(const Key('approve-s1')), matching: find.byType(RichText)).last);
    expect(text.text.style?.fontFamily, 'Outfit');
  });

  testWidgets('student sign-ups: Approve is visible beside Reject', (tester) async {
    await _pumpPhone(tester, const StudentApprovalsScreen());
    expect(tester.takeException(), isNull);
    final approve = tester.getRect(find.byKey(const Key('approve-s1')));
    expect(approve.right, lessThanOrEqualTo(_phone.width));
    expect(approve.width, lessThan(200));
  });

  group('teacher screens fit a phone', () {
    testWidgets('leave approvals show both buttons', (tester) async {
      await _pumpPhone(tester, const TeacherLeaveApprovalScreen(), role: UserRole.teacher);
      expect(tester.takeException(), isNull);
      expect(find.text('Reject'), findsWidgets);
      expect(tester.getRect(find.text('Approve')).center.dy, tester.getRect(find.widgetWithText(OutlinedButton, 'Reject')).center.dy);
    });

    testWidgets('marks show New Assessment and Save', (tester) async {
      await _pumpPhone(tester, const TeacherMarksScreen(), role: UserRole.teacher);
      expect(tester.takeException(), isNull);
      expect(find.text('New Assessment'), findsOneWidget);
      expect(tester.getRect(find.text('Save & Record Marks')).right, lessThanOrEqualTo(_phone.width));
      expect(tester.getSize(find.byType(SegmentedButton<String>)).width, greaterThan(200));
      await tester.ensureVisible(find.text('Absent'));
      await tester.tap(find.text('Absent'));
      await tester.pumpAndSettle();
      expect(tester.widget<SegmentedButton<String>>(find.byType(SegmentedButton<String>)).selected, {'ABSENT'});
    });

    testWidgets('attendance loads and saves the class by its ID', (tester) async {
      final repo = _MockAcademic();
      when(() => repo.submitAttendance(
            sectionId: any(named: 'sectionId'), subjectId: any(named: 'subjectId'), date: any(named: 'date'),
            period: any(named: 'period'), records: any(named: 'records'),
          )).thenAnswer((_) async {});
      await _pumpPhone(tester, const TeacherAttendanceScreen(), role: UserRole.teacher, academic: repo);
      expect(tester.takeException(), isNull);
      expect(tester.getSize(find.text('Test Student With A Long Name')).height, lessThan(60));

      await tester.ensureVisible(find.text('Absent').last);
      await tester.tap(find.text('Absent').last);
      await tester.pumpAndSettle();
      final save = find.text('Save & Submit Attendance');
      await tester.ensureVisible(save);
      await tester.tap(save);
      await tester.pumpAndSettle();
      verify(() => repo.submitAttendance(
            sectionId: 'sec1', subjectId: any(named: 'subjectId'), date: any(named: 'date'), period: 1,
            records: [{'studentId': 's1', 'status': 'ABSENT'}],
          )).called(1);
    });
  });

  group('announcements', () {
    testWidgets('an admin writes one and picks who sees it', (tester) async {
      final repo = _MockAdmin();
      when(() => repo.createCollegeAnnouncement(
            title: any(named: 'title'), body: any(named: 'body'), category: any(named: 'category'), audienceRole: any(named: 'audienceRole'),
          )).thenAnswer((_) async {});
      await _pumpPhone(tester, const AcademicLiveScreen(showTimetable: false), admin: repo);

      await tester.tap(find.text('New announcement'));
      await tester.pumpAndSettle();
      final post = find.widgetWithText(FilledButton, 'Post announcement');
      await tester.ensureVisible(post);
      await tester.tap(post);
      await tester.pumpAndSettle();
      expect(find.text('Enter a title'), findsOneWidget);
      verifyNever(() => repo.createCollegeAnnouncement(title: any(named: 'title'), body: any(named: 'body'), category: any(named: 'category'), audienceRole: any(named: 'audienceRole')));

      await tester.enterText(find.byKey(const Key('announcement-title')), ' Holiday ');
      await tester.enterText(find.byKey(const Key('announcement-body')), 'College is closed tomorrow.');
      await tester.tap(find.text('Students'));
      await tester.ensureVisible(post);
      await tester.tap(post);
      await tester.pumpAndSettle();

      verify(() => repo.createCollegeAnnouncement(title: 'Holiday', body: 'College is closed tomorrow.', category: 'GENERAL', audienceRole: 'STUDENT')).called(1);
      expect(find.text('Announcement posted'), findsOneWidget);
      expect(post, findsNothing);
    });

    testWidgets('a failed post keeps what was typed', (tester) async {
      final repo = _MockAdmin();
      when(() => repo.createCollegeAnnouncement(
            title: any(named: 'title'), body: any(named: 'body'), category: any(named: 'category'), audienceRole: any(named: 'audienceRole'),
          )).thenThrow(Exception('offline'));
      await _pumpPhone(tester, const AcademicLiveScreen(showTimetable: false), admin: repo);
      await tester.tap(find.text('New announcement'));
      await tester.pumpAndSettle();
      await tester.enterText(find.byKey(const Key('announcement-title')), 'Holiday');
      await tester.enterText(find.byKey(const Key('announcement-body')), 'Closed tomorrow.');
      final post = find.widgetWithText(FilledButton, 'Post announcement');
      await tester.ensureVisible(post);
      await tester.tap(post);
      await tester.pumpAndSettle();
      expect(find.text('The announcement was not posted. Check your internet and try again.'), findsOneWidget);
      expect(find.text('Holiday'), findsOneWidget);
    });

    for (final role in [UserRole.student, UserRole.teacher]) {
      testWidgets('a ${role.name} can only read', (tester) async {
        await _pumpPhone(tester, const AcademicLiveScreen(showTimetable: false), role: role);
        expect(find.text('No announcements yet.'), findsOneWidget);
        expect(find.text('New announcement'), findsNothing);
      });
    }
  });
}
