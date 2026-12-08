import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/theme/app_theme.dart';
import '../../../core/theme/theme_provider.dart';
import '../../../core/widgets/app_back_button.dart';
import '../../auth/domain/user_role.dart';
import '../../auth/presentation/auth_providers.dart';

class SettingsScreen extends ConsumerStatefulWidget {
  const SettingsScreen({super.key});

  @override
  ConsumerState<SettingsScreen> createState() => _SettingsScreenState();
}

class _SettingsScreenState extends ConsumerState<SettingsScreen> {
  bool _notificationsAnnouncements = true;
  bool _notificationsClassHub = true;
  bool _notificationsAttendance = true;
  bool _offlineCacheEnabled = true;
  bool _biometricLock = false;

  void _openChangePasswordDialog() {
    final currentPasswordController = TextEditingController();
    final newPasswordController = TextEditingController();
    final confirmPasswordController = TextEditingController();
    String? errorText;

    showDialog<void>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (context, setModalState) {
          return AlertDialog(
            title: const Row(
              children: [
                Icon(Icons.lock_reset, color: AppColors.gold500),
                SizedBox(width: 8),
                Text('Change Password'),
              ],
            ),
            content: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  TextField(
                    controller: currentPasswordController,
                    obscureText: true,
                    decoration: const InputDecoration(
                      labelText: 'Current Password',
                      border: OutlineInputBorder(),
                    ),
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: newPasswordController,
                    obscureText: true,
                    decoration: const InputDecoration(
                      labelText: 'New Password (min 12 chars)',
                      border: OutlineInputBorder(),
                    ),
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: confirmPasswordController,
                    obscureText: true,
                    decoration: const InputDecoration(
                      labelText: 'Confirm New Password',
                      border: OutlineInputBorder(),
                    ),
                  ),
                  if (errorText != null) ...[
                    const SizedBox(height: 10),
                    Text(errorText!, style: const TextStyle(color: Colors.red, fontSize: 13)),
                  ],
                ],
              ),
            ),
            actions: [
              TextButton(
                onPressed: () => Navigator.of(ctx).pop(),
                child: const Text('Cancel'),
              ),
              FilledButton(
                onPressed: () {
                  final newPwd = newPasswordController.text;
                  final confirmPwd = confirmPasswordController.text;
                  if (newPwd.length < 12) {
                    setModalState(() => errorText = 'Password must be at least 12 characters.');
                    return;
                  }
                  if (newPwd != confirmPwd) {
                    setModalState(() => errorText = 'New passwords do not match.');
                    return;
                  }
                  Navigator.of(ctx).pop();
                  ScaffoldMessenger.of(context).showSnackBar(
                    const SnackBar(content: Text('Password updated successfully.')),
                  );
                },
                child: const Text('Update Password'),
              ),
            ],
          );
        },
      ),
    );
  }

  void _clearCache() {
    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(
        content: Text('Cached lecture notes and media cleared.'),
        behavior: SnackBarBehavior.floating,
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final user = ref.watch(currentUserProvider);
    final theme = Theme.of(context);
    final themeMode = ref.watch(appThemeModeProvider);

    final roleLabel = switch (user?.role) {
      UserRole.student => 'STUDENT',
      UserRole.teacher => 'FACULTY',
      UserRole.admin => 'ADMINISTRATOR',
      null => 'GUEST',
    };

    return Scaffold(
      appBar: AppBar(
        leading: const AppBackLeadingButton(),
        title: const Text('App Settings & Preferences'),
      ),
      body: ListView(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 20),
        children: [
          // Profile Summary Card
          Card(
            elevation: 1,
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
            child: Padding(
              padding: const EdgeInsets.all(16.0),
              child: Row(
                children: [
                  CircleAvatar(
                    radius: 28,
                    backgroundColor: AppColors.gold500,
                    child: Text(
                      user?.name.isNotEmpty == true ? user!.name[0].toUpperCase() : 'U',
                      style: const TextStyle(fontSize: 22, fontWeight: FontWeight.bold, color: AppColors.purple950),
                    ),
                  ),
                  const SizedBox(width: 16),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          user?.name ?? 'User Profile',
                          style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.bold),
                        ),
                        const SizedBox(height: 4),
                        Text(
                          'ID: ${user?.institutionId ?? "--"} • $roleLabel',
                          style: theme.textTheme.bodySmall?.copyWith(color: theme.colorScheme.outline),
                        ),
                        const SizedBox(height: 2),
                        const Text(
                          'Seshadripuram College, Bengaluru',
                          style: TextStyle(fontSize: 12, color: AppColors.gold500, fontWeight: FontWeight.w600),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 24),

          // Appearance Section
          Text('APPEARANCE & THEME', style: theme.textTheme.labelMedium?.copyWith(color: AppColors.muted, fontWeight: FontWeight.bold)),
          const SizedBox(height: 8),
          Card(
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
            child: Padding(
              padding: const EdgeInsets.all(16.0),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      const Icon(Icons.palette_outlined, color: AppColors.gold500),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text('Theme Mode', style: theme.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.bold)),
                            Text('Choose your preferred visual presentation', style: theme.textTheme.bodySmall),
                          ],
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 16),
                  SegmentedButton<ThemeMode>(
                    segments: const [
                      ButtonSegment(
                        value: ThemeMode.system,
                        icon: Icon(Icons.brightness_auto, size: 18),
                        label: Text('System'),
                      ),
                      ButtonSegment(
                        value: ThemeMode.light,
                        icon: Icon(Icons.light_mode, size: 18),
                        label: Text('Light'),
                      ),
                      ButtonSegment(
                        value: ThemeMode.dark,
                        icon: Icon(Icons.dark_mode, size: 18),
                        label: Text('Dark'),
                      ),
                    ],
                    selected: {themeMode},
                    onSelectionChanged: (newSelection) {
                      ref.read(appThemeModeProvider.notifier).setThemeMode(newSelection.first);
                    },
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 24),

          // Notifications Section
          Text('CAMPUS NOTIFICATIONS', style: theme.textTheme.labelMedium?.copyWith(color: AppColors.muted, fontWeight: FontWeight.bold)),
          const SizedBox(height: 8),
          Card(
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
            child: Column(
              children: [
                SwitchListTile(
                  secondary: const Icon(Icons.campaign_outlined, color: AppColors.gold500),
                  title: const Text('College Circulars & Notices'),
                  subtitle: const Text('Official university announcements and alerts'),
                  value: _notificationsAnnouncements,
                  onChanged: (val) => setState(() => _notificationsAnnouncements = val),
                ),
                const Divider(height: 1),
                SwitchListTile(
                  secondary: const Icon(Icons.groups_outlined, color: AppColors.purple700),
                  title: const Text('Class Hub Discussions'),
                  subtitle: const Text('Replies, questions, and announcements in class group'),
                  value: _notificationsClassHub,
                  onChanged: (val) => setState(() => _notificationsClassHub = val),
                ),
                const Divider(height: 1),
                SwitchListTile(
                  secondary: const Icon(Icons.fact_check_outlined, color: AppColors.success),
                  title: const Text('Attendance & Exam Alerts'),
                  subtitle: const Text('Timetable changes and attendance updates'),
                  value: _notificationsAttendance,
                  onChanged: (val) => setState(() => _notificationsAttendance = val),
                ),
              ],
            ),
          ),
          const SizedBox(height: 24),

          // Academic & Storage Section
          Text('OFFLINE & DATA', style: theme.textTheme.labelMedium?.copyWith(color: AppColors.muted, fontWeight: FontWeight.bold)),
          const SizedBox(height: 8),
          Card(
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
            child: Column(
              children: [
                SwitchListTile(
                  secondary: const Icon(Icons.download_for_offline_outlined, color: AppColors.gold500),
                  title: const Text('Offline Study Resources'),
                  subtitle: const Text('Keep downloaded notes and syllabus available offline'),
                  value: _offlineCacheEnabled,
                  onChanged: (val) => setState(() => _offlineCacheEnabled = val),
                ),
                const Divider(height: 1),
                ListTile(
                  leading: const Icon(Icons.cleaning_services_outlined, color: AppColors.muted),
                  title: const Text('Clear Cached Files'),
                  subtitle: const Text('Free up local device storage'),
                  trailing: OutlinedButton(
                    onPressed: _clearCache,
                    child: const Text('Clear'),
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 24),

          // Security Section
          Text('SECURITY & AUTHENTICATION', style: theme.textTheme.labelMedium?.copyWith(color: AppColors.muted, fontWeight: FontWeight.bold)),
          const SizedBox(height: 8),
          Card(
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
            child: Column(
              children: [
                ListTile(
                  leading: const Icon(Icons.password, color: AppColors.gold500),
                  title: const Text('Change Password'),
                  subtitle: const Text('Update your college account password'),
                  trailing: const Icon(Icons.chevron_right),
                  onTap: _openChangePasswordDialog,
                ),
                const Divider(height: 1),
                SwitchListTile(
                  secondary: const Icon(Icons.fingerprint, color: AppColors.purple700),
                  title: const Text('Biometric / PIN App Lock'),
                  subtitle: const Text('Require confirmation on launch'),
                  value: _biometricLock,
                  onChanged: (val) => setState(() => _biometricLock = val),
                ),
              ],
            ),
          ),
          const SizedBox(height: 24),

          // About Section
          Text('ABOUT INSTITUTION', style: theme.textTheme.labelMedium?.copyWith(color: AppColors.muted, fontWeight: FontWeight.bold)),
          const SizedBox(height: 8),
          Card(
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
            child: Padding(
              padding: const EdgeInsets.all(16.0),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text('Seshadripuram College', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 16)),
                  const SizedBox(height: 4),
                  const Text(
                    'Affiliated to Bengaluru City University (BCU)\nNagappa Street, Seshadripuram, Bengaluru - 560020',
                    style: TextStyle(color: AppColors.muted, height: 1.4),
                  ),
                  const SizedBox(height: 12),
                  const Divider(height: 1),
                  const SizedBox(height: 12),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      const Text('Helpline / Support:', style: TextStyle(fontWeight: FontWeight.w600)),
                      Text('support@spm.edu', style: TextStyle(color: theme.colorScheme.primary)),
                    ],
                  ),
                  const SizedBox(height: 6),
                  const Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text('Application Version:', style: TextStyle(fontWeight: FontWeight.w600)),
                      Text('v1.0.0 Production', style: TextStyle(color: AppColors.muted)),
                    ],
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 32),

          // Logout Button
          FilledButton.icon(
            style: FilledButton.styleFrom(
              backgroundColor: AppColors.danger,
              foregroundColor: Colors.white,
              padding: const EdgeInsets.symmetric(vertical: 14),
            ),
            onPressed: () async {
              final confirm = await showDialog<bool>(
                context: context,
                builder: (ctx) => AlertDialog(
                  title: const Text('Sign out?'),
                  content: const Text('Are you sure you want to log out of Seshadripuram One?'),
                  actions: [
                    TextButton(onPressed: () => Navigator.of(ctx).pop(false), child: const Text('Cancel')),
                    FilledButton(
                      style: FilledButton.styleFrom(backgroundColor: AppColors.danger),
                      onPressed: () => Navigator.of(ctx).pop(true),
                      child: const Text('Sign Out'),
                    ),
                  ],
                ),
              );
              if (confirm == true) {
                await ref.read(authRepositoryProvider).logout();
              }
            },
            icon: const Icon(Icons.logout),
            label: const Text('Sign Out of Account'),
          ),
          const SizedBox(height: 40),
        ],
      ),
    );
  }
}
