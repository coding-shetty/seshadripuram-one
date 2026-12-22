import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:seshadripuram_one/features/auth/domain/app_user.dart';
import 'package:seshadripuram_one/features/auth/domain/user_role.dart';
import 'package:seshadripuram_one/features/auth/presentation/auth_providers.dart';
import 'package:seshadripuram_one/features/settings/presentation/settings_screen.dart';

void main() {
  testWidgets('SettingsScreen renders without error for admin', (tester) async {
    const adminUser = AppUser(
      id: 'admin-1',
      institutionId: 'TEST-ADMIN-001',
      name: 'System Administrator',
      role: UserRole.admin,
    );

    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          currentUserProvider.overrideWithValue(adminUser),
        ],
        child: const MaterialApp(
          home: SettingsScreen(),
        ),
      ),
    );

    await tester.pumpAndSettle();

    expect(find.text('App Settings & Preferences'), findsOneWidget);
    expect(find.text('System Administrator'), findsOneWidget);
    // The app is light-only, so there is no theme switch.
    expect(find.text('APPEARANCE & THEME'), findsNothing);
  });
}
