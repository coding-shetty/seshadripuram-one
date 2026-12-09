import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../../core/theme/app_theme.dart';
import '../../../../core/widgets/dashboard_components.dart';
import '../../../../core/widgets/user_profile_sheet.dart';
import '../../../academic/presentation/academic_providers.dart';
import '../../../academic/presentation/live_academic_sections.dart';
import '../../../auth/presentation/auth_providers.dart';

class StudentDashboardScreen extends ConsumerWidget {
  const StudentDashboardScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final user = ref.watch(currentUserProvider);
    final displayName = user?.name.isNotEmpty == true ? user!.name : 'Student';
    final roleSubtitle = user != null ? 'Student • ${user.institutionId}' : 'Student portal';
    final initial = displayName.isNotEmpty ? displayName[0].toUpperCase() : 'S';

    final attendanceAsync = ref.watch(attendanceProvider);
    final attendanceValue = attendanceAsync.when(
      data: (summary) => summary.overall.totalClasses > 0
          ? '${summary.overall.percentage.toStringAsFixed(1)}%'
          : 'No records',
      loading: () => '...',
      error: (_, _) => '--',
    );

    final gradesAsync = ref.watch(studentGradesProvider);
    final gradesValue = gradesAsync.when(
      data: (grades) => grades.totalMaxMarks > 0
          ? '${grades.percentage.toStringAsFixed(1)}%'
          : 'Active',
      loading: () => '...',
      error: (_, _) => '--',
    );

    return DashboardShell(
      title: 'Good morning, $displayName',
      subtitle: roleSubtitle,
      actions: [
        IconButton(
          onPressed: () => context.push('/student/announcements'),
          icon: const Icon(Icons.notifications_none),
          tooltip: 'Notifications',
        ),
        Tooltip(
          message: 'My Profile',
          child: InkWell(
            onTap: () => showUserProfileSheet(context, ref),
            borderRadius: BorderRadius.circular(20),
            child: CircleAvatar(
              backgroundColor: AppColors.gold500,
              child: Text(initial, style: const TextStyle(color: AppColors.purple950, fontWeight: FontWeight.w800)),
            ),
          ),
        ),
      ],
      child: LayoutBuilder(
        builder: (context, constraints) {
          final wide = constraints.maxWidth >= 720;
          final stats = Wrap(
            spacing: AppSpacing.sm,
            runSpacing: AppSpacing.sm,
            children: [
              SizedBox(
                width: 180,
                child: StatCard(
                  label: 'Attendance',
                  value: attendanceValue,
                  icon: Icons.event_available,
                  accent: AppColors.success,
                  onTap: () => context.push('/student/attendance'),
                ),
              ),
              SizedBox(
                width: 180,
                child: StatCard(
                  label: 'Grade Card',
                  value: gradesValue,
                  icon: Icons.auto_graph_outlined,
                  accent: AppColors.gold500,
                  onTap: () => context.push('/student/marks'),
                ),
              ),
              SizedBox(
                width: 180,
                child: StatCard(
                  label: 'Full Timetable',
                  value: 'Live',
                  icon: Icons.schedule,
                  accent: AppColors.warning,
                  onTap: () => context.push('/student/timetable'),
                ),
              ),
              SizedBox(
                width: 180,
                child: StatCard(
                  label: 'Assignments',
                  value: 'Due dates',
                  icon: Icons.assignment_outlined,
                  accent: AppColors.crimson,
                  onTap: () => context.push('/student/assignments'),
                ),
              ),
              SizedBox(
                width: 180,
                child: StatCard(
                  label: 'Leave & OD',
                  value: 'Apply',
                  icon: Icons.event_note_outlined,
                  accent: AppColors.purple700,
                  onTap: () => context.push('/student/leaves'),
                ),
              ),
              SizedBox(
                width: 180,
                child: StatCard(
                  label: 'Class Hub',
                  value: 'Group',
                  icon: Icons.groups_outlined,
                  accent: AppColors.purple700,
                  onTap: () => context.push('/student/class-hub'),
                ),
              ),
              SizedBox(
                width: 180,
                child: StatCard(
                  label: 'Subject Notes',
                  value: 'Materials',
                  icon: Icons.menu_book_outlined,
                  accent: AppColors.gold500,
                  onTap: () => context.push('/student/resources'),
                ),
              ),
            ],
          );
          const schedule = LiveTimetableSection(limit: 2);
          const announcements = LiveAnnouncementsSection(limit: 2);

          final explore = Wrap(spacing: AppSpacing.sm, runSpacing: AppSpacing.sm, children: [
            FilledButton.tonalIcon(onPressed: () => context.push('/student/class-hub'), icon: const Icon(Icons.groups_outlined), label: const Text('Class Hub (Group)')),
            FilledButton.tonalIcon(onPressed: () => context.push('/student/resources'), icon: const Icon(Icons.menu_book_outlined), label: const Text('Subject Notes & Resources')),
            OutlinedButton.icon(onPressed: () => context.push('/student/marks'), icon: const Icon(Icons.auto_graph_outlined), label: const Text('Internal Marks & Grades')),
            OutlinedButton.icon(onPressed: () => context.push('/student/leaves'), icon: const Icon(Icons.event_note_outlined), label: const Text('Leave & OD Requests')),
            OutlinedButton.icon(onPressed: () => context.push('/student/attendance'), icon: const Icon(Icons.event_available), label: const Text('Attendance')),
            OutlinedButton.icon(onPressed: () => context.push('/student/timetable'), icon: const Icon(Icons.calendar_month_outlined), label: const Text('Full timetable')),
            OutlinedButton.icon(onPressed: () => context.push('/student/announcements'), icon: const Icon(Icons.campaign_outlined), label: const Text('All notices')),
          ]);
          if (!wide) {
            return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              stats,
              const SizedBox(height: AppSpacing.xl),
              schedule,
              const SizedBox(height: AppSpacing.xl),
              announcements,
              const SizedBox(height: AppSpacing.xl),
              Text('Explore', style: Theme.of(context).textTheme.titleLarge),
              const SizedBox(height: AppSpacing.sm),
              explore,
            ]);
          }
          return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            stats,
            const SizedBox(height: AppSpacing.xl),
            const Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Expanded(child: schedule),
              SizedBox(width: AppSpacing.lg),
              Expanded(child: announcements),
            ]),
            const SizedBox(height: AppSpacing.xl),
            Text('Explore', style: Theme.of(context).textTheme.titleLarge),
            const SizedBox(height: AppSpacing.sm),
            explore,
          ]);
        },
      ),
    );
  }
}
