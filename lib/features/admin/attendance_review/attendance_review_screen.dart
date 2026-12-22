import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/api/api_error.dart';
import '../../../core/theme/app_theme.dart';
import 'attendance_review_data.dart';

Color _percentColor(double percent, int threshold) =>
    percent < threshold ? AppColors.danger : (percent < threshold + 10 ? AppColors.warning : AppColors.success);

/// Admin: attendance per class and the students below the threshold.
class AttendanceReviewScreen extends ConsumerStatefulWidget {
  const AttendanceReviewScreen({super.key});

  @override
  ConsumerState<AttendanceReviewScreen> createState() => _AttendanceReviewScreenState();
}

class _AttendanceReviewScreenState extends ConsumerState<AttendanceReviewScreen> {
  int _threshold = 75;

  @override
  Widget build(BuildContext context) {
    final review = ref.watch(attendanceReviewProvider(_threshold));
    return DefaultTabController(
      length: 2,
      child: Scaffold(
        appBar: AppBar(
          title: const Text('Attendance review'),
          actions: [
            PopupMenuButton<int>(
              tooltip: 'Threshold',
              initialValue: _threshold,
              onSelected: (value) => setState(() => _threshold = value),
              itemBuilder: (context) => [for (final t in const [65, 75, 85]) PopupMenuItem(value: t, child: Text('Below $t%'))],
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 16),
                child: Row(children: [const Icon(Icons.tune), const SizedBox(width: 4), Text('$_threshold%')]),
              ),
            ),
          ],
          bottom: TabBar(tabs: [
            const Tab(text: 'Classes'),
            Tab(text: review.maybeWhen(data: (r) => 'Below $_threshold% (${r.belowThreshold.length})', orElse: () => 'Below $_threshold%')),
          ]),
        ),
        body: review.when(
          loading: () => const Center(child: CircularProgressIndicator()),
          error: (error, _) => Center(child: Text(apiErrorMessage(error))),
          data: (data) => TabBarView(children: [
            ListView(children: [
              // Classes with attendance first, lowest average at the top.
              for (final c in [...data.classes]
                ..sort((a, b) => a.averagePercent == null
                    ? (b.averagePercent == null ? 0 : 1)
                    : (b.averagePercent == null ? -1 : a.averagePercent!.compareTo(b.averagePercent!))))
                ListTile(
                  title: Text(c.label),
                  subtitle: Text(c.averagePercent == null
                      ? '${c.students} students • no attendance taken yet'
                      : '${c.students} students • ${c.belowThreshold} below $_threshold%'),
                  trailing: c.averagePercent == null
                      ? const Text('—')
                      : Text('${c.averagePercent!.toStringAsFixed(1)}%',
                          style: TextStyle(fontWeight: FontWeight.w700, color: _percentColor(c.averagePercent!, _threshold))),
                  onTap: () => Navigator.of(context).push(MaterialPageRoute(
                    builder: (_) => ClassAttendanceScreen(sectionId: c.sectionId, threshold: _threshold),
                  )),
                ),
            ]),
            data.belowThreshold.isEmpty
                ? Center(child: Text('No student is below $_threshold%.'))
                : ListView(children: [
                    for (final s in data.belowThreshold)
                      ListTile(
                        title: Text(s.fullName),
                        subtitle: Text('${s.studentNumber} • ${s.classLabel ?? ''} • ${s.attended}/${s.total} classes'),
                        trailing: Text('${s.percent.toStringAsFixed(1)}%',
                            style: TextStyle(fontWeight: FontWeight.w700, color: _percentColor(s.percent, _threshold))),
                      ),
                  ]),
          ]),
        ),
      ),
    );
  }
}

/// Drill-down: one class, by student (lowest first) and by subject.
class ClassAttendanceScreen extends ConsumerWidget {
  const ClassAttendanceScreen({super.key, required this.sectionId, required this.threshold});

  final String sectionId;
  final int threshold;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final detail = ref.watch(classAttendanceProvider(sectionId));
    return Scaffold(
      appBar: AppBar(title: Text(detail.value?.label ?? 'Class attendance')),
      body: detail.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (error, _) => Center(child: Text(apiErrorMessage(error))),
        data: (data) => ListView(padding: const EdgeInsets.all(16), children: [
          Text('By subject', style: Theme.of(context).textTheme.titleMedium),
          if (data.bySubject.isEmpty) const Padding(padding: EdgeInsets.all(8), child: Text('No attendance taken yet.')),
          for (final s in data.bySubject)
            ListTile(
              dense: true,
              title: Text(s.subjectName),
              subtitle: LinearProgressIndicator(value: s.total == 0 ? 0 : s.attended / s.total, color: _percentColor(s.percent, threshold)),
              trailing: Text('${s.percent.toStringAsFixed(1)}%'),
            ),
          const SizedBox(height: 16),
          Text('Students', style: Theme.of(context).textTheme.titleMedium),
          for (final s in data.students)
            ListTile(
              dense: true,
              title: Text(s.fullName),
              subtitle: Text('${s.studentNumber} • ${s.attended}/${s.total} classes'),
              trailing: Text(s.total == 0 ? '—' : '${s.percent.toStringAsFixed(1)}%',
                  style: TextStyle(fontWeight: FontWeight.w700, color: s.total == 0 ? null : _percentColor(s.percent, threshold))),
            ),
        ]),
      ),
    );
  }
}
