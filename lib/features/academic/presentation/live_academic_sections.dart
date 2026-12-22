import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/theme/app_theme.dart';
import '../../../core/widgets/dashboard_components.dart';
import '../domain/academic_models.dart';
import 'academic_detail_modals.dart';
import 'academic_providers.dart';

class LiveAnnouncementsSection extends ConsumerWidget {
  const LiveAnnouncementsSection({this.limit, super.key});

  final int? limit;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final announcements = ref.watch(announcementsProvider);
    return announcements.when(
      loading: () => const DashboardSection(title: 'Announcements', child: Center(child: CircularProgressIndicator())),
      error: (error, _) => DashboardSection(title: 'Announcements', child: Text('Announcements are unavailable right now.', style: Theme.of(context).textTheme.bodyMedium)),
      data: (items) {
        final visible = limit == null ? items : items.take(limit!).toList();
        return DashboardSection(
          title: 'Announcements',
          child: visible.isEmpty
              ? const Text('No announcements yet.')
              : Column(children: [
                  for (var index = 0; index < visible.length; index++) ...[
                    AnnouncementTile(
                      title: visible[index].title,
                      date: '${visible[index].category} • ${_dateLabel(visible[index].publishedAt)}',
                      onTap: () => showAnnouncementDetailModal(context, visible[index]),
                    ),
                    if (index < visible.length - 1) const SizedBox(height: AppSpacing.sm),
                  ],
                ]),
        );
      },
    );
  }
}

/// With [limit] (dashboards): today's periods only. Without: the whole week, by day.
class LiveTimetableSection extends ConsumerWidget {
  const LiveTimetableSection({this.limit, this.weekday, super.key});

  final int? limit;

  /// Overrides today's weekday (1 = Monday … 7 = Sunday); for tests.
  final int? weekday;

  static const _days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

  Widget _card(BuildContext context, TimetableEntry entry) => ScheduleCard(
        time: entry.startTime,
        subject: entry.subject,
        meta: [if (entry.room.isNotEmpty) entry.room, if (entry.teacherName.isNotEmpty) entry.teacherName].join(' • '),
        onTap: () => showTimetableDetailModal(context, entry),
      );

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final timetable = ref.watch(timetableProvider);
    final todayOnly = limit != null;
    final title = todayOnly ? 'Today’s schedule' : 'Weekly timetable';
    return timetable.when(
      loading: () => DashboardSection(title: title, child: const Center(child: CircularProgressIndicator())),
      error: (error, _) => DashboardSection(title: title, child: Text('The timetable is unavailable right now.', style: Theme.of(context).textTheme.bodyMedium)),
      data: (items) {
        if (items.isEmpty) return DashboardSection(title: title, child: const Text('No classes have been scheduled.'));
        if (todayOnly) {
          final today = weekday ?? DateTime.now().weekday;
          final visible = items.where((e) => e.dayOfWeek == today).take(limit!).toList();
          return DashboardSection(
            title: title,
            child: visible.isEmpty
                ? const Text('No classes today.')
                : Column(children: [
                    for (var index = 0; index < visible.length; index++) ...[
                      _card(context, visible[index]),
                      if (index < visible.length - 1) const SizedBox(height: AppSpacing.sm),
                    ],
                  ]),
          );
        }
        final days = (items.map((e) => e.dayOfWeek).toSet().toList()..sort());
        return DashboardSection(
          title: title,
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            for (final day in days) ...[
              Padding(
                padding: const EdgeInsets.only(top: AppSpacing.sm, bottom: AppSpacing.xs),
                child: Text(day >= 1 && day <= 7 ? _days[day - 1] : 'Day $day', style: Theme.of(context).textTheme.titleSmall),
              ),
              for (final entry in items.where((e) => e.dayOfWeek == day)) ...[
                _card(context, entry),
                const SizedBox(height: AppSpacing.sm),
              ],
            ],
          ]),
        );
      },
    );
  }
}

String _dateLabel(String value) {
  final parsed = DateTime.tryParse(value);
  if (parsed == null) return value;
  return '${parsed.day.toString().padLeft(2, '0')}/${parsed.month.toString().padLeft(2, '0')}/${parsed.year}';
}
