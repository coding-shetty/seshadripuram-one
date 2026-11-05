import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:seshadripuram_one/features/academic/domain/academic_models.dart';
import 'package:seshadripuram_one/features/academic/presentation/academic_providers.dart';
import 'package:seshadripuram_one/features/academic/presentation/subject_resources_screen.dart';
import 'package:seshadripuram_one/features/auth/domain/app_user.dart';
import 'package:seshadripuram_one/features/auth/domain/user_role.dart';
import 'package:seshadripuram_one/features/auth/presentation/auth_providers.dart';

void main() {
  testWidgets('SubjectResourcesScreen renders unit filters and notes properly', (tester) async {
    const sampleResources = [
      SubjectResourceItem(
        id: 'res-1',
        subjectId: 'sub-bca-401',
        title: 'Unit 1: Modern Web Standards & HTML5 Semantics',
        description: 'Complete notes with semantic HTML5 elements and forms.',
        resourceType: 'NOTES',
        unitNumber: 1,
        fileUrl: 'https://docs.spm.edu/bca401/unit1-notes.pdf',
        fileName: 'Unit1_Modern_Web_Standards.pdf',
        fileSize: '3.4 MB',
        teacherName: 'Prof. Ramesh Kumar',
        createdAt: '2026-10-06T10:00:00Z',
      ),
      SubjectResourceItem(
        id: 'res-2',
        subjectId: 'sub-bca-401',
        title: 'BCA 401 Official Syllabus & Exam Pattern',
        description: 'Bangalore University prescribed syllabus scheme.',
        resourceType: 'SYLLABUS',
        fileUrl: 'https://docs.spm.edu/bca401/syllabus.pdf',
        fileName: 'BCA401_Syllabus_2026.pdf',
        fileSize: '1.2 MB',
        teacherName: 'Prof. Ramesh Kumar',
        createdAt: '2026-10-06T10:05:00Z',
      ),
    ];

    const currentUser = AppUser(
      id: 'usr-student-1',
      name: 'Aarav Sharma',
      role: UserRole.student,
      institutionId: 'inst-1',
    );

    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          currentUserProvider.overrideWithValue(currentUser),
          subjectResourcesProvider('sub-bca-401').overrideWith((ref) async => sampleResources),
        ],
        child: const MaterialApp(
          home: SubjectResourcesScreen(),
        ),
      ),
    );

    await tester.pumpAndSettle();

    // Verify Title
    expect(find.text('Subject Notes & Digital Resources'), findsOneWidget);

    // Verify Unit Filter Chips
    expect(find.widgetWithText(FilterChip, 'All Materials'), findsOneWidget);
    expect(find.widgetWithText(FilterChip, 'Unit 1'), findsOneWidget);
    expect(find.widgetWithText(FilterChip, 'Unit 2'), findsOneWidget);

    // Verify Cards and Badges
    expect(find.text('Unit 1: Modern Web Standards & HTML5 Semantics'), findsOneWidget);
    expect(find.text('NOTES'), findsOneWidget);
    expect(find.text('Unit 1'), findsNWidgets(2));
    expect(find.text('Unit1_Modern_Web_Standards.pdf • 3.4 MB'), findsOneWidget);

    expect(find.text('BCA 401 Official Syllabus & Exam Pattern'), findsOneWidget);
    expect(find.text('SYLLABUS'), findsOneWidget);
    expect(find.text('BCA401_Syllabus_2026.pdf • 1.2 MB'), findsOneWidget);

    // Student role shouldn't see upload floating action button
    expect(find.byType(FloatingActionButton), findsNothing);
  });
}
