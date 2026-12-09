import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../theme/app_theme.dart';
import '../../features/auth/domain/user_role.dart';
import '../../features/auth/presentation/auth_providers.dart';

/// Displays the User Profile bottom sheet or dialog across all roles
void showUserProfileSheet(BuildContext context, WidgetRef ref) {
  final user = ref.read(currentUserProvider);
  final theme = Theme.of(context);

  final roleName = switch (user?.role) {
    UserRole.student => 'STUDENT',
    UserRole.teacher => 'FACULTY MEMBER',
    UserRole.admin => 'SYSTEM ADMINISTRATOR',
    null => 'USER',
  };

  final roleColor = switch (user?.role) {
    UserRole.student => AppColors.purple800,
    UserRole.teacher => AppColors.gold500,
    UserRole.admin => AppColors.danger,
    null => AppColors.muted,
  };

  showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    shape: const RoundedRectangleBorder(
      borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
    ),
    builder: (ctx) {
      return SafeArea(
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 24.0, vertical: 20.0),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              // Drag handle
              Container(
                width: 44,
                height: 4,
                decoration: BoxDecoration(
                  color: Colors.grey.withAlpha(80),
                  borderRadius: BorderRadius.circular(2),
                ),
              ),
              const SizedBox(height: 20),

              // Avatar & Role badge
              Stack(
                alignment: Alignment.bottomRight,
                children: [
                  CircleAvatar(
                    radius: 40,
                    backgroundColor: AppColors.purple900,
                    child: Text(
                      user?.name.isNotEmpty == true ? user!.name[0].toUpperCase() : 'U',
                      style: const TextStyle(fontSize: 32, fontWeight: FontWeight.w800, color: AppColors.gold300),
                    ),
                  ),
                  Container(
                    padding: const EdgeInsets.all(4),
                    decoration: const BoxDecoration(
                      color: Colors.white,
                      shape: BoxShape.circle,
                    ),
                    child: const Icon(Icons.verified, size: 20, color: AppColors.success),
                  ),
                ],
              ),
              const SizedBox(height: 12),

              // Name & Role Tag
              Text(
                user?.name.isNotEmpty == true ? user!.name : 'User',
                style: theme.textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.bold),
              ),
              const SizedBox(height: 6),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 3),
                decoration: BoxDecoration(
                  color: roleColor.withAlpha(25),
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: roleColor.withAlpha(80)),
                ),
                child: Text(
                  roleName,
                  style: TextStyle(
                    color: roleColor,
                    fontSize: 12,
                    fontWeight: FontWeight.w800,
                    letterSpacing: 0.6,
                  ),
                ),
              ),
              const SizedBox(height: 20),
              const Divider(height: 1),
              const SizedBox(height: 16),

              // User Info Tiles
              ListTile(
                dense: true,
                leading: const Icon(Icons.badge_outlined, color: AppColors.gold500),
                title: const Text('Institution ID / USN'),
                subtitle: Text(
                  user?.institutionId ?? '--',
                  style: const TextStyle(fontWeight: FontWeight.w600),
                ),
              ),
              const ListTile(
                dense: true,
                leading: Icon(Icons.account_balance_outlined, color: AppColors.gold500),
                title: Text('Campus'),
                subtitle: Text(
                  'Seshadripuram College, Bengaluru',
                  style: TextStyle(fontWeight: FontWeight.w600),
                ),
              ),
              ListTile(
                dense: true,
                leading: const Icon(Icons.domain_verification, color: AppColors.gold500),
                title: const Text('Affiliation'),
                subtitle: Text(
                  user?.role == UserRole.student
                      ? 'Bachelor of Computer Applications • Semester 4'
                      : 'Department of Computer Applications',
                  style: const TextStyle(fontWeight: FontWeight.w600),
                ),
              ),
              const SizedBox(height: 16),

              // Quick Actions
              Row(
                children: [
                  Expanded(
                    child: OutlinedButton.icon(
                      onPressed: () {
                        Navigator.of(ctx).pop();
                        context.push('/settings');
                      },
                      icon: const Icon(Icons.settings_outlined, size: 18),
                      label: const Text('Settings'),
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: FilledButton.icon(
                      style: FilledButton.styleFrom(
                        backgroundColor: AppColors.danger,
                        foregroundColor: Colors.white,
                      ),
                      onPressed: () async {
                        Navigator.of(ctx).pop();
                        await ref.read(authRepositoryProvider).logout();
                      },
                      icon: const Icon(Icons.logout, size: 18),
                      label: const Text('Sign Out'),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 8),
            ],
          ),
        ),
      );
    },
  );
}
