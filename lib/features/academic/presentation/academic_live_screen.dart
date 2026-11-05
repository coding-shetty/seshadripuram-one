import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/theme/app_theme.dart';
import '../../../core/widgets/app_back_button.dart';
import 'academic_providers.dart';
import 'live_academic_sections.dart';

class AcademicLiveScreen extends ConsumerWidget {
  const AcademicLiveScreen({required this.showTimetable, super.key});

  final bool showTimetable;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final title = showTimetable ? 'Class Timetable' : 'Announcements & Notices';

    return Scaffold(
      appBar: AppBar(
        leading: const AppBackLeadingButton(),
        title: Text(title),
        actions: [
          IconButton(
            tooltip: 'Refresh',
            icon: const Icon(Icons.refresh),
            onPressed: () {
              if (showTimetable) {
                ref.invalidate(timetableProvider);
              } else {
                ref.invalidate(announcementsProvider);
              }
            },
          ),
        ],
      ),
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.symmetric(
            horizontal: AppSpacing.md,
            vertical: AppSpacing.lg,
          ),
          child: Center(
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 900),
              child: showTimetable ? const LiveTimetableSection() : const LiveAnnouncementsSection(),
            ),
          ),
        ),
      ),
    );
  }
}
