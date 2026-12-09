import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mocktail/mocktail.dart';
import 'package:seshadripuram_one/features/approvals/approvals_data.dart';
import 'package:seshadripuram_one/features/approvals/student_approvals_screen.dart';
import 'package:seshadripuram_one/features/auth/data/api_auth_repository.dart';
import 'package:seshadripuram_one/features/auth/data/auth_repository.dart';
import 'package:seshadripuram_one/features/auth/presentation/auth_providers.dart';
import 'package:seshadripuram_one/features/auth/presentation/student_signup_screen.dart';

class _MockAuthRepository extends Mock implements AuthRepository {}

class _MockApprovals extends Mock implements ApprovalsRepository {}

Future<void> _tapVisible(WidgetTester tester, Finder finder) async {
  await tester.ensureVisible(finder);
  await tester.pumpAndSettle();
  await tester.tap(finder);
  await tester.pumpAndSettle();
}

void main() {
  group('StudentSignupScreen', () {
    late _MockAuthRepository auth;

    Widget app() => ProviderScope(
          overrides: [authRepositoryProvider.overrideWithValue(auth)],
          child: const MaterialApp(home: StudentSignupScreen()),
        );

    setUp(() {
      auth = _MockAuthRepository();
      when(() => auth.requestStudentSignup(studentNumber: any(named: 'studentNumber'), email: any(named: 'email')))
          .thenAnswer((_) async => 'We sent a 6-digit code to pr***@gmail.com.');
      when(() => auth.completeStudentSignup(
            studentNumber: any(named: 'studentNumber'),
            otp: any(named: 'otp'),
            password: any(named: 'password'),
          )).thenAnswer((_) async => 'Account created.');
    });

    testWidgets('walks from number and email to waiting for approval', (tester) async {
      await tester.pumpWidget(app());
      await tester.enterText(find.byKey(const Key('signup-number')), '26SDC0123');
      await tester.enterText(find.byKey(const Key('signup-email')), 'priya@gmail.com');
      await _tapVisible(tester, find.byKey(const Key('signup-submit')));
      verify(() => auth.requestStudentSignup(studentNumber: '26SDC0123', email: 'priya@gmail.com')).called(1);
      expect(find.textContaining('pr***@gmail.com'), findsOneWidget);

      await tester.enterText(find.byKey(const Key('signup-otp')), '123456');
      await tester.enterText(find.byKey(const Key('signup-password')), 'a-long-password-1');
      await tester.enterText(find.byKey(const Key('signup-confirm')), 'a-long-password-1');
      await _tapVisible(tester, find.byKey(const Key('signup-submit')));
      verify(() => auth.completeStudentSignup(studentNumber: '26SDC0123', otp: '123456', password: 'a-long-password-1')).called(1);
      expect(find.byKey(const Key('signup-done')), findsOneWidget);
      expect(find.text('Waiting for approval'), findsOneWidget);
    });

    testWidgets('checks the email before calling the server', (tester) async {
      await tester.pumpWidget(app());
      await tester.enterText(find.byKey(const Key('signup-number')), 'U18GH25S0001');
      await tester.enterText(find.byKey(const Key('signup-email')), 'not-an-email');
      await _tapVisible(tester, find.byKey(const Key('signup-submit')));
      expect(find.text('Enter a valid personal email address.'), findsOneWidget);
      verifyNever(() => auth.requestStudentSignup(studentNumber: any(named: 'studentNumber'), email: any(named: 'email')));
    });

    testWidgets('shows the server error, e.g. email already linked', (tester) async {
      when(() => auth.requestStudentSignup(studentNumber: any(named: 'studentNumber'), email: any(named: 'email')))
          .thenThrow(const AuthException('This email is already linked to another account. Use a different email.'));
      await tester.pumpWidget(app());
      await tester.enterText(find.byKey(const Key('signup-number')), 'U18GH25S0001');
      await tester.enterText(find.byKey(const Key('signup-email')), 'taken@gmail.com');
      await _tapVisible(tester, find.byKey(const Key('signup-submit')));
      expect(find.textContaining('already linked'), findsOneWidget);
    });
  });

  group('StudentApprovalsScreen', () {
    testWidgets('lists pending students and approves one', (tester) async {
      final repo = _MockApprovals();
      var pending = [
        const PendingSignup(userId: 'u1', studentNumber: 'U18GH25S0001', fullName: 'Student One', email: 'one@gmail.com', className: 'BCA · Sem 3 · A', room: 'N203'),
        const PendingSignup(userId: 'u2', studentNumber: '26SDC0002', fullName: 'Student Two', sectionNeedsReview: true),
      ];
      when(repo.pending).thenAnswer((_) async => pending);
      when(() => repo.approve('u1')).thenAnswer((_) async {
        pending = pending.where((p) => p.userId != 'u1').toList();
      });

      await tester.pumpWidget(ProviderScope(
        overrides: [approvalsRepositoryProvider.overrideWithValue(repo)],
        child: const MaterialApp(home: StudentApprovalsScreen()),
      ));
      await tester.pumpAndSettle();
      expect(find.text('Student One'), findsOneWidget);
      expect(find.text('Room N203'), findsOneWidget);
      expect(find.text('Section to confirm'), findsOneWidget);
      expect(find.byKey(const Key('approve-all')), findsOneWidget);

      await _tapVisible(tester, find.byKey(const Key('approve-u1')));
      verify(() => repo.approve('u1')).called(1);
      expect(find.text('Student One'), findsNothing);
      expect(find.text('Student Two'), findsOneWidget);
    });
  });
}
