import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../features/auth/domain/user_role.dart';
import '../../features/auth/presentation/auth_providers.dart';

/// A universal, resilient back button for all subpages across all roles.
/// Pops the current route if possible, or gracefully falls back to the role dashboard.
class AppBackLeadingButton extends ConsumerWidget {
  const AppBackLeadingButton({this.fallbackRoute, super.key});

  final String? fallbackRoute;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return IconButton(
      icon: const Icon(Icons.arrow_back),
      tooltip: 'Back',
      onPressed: () {
        if (context.canPop()) {
          context.pop();
        } else {
          final user = ref.read(currentUserProvider);
          final target = fallbackRoute ?? switch (user?.role) {
            UserRole.student => '/student/dashboard',
            UserRole.teacher => '/teacher/dashboard',
            UserRole.admin => '/admin/dashboard',
            null => '/login',
          };
          context.go(target);
        }
      },
    );
  }
}
