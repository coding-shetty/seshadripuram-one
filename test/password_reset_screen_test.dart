import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';
import 'package:seshadripuram_one/features/auth/data/api_auth_repository.dart';
import 'package:seshadripuram_one/features/auth/data/auth_repository.dart';
import 'package:seshadripuram_one/features/auth/presentation/auth_providers.dart';
import 'package:seshadripuram_one/features/auth/presentation/password_reset_screen.dart';

class _MockAuthRepository extends Mock implements AuthRepository {}

Widget _app(AuthRepository repository) => ProviderScope(
      overrides: [authRepositoryProvider.overrideWithValue(repository)],
      child: const MaterialApp(home: PasswordResetScreen(initialId: 'S-001')),
    );

Future<void> _tapVisible(WidgetTester tester, Finder finder) async {
  await tester.ensureVisible(finder);
  await tester.pumpAndSettle();
  await tester.tap(finder);
}

void main() {
  late _MockAuthRepository auth;

  setUp(() {
    auth = _MockAuthRepository();
    when(() => auth.requestPasswordReset(any())).thenAnswer((_) async {});
    when(() => auth.resetPassword(
          institutionId: any(named: 'institutionId'),
          otp: any(named: 'otp'),
          password: any(named: 'password'),
        )).thenAnswer((_) async {});
  });

  testWidgets('sends a code, then resets with matching passwords', (tester) async {
    await tester.pumpWidget(_app(auth));

    await tester.tap(find.text('Send reset code'));
    await tester.pumpAndSettle();
    verify(() => auth.requestPasswordReset('S-001')).called(1);
    expect(find.byKey(const Key('reset-otp')), findsOneWidget);

    await tester.enterText(find.byKey(const Key('reset-otp')), '123456');
    await tester.enterText(find.byKey(const Key('reset-password')), ' new-password-123 ');
    await tester.enterText(find.byKey(const Key('reset-confirm')), ' new-password-123 ');
    await _tapVisible(tester, find.text('Change password'));
    await tester.pumpAndSettle();

    // Password is sent exactly as typed (never trimmed).
    verify(() => auth.resetPassword(institutionId: 'S-001', otp: '123456', password: ' new-password-123 ')).called(1);
  });

  testWidgets('blocks mismatched or short passwords before calling the server', (tester) async {
    await tester.pumpWidget(_app(auth));
    await tester.tap(find.text('Send reset code'));
    await tester.pumpAndSettle();

    await tester.enterText(find.byKey(const Key('reset-otp')), '123456');
    await tester.enterText(find.byKey(const Key('reset-password')), 'short');
    await tester.enterText(find.byKey(const Key('reset-confirm')), 'short');
    await _tapVisible(tester, find.text('Change password'));
    await tester.pump();
    expect(find.textContaining('at least 12'), findsWidgets);

    await tester.enterText(find.byKey(const Key('reset-password')), 'long-enough-password');
    await tester.enterText(find.byKey(const Key('reset-confirm')), 'different-password!!');
    await _tapVisible(tester, find.text('Change password'));
    await tester.pump();
    expect(find.text('The two passwords do not match.'), findsOneWidget);

    verifyNever(() => auth.resetPassword(
          institutionId: any(named: 'institutionId'),
          otp: any(named: 'otp'),
          password: any(named: 'password'),
        ));
  });

  testWidgets('shows the server error message', (tester) async {
    when(() => auth.resetPassword(
          institutionId: any(named: 'institutionId'),
          otp: any(named: 'otp'),
          password: any(named: 'password'),
        )).thenThrow(const AuthException('Reset code is invalid or expired'));
    await tester.pumpWidget(_app(auth));
    await tester.tap(find.text('Send reset code'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byKey(const Key('reset-otp')), '000000');
    await tester.enterText(find.byKey(const Key('reset-password')), 'long-enough-password');
    await tester.enterText(find.byKey(const Key('reset-confirm')), 'long-enough-password');
    await _tapVisible(tester, find.text('Change password'));
    await tester.pumpAndSettle();
    expect(find.text('Reset code is invalid or expired'), findsOneWidget);
  });
}
