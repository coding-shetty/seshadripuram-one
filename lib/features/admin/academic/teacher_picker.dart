import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../presentation/admin_providers.dart';

/// Result of [pickTeacher]: `null` means the dialog was dismissed;
/// a result with `teacherId == null` means "no teacher".
class TeacherChoice {
  const TeacherChoice(this.teacherId);
  final String? teacherId;
}

/// Lets the admin choose an active teacher of the college (optionally "None").
Future<TeacherChoice?> pickTeacher(
  BuildContext context,
  WidgetRef ref, {
  required String title,
  String? currentTeacherId,
  bool allowNone = false,
}) async {
  final teachers = (await ref.read(adminTeachersProvider.future)).where((t) => t.isActive).toList()
    ..sort((a, b) => a.fullName.compareTo(b.fullName));
  if (!context.mounted) return null;
  if (teachers.isEmpty) {
    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(content: Text('Add teachers first (Admin → Faculty), then assign them here.')),
    );
    return null;
  }
  return showDialog<TeacherChoice>(
    context: context,
    builder: (context) {
      var query = '';
      return StatefulBuilder(builder: (context, setState) {
        final shown = teachers
            .where((t) => query.isEmpty || t.fullName.toLowerCase().contains(query) || t.employeeId.toLowerCase().contains(query))
            .toList();
        return AlertDialog(
          title: Text(title),
          content: SizedBox(
            width: 420,
            height: 420,
            child: Column(children: [
              TextField(
                autofocus: true,
                decoration: const InputDecoration(prefixIcon: Icon(Icons.search), hintText: 'Search by name or employee ID'),
                onChanged: (value) => setState(() => query = value.trim().toLowerCase()),
              ),
              const SizedBox(height: 8),
              Expanded(
                child: ListView(children: [
                  if (allowNone)
                    ListTile(
                      leading: const Icon(Icons.person_off_outlined),
                      title: const Text('No one'),
                      selected: currentTeacherId == null,
                      onTap: () => Navigator.pop(context, const TeacherChoice(null)),
                    ),
                  for (final teacher in shown)
                    ListTile(
                      leading: CircleAvatar(child: Text(teacher.fullName.isEmpty ? '?' : teacher.fullName[0])),
                      title: Text(teacher.fullName),
                      subtitle: Text([teacher.employeeId, if (teacher.department?.isNotEmpty == true) teacher.department!].join(' • ')),
                      selected: teacher.id == currentTeacherId,
                      trailing: teacher.id == currentTeacherId ? const Icon(Icons.check) : null,
                      onTap: () => Navigator.pop(context, TeacherChoice(teacher.id)),
                    ),
                ]),
              ),
            ]),
          ),
          actions: [TextButton(onPressed: () => Navigator.pop(context), child: const Text('Cancel'))],
        );
      });
    },
  );
}
