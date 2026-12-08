import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';
import 'package:seshadripuram_one/features/admin/attendance_review/attendance_review_data.dart';
import 'package:seshadripuram_one/features/admin/attendance_review/attendance_review_screen.dart';
import 'package:seshadripuram_one/features/assignments/assignments_data.dart';
import 'package:seshadripuram_one/features/assignments/student_assignments_screen.dart';
import 'package:seshadripuram_one/features/timetable/timetable_data.dart';
import 'package:seshadripuram_one/features/timetable/timetable_editor_screen.dart';

class _MockTimetable extends Mock implements TimetableRepository {}

class _MockAssignments extends Mock implements AssignmentsRepository {}

class _MockReview extends Mock implements AttendanceReviewRepository {}

void _bigScreen(WidgetTester tester) {
  tester.view.physicalSize = const Size(1000, 1600);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
}

void main() {
  setUpAll(() => registerFallbackValue(<Period>[]));

  testWidgets('class teacher adds a period and saves the week', (tester) async {
    _bigScreen(tester);
    final repo = _MockTimetable();
    when(() => repo.load('a')).thenAnswer((_) async => const ClassTimetable(
          label: 'BCA · Sem 3 · A',
          room: 'N203',
          canEdit: true,
          periods: [],
          subjects: [ClassSubjectOption(subjectId: 'ds', code: 'BCA301', name: 'Data Structures', teacherId: 't1', teacherName: 'Prof. Rao')],
        ));
    when(() => repo.save('a', any())).thenAnswer((_) async {});

    await tester.pumpWidget(ProviderScope(
      overrides: [timetableRepositoryProvider.overrideWithValue(repo)],
      child: const MaterialApp(home: TimetableEditorScreen(sectionId: 'a')),
    ));
    await tester.pumpAndSettle();

    expect(find.text('No periods on Monday.'), findsOneWidget);
    await tester.tap(find.byKey(const Key('add-period-1')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('period-ok')));
    await tester.pumpAndSettle();

    expect(find.text('BCA301 • Data Structures'), findsOneWidget);
    expect(find.text('Prof. Rao • Room N203'), findsOneWidget);

    await tester.tap(find.byKey(const Key('save-timetable')));
    await tester.pumpAndSettle();
    final saved = verify(() => repo.save('a', captureAny())).captured.single as List<Period>;
    expect(saved.single.toJson(), {'dayOfWeek': 1, 'startTime': '09:00', 'endTime': '10:00', 'subjectId': 'ds', 'teacherId': 't1', 'room': 'N203'});
    expect(find.text('Timetable saved. Students see it now.'), findsOneWidget);
  });

  testWidgets('subject teachers see the timetable read-only', (tester) async {
    _bigScreen(tester);
    final repo = _MockTimetable();
    when(() => repo.load('a')).thenAnswer((_) async => const ClassTimetable(
          label: 'BCA · Sem 3 · A',
          canEdit: false,
          periods: [Period(dayOfWeek: 1, startTime: '09:00', endTime: '10:00', label: 'Library')],
          subjects: [],
        ));
    await tester.pumpWidget(ProviderScope(
      overrides: [timetableRepositoryProvider.overrideWithValue(repo)],
      child: const MaterialApp(home: TimetableEditorScreen(sectionId: 'a')),
    ));
    await tester.pumpAndSettle();
    expect(find.text('Library'), findsOneWidget);
    expect(find.byKey(const Key('save-timetable')), findsNothing);
    expect(find.byKey(const Key('add-period-1')), findsNothing);
  });

  testWidgets('student sees due, past-due and graded assignments', (tester) async {
    _bigScreen(tester);
    final repo = _MockAssignments();
    when(repo.mine).thenAnswer((_) async => const [
          StudentAssignment(id: '1', title: 'Linked lists', subjectName: 'Data Structures', subjectCode: 'BCA301', dueDate: '2099-01-01', maxMarks: 10, state: 'DUE', description: 'Write 5 programs'),
          StudentAssignment(id: '2', title: 'Arrays', subjectName: 'Data Structures', subjectCode: 'BCA301', dueDate: '2026-11-01', maxMarks: 10, state: 'GRADED', marksObtained: 8),
        ]);
    await tester.pumpWidget(ProviderScope(
      overrides: [assignmentsRepositoryProvider.overrideWithValue(repo)],
      child: const MaterialApp(home: StudentAssignmentsScreen()),
    ));
    await tester.pumpAndSettle();
    expect(find.text('Due (1)'), findsOneWidget);
    expect(find.text('Graded (1)'), findsOneWidget);
    expect(find.text('Past due (0)'), findsNothing);
    expect(find.textContaining('Write 5 programs'), findsOneWidget);
    expect(find.text('8/10'), findsOneWidget);
  });

  testWidgets('admin reviews attendance and drills into a class', (tester) async {
    _bigScreen(tester);
    final repo = _MockReview();
    when(() => repo.overview(threshold: 75)).thenAnswer((_) async => const AttendanceReview(
          threshold: 75,
          classes: [
            ClassAttendanceSummary(sectionId: 'a', label: 'BCA · Sem 3 · A', programCode: 'BCA', students: 2, averagePercent: 50, belowThreshold: 1),
            ClassAttendanceSummary(sectionId: 'b', label: 'BCA · Sem 3 · B', programCode: 'BCA', students: 60, belowThreshold: 0),
          ],
          belowThreshold: [StudentAttendanceRow(studentNumber: 'S2', fullName: 'Student Two', attended: 1, total: 4, percent: 25, classLabel: 'BCA · Sem 3 · A')],
        ));
    when(() => repo.classDetail('a')).thenAnswer((_) async => const ClassAttendanceDetail(
          label: 'BCA · Sem 3 · A',
          students: [StudentAttendanceRow(studentNumber: 'S2', fullName: 'Student Two', attended: 1, total: 4, percent: 25)],
          bySubject: [SubjectAttendance(subjectName: 'Data Structures', attended: 4, total: 8, percent: 50)],
        ));
    await tester.pumpWidget(ProviderScope(
      overrides: [attendanceReviewRepositoryProvider.overrideWithValue(repo)],
      child: const MaterialApp(home: AttendanceReviewScreen()),
    ));
    await tester.pumpAndSettle();

    expect(find.text('50.0%'), findsOneWidget);
    expect(find.text('60 students • no attendance taken yet'), findsOneWidget);
    await tester.tap(find.text('Below 75% (1)'));
    await tester.pumpAndSettle();
    expect(find.text('Student Two'), findsOneWidget);
    expect(find.text('25.0%'), findsOneWidget);

    await tester.tap(find.text('Classes'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('BCA · Sem 3 · A'));
    await tester.pumpAndSettle();
    expect(find.text('Data Structures'), findsOneWidget);
    expect(find.text('S2 • 1/4 classes'), findsOneWidget);
  });
}
