import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';
import 'package:seshadripuram_one/features/admin/academic/admin_academic_data.dart';
import 'package:seshadripuram_one/features/admin/academic/admin_classes_screen.dart';

class _MockRepo extends Mock implements AdminAcademicRepository {}

const _a = AdminClass(
  sectionId: '3a', label: 'BCA · Sem 3 · A', programCode: 'BCA', programName: 'BCA', departmentId: 'ca',
  semesterNumber: 3, sectionName: 'A', room: 'N203', floor: 'BCA Block, 2nd Floor', studentCount: 2, needsReviewCount: 1,
);
const _b = AdminClass(
  sectionId: '3b', label: 'BCA · Sem 3 · B', programCode: 'BCA', programName: 'BCA', departmentId: 'ca',
  semesterNumber: 3, sectionName: 'B', room: '407', classTeacherId: 't1', classTeacherName: 'Prof. Rao',
);

void main() {
  testWidgets('shows departments, classes and lets the admin move a student', (tester) async {
    tester.view.physicalSize = const Size(1000, 1600);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final repo = _MockRepo();
    when(repo.classes).thenAnswer((_) async => const AdminClassesOverview(
          departments: [AdminDepartment(id: 'ca', code: 'CA', name: 'Computer Applications')],
          classes: [_a, _b],
        ));
    when(() => repo.classDetail('3a')).thenAnswer((_) async => const AdminClassDetail(
          info: _a,
          students: [
            AdminClassStudent(studentId: 's1', studentNumber: 'S1', fullName: 'Student One', accountStatus: 'ACTIVE', needsReview: false),
            AdminClassStudent(studentId: 's2', studentNumber: 'S2', fullName: 'Student Two', accountStatus: 'PRE_PROVISIONED', needsReview: true),
          ],
          subjects: [],
        ));
    when(() => repo.moveStudent('s2', '3b')).thenAnswer((_) async {});

    await tester.pumpWidget(ProviderScope(
      overrides: [adminAcademicRepositoryProvider.overrideWithValue(repo)],
      child: const MaterialApp(home: AdminClassesScreen()),
    ));
    await tester.pumpAndSettle();

    expect(find.text('Computer Applications'), findsOneWidget);
    expect(find.text('No HOD set'), findsOneWidget);
    expect(find.textContaining('1 class without a class teacher'), findsOneWidget);
    expect(find.text('Class teacher: Prof. Rao'), findsOneWidget);
    expect(find.text('1 to confirm'), findsOneWidget);

    await tester.tap(find.byKey(const Key('class-3a')));
    await tester.pumpAndSettle();
    expect(find.text('Student Two'), findsOneWidget);
    expect(find.text('S2 • Not signed up'), findsOneWidget);

    await tester.tap(find.byType(PopupMenuButton<String>).last);
    await tester.pumpAndSettle();
    expect(find.text('Confirm this class'), findsOneWidget);
    await tester.tap(find.text('Move to another class'));
    await tester.pumpAndSettle();
    await tester.tap(find.textContaining('BCA · Sem 3 · B'));
    await tester.pumpAndSettle();
    verify(() => repo.moveStudent('s2', '3b')).called(1);
  });
}
