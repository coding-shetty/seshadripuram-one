import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/config/app_config.dart';
import '../data/api_auth_repository.dart';
import '../data/auth_repository.dart';
import 'auth_providers.dart';
import 'password_reset_screen.dart';
import 'student_signup_screen.dart';

class LoginScreen extends ConsumerStatefulWidget {
  const LoginScreen({super.key});

  @override
  ConsumerState<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends ConsumerState<LoginScreen> {
  final _idController = TextEditingController();
  final _passwordController = TextEditingController();
  bool _loading = false;
  String? _error;

  bool _obscurePassword = true;

  @override
  void dispose() {
    _idController.dispose();
    _passwordController.dispose();
    super.dispose();
  }

  Future<void> _login() async {
    final id = _idController.text.trim();
    final pwd = _passwordController.text; // passwords are never trimmed
    if (id.isEmpty || pwd.isEmpty) {
      setState(() => _error = 'Please enter both ID/email and password.');
      return;
    }
    setState(() { _loading = true; _error = null; });
    try {
      await ref.read(authRepositoryProvider).login(id, pwd);
    } on AuthException catch (error) {
      if (mounted) setState(() => _error = error.message);
    } catch (error) {
      if (mounted) setState(() => _error = 'Sign in failed. Please try again.');
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  void _fillCredentials(String id, String roleName) {
    _idController.text = id;
    _passwordController.text = 'Password@1234';
    setState(() => _error = null);
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    body: SafeArea(child: Center(
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 440),
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(24),
          child: AutofillGroup(
            child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              const _CollegeHeader(),
              const SizedBox(height: 28),
              Text('Sign in', style: Theme.of(context).textTheme.headlineMedium?.copyWith(fontWeight: FontWeight.bold)),
              const SizedBox(height: 6),
              Text(
                'Enter your institution ID or email to access your portal.',
                style: Theme.of(context).textTheme.bodyMedium?.copyWith(color: Colors.grey[600]),
              ),
              const SizedBox(height: 16),
              if (AppConfig.enableDemoFeatures) Card(
                elevation: 0,
                color: Theme.of(context).colorScheme.surfaceContainerHighest.withAlpha(128),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Icon(Icons.touch_app_outlined, size: 16, color: Theme.of(context).colorScheme.primary),
                          const SizedBox(width: 6),
                          Text(
                            'Quick Demo Fill (Tap to fill credentials)',
                            style: Theme.of(context).textTheme.labelMedium?.copyWith(
                                  fontWeight: FontWeight.w600,
                                  color: Theme.of(context).colorScheme.primary,
                                ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 8),
                      Wrap(
                        spacing: 8,
                        runSpacing: 8,
                        children: [
                          ActionChip(
                            avatar: const Icon(Icons.school, size: 14),
                            label: const Text('Student'),
                            onPressed: _loading ? null : () => _fillCredentials('TEST-STUDENT-001', 'Student'),
                          ),
                          ActionChip(
                            avatar: const Icon(Icons.person, size: 14),
                            label: const Text('Teacher'),
                            onPressed: _loading ? null : () => _fillCredentials('TEST-TEACHER-001', 'Teacher'),
                          ),
                          ActionChip(
                            avatar: const Icon(Icons.admin_panel_settings, size: 14),
                            label: const Text('Admin'),
                            onPressed: _loading ? null : () => _fillCredentials('TEST-ADMIN-001', 'Admin'),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 16),
              TextField(
                controller: _idController,
                textInputAction: TextInputAction.next,
                autofillHints: const [AutofillHints.username],
                decoration: const InputDecoration(
                  labelText: 'College, student, or employee ID',
                  hintText: 'e.g. your register number or employee ID',
                  prefixIcon: Icon(Icons.badge_outlined),
                  border: OutlineInputBorder(),
                ),
              ),
              const SizedBox(height: 14),
              TextField(
                controller: _passwordController,
                obscureText: _obscurePassword,
                autofillHints: const [AutofillHints.password],
                onSubmitted: (_) => _loading ? null : _login(),
                decoration: InputDecoration(
                  labelText: 'Password',
                  prefixIcon: const Icon(Icons.lock_outline),
                  border: const OutlineInputBorder(),
                  suffixIcon: IconButton(
                    icon: Icon(_obscurePassword ? Icons.visibility_outlined : Icons.visibility_off_outlined),
                    onPressed: () => setState(() => _obscurePassword = !_obscurePassword),
                  ),
                ),
              ),
              if (_error != null)
                Container(
                  margin: const EdgeInsets.only(top: 14),
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: Theme.of(context).colorScheme.errorContainer,
                    borderRadius: BorderRadius.circular(8),
                  ),
                  child: Row(
                    children: [
                      Icon(Icons.error_outline, color: Theme.of(context).colorScheme.error, size: 20),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          _error!,
                          style: TextStyle(color: Theme.of(context).colorScheme.onErrorContainer),
                        ),
                      ),
                    ],
                  ),
                ),
              const SizedBox(height: 20),
              FilledButton(
                onPressed: _loading ? null : _login,
                style: FilledButton.styleFrom(padding: const EdgeInsets.symmetric(vertical: 14)),
                child: _loading
                    ? const SizedBox(
                        height: 20,
                        width: 20,
                        child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                      )
                    : const Text('Sign in', style: TextStyle(fontSize: 16, fontWeight: FontWeight.bold)),
              ),
              Align(
                alignment: Alignment.centerRight,
                child: TextButton(
                  onPressed: _loading ? null : () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => PasswordResetScreen(initialId: _idController.text.trim()))),
                  child: const Text('Forgot password?'),
                ),
              ),
              const SizedBox(height: 4),
              OutlinedButton.icon(
                key: const Key('student-signup'),
                onPressed: _loading ? null : () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const StudentSignupScreen())),
                icon: const Icon(Icons.school_outlined),
                label: const Text('New student? Create your account'),
              ),
              TextButton(
                onPressed: _loading ? null : () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const ActivationScreen())),
                child: const Text('Staff: activate your account'),
              ),
            ]),
          ),
        ),
      ),
    )),
  );
}

/// College logo and name shown above the sign-in form.
class _CollegeHeader extends StatelessWidget {
  const _CollegeHeader();

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Column(
      children: [
        Semantics(
          label: 'Seshadripuram Educational Trust logo',
          image: true,
          child: Image.asset('assets/branding/college_logo.png', height: 96, fit: BoxFit.contain),
        ),
        const SizedBox(height: 12),
        Text(
          'Seshadripuram One',
          textAlign: TextAlign.center,
          style: theme.textTheme.titleLarge?.copyWith(color: theme.colorScheme.primary, fontWeight: FontWeight.w800),
        ),
        const SizedBox(height: 2),
        Text(
          'Seshadripuram College, Bengaluru',
          textAlign: TextAlign.center,
          style: theme.textTheme.bodySmall?.copyWith(color: theme.colorScheme.onSurfaceVariant),
        ),
      ],
    );
  }
}

class ActivationScreen extends ConsumerStatefulWidget {
  const ActivationScreen({super.key});

  @override
  ConsumerState<ActivationScreen> createState() => _ActivationScreenState();
}

class _ActivationScreenState extends ConsumerState<ActivationScreen> {
  final _idController = TextEditingController();
  final _otpController = TextEditingController();
  final _passwordController = TextEditingController();
  int _step = 0;
  bool _loading = false;
  String? _error;
  ActivationGrant? _grant;

  @override
  void dispose() {
    _idController.dispose();
    _otpController.dispose();
    _passwordController.dispose();
    super.dispose();
  }

  Future<void> _continue() async {
    setState(() { _loading = true; _error = null; });
    final repository = ref.read(authRepositoryProvider);
    try {
      if (_step == 0) {
        await repository.requestActivation(_idController.text);
        if (mounted) setState(() => _step = 1);
      } else if (_step == 1) {
        final grant = await repository.verifyOtp(_idController.text, _otpController.text);
        if (mounted) setState(() { _grant = grant; _step = 2; });
      } else {
        await repository.setPassword(institutionId: _idController.text, activationGrant: _grant!.value, password: _passwordController.text);
        if (mounted) Navigator.of(context).pop();
      }
    } on AuthException catch (error) {
      if (mounted) setState(() => _error = error.message);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final labels = ['Verify your college ID', 'Enter the OTP', 'Set a password'];
    return Scaffold(
      appBar: AppBar(title: const Text('Activate account')),
      body: Center(child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 420),
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: AutofillGroup(
            child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Text(labels[_step], style: Theme.of(context).textTheme.headlineSmall),
              const SizedBox(height: 16),
              if (_step == 0)
                TextField(
                  controller: _idController,
                  autofillHints: const [AutofillHints.username],
                  decoration: const InputDecoration(labelText: 'College, student, or employee ID'),
                ),
              if (_step == 1)
                TextField(
                  controller: _otpController,
                  keyboardType: TextInputType.number,
                  maxLength: 6,
                  autofillHints: const [AutofillHints.oneTimeCode],
                  decoration: const InputDecoration(labelText: 'Six-digit OTP'),
                ),
              if (_step == 2)
                TextField(
                  controller: _passwordController,
                  obscureText: true,
                  autofillHints: const [AutofillHints.newPassword],
                  decoration: const InputDecoration(labelText: 'Password (at least 12 characters)'),
                ),
              if (_error != null) Padding(padding: const EdgeInsets.only(top: 12), child: Text(_error!, style: TextStyle(color: Theme.of(context).colorScheme.error))),
              const SizedBox(height: 20),
              FilledButton(onPressed: _loading ? null : _continue, child: Text(_loading ? 'Please wait…' : _step == 2 ? 'Activate account' : 'Continue')),
            ]),
          ),
        ),
      )),
    );
  }
}
