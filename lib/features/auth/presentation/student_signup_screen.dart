import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../data/api_auth_repository.dart';
import 'auth_providers.dart';

enum _SignupStep { details, verify, done }

/// Student self sign-up: number + personal email → emailed code + password →
/// waits for the class teacher (or HOD) to approve.
class StudentSignupScreen extends ConsumerStatefulWidget {
  const StudentSignupScreen({super.key});

  @override
  ConsumerState<StudentSignupScreen> createState() => _StudentSignupScreenState();
}

class _StudentSignupScreenState extends ConsumerState<StudentSignupScreen> {
  static const int _minPasswordLength = 12;
  static final _emailPattern = RegExp(r'^[^\s@]+@[^\s@]+\.[^\s@]+$');

  final _numberController = TextEditingController();
  final _emailController = TextEditingController();
  final _otpController = TextEditingController();
  final _passwordController = TextEditingController();
  final _confirmController = TextEditingController();

  _SignupStep _step = _SignupStep.details;
  bool _loading = false;
  bool _obscure = true;
  String? _error;
  String? _info;

  @override
  void dispose() {
    _numberController.dispose();
    _emailController.dispose();
    _otpController.dispose();
    _passwordController.dispose();
    _confirmController.dispose();
    super.dispose();
  }

  Future<void> _sendCode() async {
    final number = _numberController.text.trim();
    final email = _emailController.text.trim();
    if (number.length < 3) {
      setState(() => _error = 'Enter your university number (or 26SDC number if you are new).');
      return;
    }
    if (!_emailPattern.hasMatch(email)) {
      setState(() => _error = 'Enter a valid personal email address.');
      return;
    }
    await _run(() async {
      final message = await ref.read(authRepositoryProvider).requestStudentSignup(studentNumber: number, email: email);
      if (!mounted) return;
      setState(() {
        _step = _SignupStep.verify;
        _info = '$message Check your spam folder too.';
      });
    });
  }

  Future<void> _createAccount() async {
    final otp = _otpController.text.trim();
    final password = _passwordController.text;
    if (!RegExp(r'^\d{6}$').hasMatch(otp)) {
      setState(() => _error = 'Enter the 6-digit code from your email.');
      return;
    }
    if (password.length < _minPasswordLength) {
      setState(() => _error = 'Password must be at least $_minPasswordLength characters.');
      return;
    }
    if (password != _confirmController.text) {
      setState(() => _error = 'The two passwords do not match.');
      return;
    }
    await _run(() async {
      final message = await ref.read(authRepositoryProvider).completeStudentSignup(
            studentNumber: _numberController.text.trim(),
            otp: otp,
            password: password,
          );
      if (!mounted) return;
      setState(() {
        _step = _SignupStep.done;
        _info = message;
      });
    });
  }

  Future<void> _run(Future<void> Function() action) async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      await action();
    } on AuthException catch (error) {
      if (mounted) setState(() => _error = error.message);
    } catch (_) {
      if (mounted) setState(() => _error = 'Something went wrong. Please try again.');
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Scaffold(
      appBar: AppBar(title: const Text('Create your account')),
      body: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 440),
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: _step == _SignupStep.done ? _buildDone(theme) : _buildForm(theme),
          ),
        ),
      ),
    );
  }

  Widget _buildDone(ThemeData theme) => Column(
        key: const Key('signup-done'),
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Icon(Icons.hourglass_top_rounded, size: 56, color: theme.colorScheme.primary),
          const SizedBox(height: 16),
          Text('Waiting for approval', textAlign: TextAlign.center, style: theme.textTheme.headlineSmall),
          const SizedBox(height: 8),
          Text(
            _info ?? 'Your class teacher will approve your account soon.',
            textAlign: TextAlign.center,
            style: theme.textTheme.bodyMedium?.copyWith(color: theme.colorScheme.onSurfaceVariant),
          ),
          const SizedBox(height: 8),
          Text(
            'If your class teacher is away, your HOD can approve it. After approval, sign in with your number and this password.',
            textAlign: TextAlign.center,
            style: theme.textTheme.bodySmall,
          ),
          const SizedBox(height: 24),
          FilledButton(
            onPressed: () => Navigator.of(context).pop(),
            child: const Text('Back to sign in'),
          ),
        ],
      );

  Widget _buildForm(ThemeData theme) {
    final verifying = _step == _SignupStep.verify;
    return AutofillGroup(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(verifying ? 'Check your email' : 'New student sign-up', style: theme.textTheme.headlineSmall),
          const SizedBox(height: 8),
          Text(
            verifying
                ? 'Enter the code we sent and choose a password.'
                : 'Use your university number. First-years without one can use their 26SDC number. '
                    'Your email can be linked to only one number.',
            style: theme.textTheme.bodyMedium?.copyWith(color: theme.colorScheme.onSurfaceVariant),
          ),
          const SizedBox(height: 20),
          TextField(
            key: const Key('signup-number'),
            controller: _numberController,
            enabled: !verifying && !_loading,
            textCapitalization: TextCapitalization.characters,
            autofillHints: const [AutofillHints.username],
            textInputAction: TextInputAction.next,
            decoration: const InputDecoration(
              labelText: 'University / college number',
              hintText: 'e.g. U18GH25S0123 or 26SDC0123',
              prefixIcon: Icon(Icons.badge_outlined),
            ),
          ),
          const SizedBox(height: 14),
          TextField(
            key: const Key('signup-email'),
            controller: _emailController,
            enabled: !verifying && !_loading,
            keyboardType: TextInputType.emailAddress,
            autofillHints: const [AutofillHints.email],
            textInputAction: TextInputAction.done,
            onSubmitted: (_) => verifying || _loading ? null : _sendCode(),
            decoration: const InputDecoration(
              labelText: 'Personal email',
              prefixIcon: Icon(Icons.alternate_email),
            ),
          ),
          if (verifying) ...[
            const SizedBox(height: 14),
            TextField(
              key: const Key('signup-otp'),
              controller: _otpController,
              keyboardType: TextInputType.number,
              maxLength: 6,
              inputFormatters: [FilteringTextInputFormatter.digitsOnly],
              autofillHints: const [AutofillHints.oneTimeCode],
              decoration: const InputDecoration(labelText: '6-digit code', prefixIcon: Icon(Icons.pin_outlined)),
            ),
            const SizedBox(height: 6),
            TextField(
              key: const Key('signup-password'),
              controller: _passwordController,
              obscureText: _obscure,
              autofillHints: const [AutofillHints.newPassword],
              decoration: InputDecoration(
                labelText: 'Password (at least $_minPasswordLength characters)',
                prefixIcon: const Icon(Icons.lock_outline),
                suffixIcon: IconButton(
                  tooltip: _obscure ? 'Show password' : 'Hide password',
                  icon: Icon(_obscure ? Icons.visibility_outlined : Icons.visibility_off_outlined),
                  onPressed: () => setState(() => _obscure = !_obscure),
                ),
              ),
            ),
            const SizedBox(height: 14),
            TextField(
              key: const Key('signup-confirm'),
              controller: _confirmController,
              obscureText: _obscure,
              autofillHints: const [AutofillHints.newPassword],
              onSubmitted: (_) => _loading ? null : _createAccount(),
              decoration: const InputDecoration(labelText: 'Confirm password', prefixIcon: Icon(Icons.lock_outline)),
            ),
          ],
          if (_info != null && _error == null)
            Padding(padding: const EdgeInsets.only(top: 14), child: Text(_info!, style: theme.textTheme.bodySmall)),
          if (_error != null)
            Padding(
              padding: const EdgeInsets.only(top: 14),
              child: Text(_error!, key: const Key('signup-error'), style: TextStyle(color: theme.colorScheme.error)),
            ),
          const SizedBox(height: 20),
          FilledButton(
            key: const Key('signup-submit'),
            onPressed: _loading ? null : (verifying ? _createAccount : _sendCode),
            style: FilledButton.styleFrom(padding: const EdgeInsets.symmetric(vertical: 14)),
            child: Text(_loading ? 'Please wait…' : (verifying ? 'Create account' : 'Send code')),
          ),
          if (verifying)
            TextButton(
              onPressed: _loading
                  ? null
                  : () => setState(() {
                        _step = _SignupStep.details;
                        _otpController.clear();
                        _info = null;
                      }),
              child: const Text('Change number or email'),
            ),
        ],
      ),
    );
  }
}
