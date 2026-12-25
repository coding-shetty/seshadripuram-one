import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/theme/app_theme.dart';
import '../../../core/widgets/app_back_button.dart';
import '../../admin/announcements/new_announcement_sheet.dart';
import '../../auth/domain/user_role.dart';
import '../../auth/presentation/auth_providers.dart';
import 'academic_providers.dart';
import 'live_academic_sections.dart';

class AcademicLiveScreen extends ConsumerWidget {
  const AcademicLiveScreen({required this.showTimetable, super.key});

  final bool showTimetable;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final title = showTimetable ? 'Class Timetable' : 'Announcements';

    final canPost = !showTimetable && ref.watch(currentUserProvider)?.role == UserRole.admin;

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
      floatingActionButton: canPost
          ? FloatingActionButton.extended(
              onPressed: () => showNewAnnouncementSheet(context),
              icon: const Icon(Icons.campaign_outlined),
              label: const Text('New announcement'),
            )
          : null,
      body: SafeArea(
        child: SingleChildScrollView(
          // Room at the bottom so the button never covers the last notice.
          padding: EdgeInsets.fromLTRB(AppSpacing.md, AppSpacing.lg, AppSpacing.md, canPost ? 96 : AppSpacing.lg),
          child: Center(
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 900),
              child: SizedBox(
                width: double.infinity,
                child: showTimetable ? const LiveTimetableSection() : const LiveAnnouncementsSection(),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
