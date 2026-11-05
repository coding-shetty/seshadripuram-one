import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:seshadripuram_one/features/academic/domain/academic_models.dart';
import 'package:seshadripuram_one/features/admin/presentation/admin_faculty_screen.dart';
import 'package:seshadripuram_one/features/admin/presentation/admin_providers.dart';
import 'package:seshadripuram_one/features/auth/domain/app_user.dart';
import 'package:seshadripuram_one/features/auth/domain/user_role.dart';
import 'package:seshadripuram_one/features/auth/presentation/auth_providers.dart';

void main() {
  testWidgets('AdminFacultyScreen renders faculty roster and modal actions', (tester) async {
    const sampleTeachers = [
      AdminTeacherItem(
        id: 'tea-1',
        userId: 'usr-tea-1',
        employeeId: 'EMP-CS-101',
        fullName: 'Prof. Ramesh Kumar',
        contactEmail: 'ramesh.kumar@spm.edu',
        department: 'Computer Science',
        designation: 'Assistant Professor',
        isActive: true,
      ),
      AdminTeacherItem(
        id: 'tea-2',
        userId: 'usr-tea-2',
        employeeId: 'EMP-CS-102',
        fullName: 'Dr. Priya Rao',
        contactEmail: 'priya.rao@spm.edu',
        department: 'Computer Applications',
        designation: 'Associate Professor',
        isActive: true,
      ),
    ];

    const currentUser = AppUser(
      id: 'usr-admin-1',
      name: 'System Administrator',
      role: UserRole.admin,
      institutionId: 'inst-1',
    );

    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          currentUserProvider.overrideWithValue(currentUser),
          adminTeachersProvider.overrideWith((ref) async => sampleTeachers),
        ],
        child: const MaterialApp(
          home: AdminFacultyScreen(),
        ),
      ),
    );

    await tester.pumpAndSettle();

    // Verify Title
    expect(find.text('Faculty Roster & Teachers'), findsOneWidget);

    // Verify Faculty members
    expect(find.text('Prof. Ramesh Kumar'), findsOneWidget);
    expect(find.text('ID: EMP-CS-101'), findsOneWidget);
    expect(find.text('Computer Science'), findsOneWidget);
    expect(find.text('Assistant Professor'), findsOneWidget);
    expect(find.text('ramesh.kumar@spm.edu'), findsOneWidget);

    expect(find.text('Dr. Priya Rao'), findsOneWidget);
    expect(find.text('ID: EMP-CS-102'), findsOneWidget);
    expect(find.text('Computer Applications'), findsOneWidget);
    expect(find.text('Associate Professor'), findsOneWidget);
    expect(find.text('priya.rao@spm.edu'), findsOneWidget);

    // Verify Add Faculty action button exists
    expect(find.text('Add Faculty'), findsOneWidget);
  });
}
