import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/api/api_error.dart';
import '../../../core/theme/app_theme.dart';
import 'admin_academic_data.dart';
import 'admin_class_detail_screen.dart';
import 'teacher_picker.dart';

/// Departments (with HODs) and every class with its room, class teacher and students.
class AdminClassesScreen extends ConsumerStatefulWidget {
  const AdminClassesScreen({super.key});

  @override
  ConsumerState<AdminClassesScreen> createState() => _AdminClassesScreenState();
}

class _AdminClassesScreenState extends ConsumerState<AdminClassesScreen> {
  String _programme = 'ALL';

  Future<void> _setHod(AdminDepartment department) async {
    final choice = await pickTeacher(context, ref, title: 'HOD of ${department.name}', currentTeacherId: department.hodTeacherId, allowNone: true);
    if (choice == null || !mounted) return;
    try {
      await ref.read(adminAcademicRepositoryProvider).setHod(department.id, choice.teacherId);
      ref.invalidate(adminClassesProvider);
      _toast(choice.teacherId == null ? 'HOD cleared.' : 'HOD updated.');
    } catch (error) {
      _toast(apiErrorMessage(error));
    }
  }

  void _toast(String text) {
    if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(text)));
  }

  @override
  Widget build(BuildContext context) {
    final overview = ref.watch(adminClassesProvider);
    final theme = Theme.of(context);
    return Scaffold(
      appBar: AppBar(title: const Text('Classes & departments')),
      body: RefreshIndicator(
        onRefresh: () async => ref.refresh(adminClassesProvider.future),
        child: overview.when(
          loading: () => const Center(child: CircularProgressIndicator()),
          error: (error, _) => ListView(children: [Padding(padding: const EdgeInsets.all(24), child: Text(apiErrorMessage(error)))]),
          data: (data) {
            if (data.classes.isEmpty) {
              return ListView(children: const [
                Padding(
                  padding: EdgeInsets.all(24),
                  child: Text('No classes yet. The college structure is loaded by the operator setup (npm run college:setup).'),
                ),
              ]);
            }
            final programmes = {for (final c in data.classes) c.programCode}.toList()..sort();
            final shown = data.classes.where((c) => _programme == 'ALL' || c.programCode == _programme).toList();
            final toConfirm = data.classes.fold<int>(0, (sum, c) => sum + c.needsReviewCount);
            final withoutTeacher = data.classes.where((c) => c.classTeacherId == null).length;
            return ListView(
              padding: const EdgeInsets.all(16),
              children: [
                if (toConfirm > 0 || withoutTeacher > 0)
                  Card(
                    color: AppColors.gold300.withValues(alpha: 0.35),
                    child: Padding(
                      padding: const EdgeInsets.all(12),
                      child: Text([
                        if (withoutTeacher > 0) '$withoutTeacher class${withoutTeacher == 1 ? '' : 'es'} without a class teacher.',
                        if (toConfirm > 0) '$toConfirm student${toConfirm == 1 ? '' : 's'} need their class confirmed (they sat in mixed exam rooms).',
                      ].join(' ')),
                    ),
                  ),
                const SizedBox(height: 8),
                Text('Departments', style: theme.textTheme.titleLarge),
                const SizedBox(height: 8),
                for (final department in data.departments)
                  Card(
                    child: ListTile(
                      leading: const Icon(Icons.account_balance_outlined),
                      title: Text(department.name),
                      subtitle: Text(department.hodName != null ? 'HOD: ${department.hodName}' : 'No HOD set'),
                      trailing: TextButton(onPressed: () => _setHod(department), child: Text(department.hodName == null ? 'Set HOD' : 'Change')),
                    ),
                  ),
                const SizedBox(height: 16),
                Text('Classes', style: theme.textTheme.titleLarge),
                const SizedBox(height: 8),
                Wrap(spacing: 8, runSpacing: 8, children: [
                  for (final code in ['ALL', ...programmes])
                    ChoiceChip(
                      label: Text(code == 'ALL' ? 'All' : code),
                      selected: _programme == code,
                      onSelected: (_) => setState(() => _programme = code),
                    ),
                ]),
                const SizedBox(height: 8),
                for (final item in shown) _ClassTile(item: item),
              ],
            );
          },
        ),
      ),
    );
  }
}

class _ClassTile extends StatelessWidget {
  const _ClassTile({required this.item});

  final AdminClass item;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Card(
      child: ListTile(
        key: Key('class-${item.sectionId}'),
        onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => AdminClassDetailScreen(sectionId: item.sectionId))),
        title: Text(item.label, style: theme.textTheme.titleMedium),
        subtitle: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          if (item.location.isNotEmpty) Text(item.location),
          Text(item.classTeacherName != null ? 'Class teacher: ${item.classTeacherName}' : 'No class teacher yet',
              style: item.classTeacherName == null ? const TextStyle(color: AppColors.crimson) : null),
        ]),
        isThreeLine: true,
        trailing: Column(mainAxisAlignment: MainAxisAlignment.center, crossAxisAlignment: CrossAxisAlignment.end, children: [
          Text('${item.studentCount}', style: theme.textTheme.titleMedium),
          const Text('students', style: TextStyle(fontSize: 11)),
          if (item.needsReviewCount > 0)
            Text('${item.needsReviewCount} to confirm', style: const TextStyle(fontSize: 11, color: AppColors.warning, fontWeight: FontWeight.w600)),
        ]),
      ),
    );
  }
}
