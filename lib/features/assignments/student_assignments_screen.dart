import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api/api_error.dart';
import '../../core/theme/app_theme.dart';
import 'assignments_data.dart';

/// Student view: what is due, what is past due, and marks once graded.
class StudentAssignmentsScreen extends ConsumerWidget {
  const StudentAssignmentsScreen({super.key});

  String _marks(double value) => value == value.roundToDouble() ? value.toInt().toString() : value.toStringAsFixed(1);

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final assignments = ref.watch(myAssignmentsProvider);
    return Scaffold(
      appBar: AppBar(title: const Text('Assignments')),
      body: RefreshIndicator(
        onRefresh: () async => ref.refresh(myAssignmentsProvider.future),
        child: assignments.when(
          loading: () => const Center(child: CircularProgressIndicator()),
          error: (error, _) => ListView(children: [Padding(padding: const EdgeInsets.all(24), child: Text(apiErrorMessage(error)))]),
          data: (items) {
            if (items.isEmpty) {
              return ListView(children: const [
                SizedBox(height: 80),
                Icon(Icons.assignment_turned_in_outlined, size: 56),
                SizedBox(height: 12),
                Center(child: Text('No assignments yet.')),
              ]);
            }
            final groups = <String, List<StudentAssignment>>{
              'Due': items.where((a) => a.state == 'DUE').toList(),
              'Past due': items.where((a) => a.state == 'PAST_DUE').toList(),
              'Graded': items.where((a) => a.state == 'GRADED').toList(),
            };
            return ListView(
              padding: const EdgeInsets.all(16),
              children: [
                for (final entry in groups.entries)
                  if (entry.value.isNotEmpty) ...[
                    Padding(
                      padding: const EdgeInsets.only(top: 8, bottom: 4),
                      child: Text('${entry.key} (${entry.value.length})', style: Theme.of(context).textTheme.titleMedium),
                    ),
                    for (final a in entry.value)
                      Card(
                        child: ListTile(
                          leading: Icon(
                            switch (a.state) { 'GRADED' => Icons.check_circle_outline, 'PAST_DUE' => Icons.error_outline, _ => Icons.assignment_outlined },
                            color: switch (a.state) { 'GRADED' => AppColors.success, 'PAST_DUE' => AppColors.danger, _ => AppColors.purple700 },
                          ),
                          title: Text(a.title),
                          subtitle: Text([
                            '${a.subjectCode} • ${a.subjectName}',
                            'Due ${a.dueDate}',
                            if (a.description?.isNotEmpty == true) a.description!,
                          ].join('\n')),
                          isThreeLine: true,
                          trailing: a.marksObtained != null
                              ? Text('${_marks(a.marksObtained!)}/${_marks(a.maxMarks)}', style: Theme.of(context).textTheme.titleMedium)
                              : Text('/${_marks(a.maxMarks)}'),
                        ),
                      ),
                  ],
              ],
            );
          },
        ),
      ),
    );
  }
}
