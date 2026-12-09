import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/api/api_error.dart';
import '../../../core/theme/app_theme.dart';
import '../presentation/admin_providers.dart';
import '../../timetable/timetable_editor_screen.dart';
import 'admin_academic_data.dart';
import 'teacher_picker.dart';

/// One class: its class teacher, students (move / confirm) and subjects (with teachers).
class AdminClassDetailScreen extends ConsumerStatefulWidget {
  const AdminClassDetailScreen({super.key, required this.sectionId});

  final String sectionId;

  @override
  ConsumerState<AdminClassDetailScreen> createState() => _AdminClassDetailScreenState();
}

class _AdminClassDetailScreenState extends ConsumerState<AdminClassDetailScreen> {
  AdminAcademicRepository get _repo => ref.read(adminAcademicRepositoryProvider);

  void _toast(String text) {
    if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(text)));
  }

  /// Runs a change, refreshes this class and the overview, and reports errors.
  Future<void> _change(Future<void> Function() action, String done) async {
    try {
      await action();
      ref.invalidate(adminClassDetailProvider(widget.sectionId));
      ref.invalidate(adminClassesProvider);
      _toast(done);
    } catch (error) {
      _toast(apiErrorMessage(error));
    }
  }

  Future<void> _changeClassTeacher(AdminClass info) async {
    final choice = await pickTeacher(context, ref, title: 'Class teacher of ${info.label}', currentTeacherId: info.classTeacherId);
    final teacherId = choice?.teacherId;
    if (teacherId == null) return;
    await _change(() => _repo.setClassTeacher(widget.sectionId, teacherId), 'Class teacher updated.');
  }

  Future<void> _moveStudent(AdminClassStudent student, AdminClass current) async {
    final overview = await ref.read(adminClassesProvider.future);
    if (!mounted) return;
    // Same programme and semester first: that is where a wrong section usually belongs.
    final options = overview.classes.where((c) => c.sectionId != current.sectionId).toList()
      ..sort((a, b) {
        int rank(AdminClass c) => c.programCode == current.programCode && c.semesterNumber == current.semesterNumber ? 0 : 1;
        return rank(a).compareTo(rank(b));
      });
    final target = await showDialog<AdminClass>(
      context: context,
      builder: (context) => SimpleDialog(
        title: Text('Move ${student.fullName} to…'),
        children: [
          for (final option in options)
            SimpleDialogOption(
              onPressed: () => Navigator.pop(context, option),
              child: Text(option.location.isEmpty ? option.label : '${option.label}  (${option.location})'),
            ),
        ],
      ),
    );
    if (target == null) return;
    await _change(() => _repo.moveStudent(student.studentId, target.sectionId), '${student.fullName} moved to ${target.label}.');
  }

  Future<void> _addSubject(AdminClass info) async {
    final added = await showDialog<bool>(
      context: context,
      builder: (_) => _AddSubjectDialog(info: info),
    );
    if (added == true) {
      ref.invalidate(adminClassDetailProvider(widget.sectionId));
      _toast('Subject added.');
    }
  }

  Future<void> _subjectTeacher(AdminClassSubject subject) async {
    final choice = await pickTeacher(context, ref, title: 'Who teaches ${subject.name}?', currentTeacherId: subject.teacherId, allowNone: true);
    if (choice == null) return;
    await _change(() => _repo.setSubjectTeacher(subject.offeringId, choice.teacherId), 'Subject teacher updated.');
  }

  Future<void> _removeSubject(AdminClassSubject subject) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text('Remove ${subject.code} from this class?'),
        content: const Text('Past attendance and marks are kept. You can add the subject again later.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context, false), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.pop(context, true), child: const Text('Remove')),
        ],
      ),
    );
    if (confirmed != true) return;
    await _change(() => _repo.removeSubjectFromClass(subject.offeringId), 'Subject removed.');
  }

  @override
  Widget build(BuildContext context) {
    final detail = ref.watch(adminClassDetailProvider(widget.sectionId));
    return detail.when(
      loading: () => Scaffold(appBar: AppBar(), body: const Center(child: CircularProgressIndicator())),
      error: (error, _) => Scaffold(appBar: AppBar(), body: Center(child: Text(apiErrorMessage(error)))),
      data: (data) => DefaultTabController(
        length: 2,
        child: Scaffold(
          appBar: AppBar(
            title: Text(data.info.label),
            actions: [
              TextButton.icon(
                style: TextButton.styleFrom(foregroundColor: Colors.white),
                onPressed: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => TimetableEditorScreen(sectionId: widget.sectionId))),
                icon: const Icon(Icons.calendar_view_week_outlined),
                label: const Text('Timetable'),
              ),
            ],
            bottom: TabBar(tabs: [
              Tab(text: 'Students (${data.students.length})'),
              Tab(text: 'Subjects (${data.subjects.length})'),
            ]),
          ),
          floatingActionButton: Builder(
            builder: (context) => FloatingActionButton.extended(
              onPressed: () => _addSubject(data.info),
              icon: const Icon(Icons.add),
              label: const Text('Add subject'),
            ),
          ),
          body: Column(children: [
            ListTile(
              tileColor: Theme.of(context).colorScheme.surfaceContainerHighest,
              leading: const Icon(Icons.meeting_room_outlined),
              title: Text(data.info.classTeacherName != null ? 'Class teacher: ${data.info.classTeacherName}' : 'No class teacher yet'),
              subtitle: data.info.location.isEmpty ? null : Text(data.info.location),
              trailing: TextButton(
                key: const Key('change-class-teacher'),
                onPressed: () => _changeClassTeacher(data.info),
                child: Text(data.info.classTeacherId == null ? 'Assign' : 'Change'),
              ),
            ),
            Expanded(
              child: TabBarView(children: [
                _students(data),
                _subjects(data),
              ]),
            ),
          ]),
        ),
      ),
    );
  }

  Widget _students(AdminClassDetail data) {
    if (data.students.isEmpty) return const Center(child: Text('No students in this class yet.'));
    return ListView.builder(
      padding: const EdgeInsets.only(bottom: 88),
      itemCount: data.students.length,
      itemBuilder: (context, index) {
        final student = data.students[index];
        return ListTile(
          title: Text(student.fullName),
          subtitle: Text('${student.studentNumber} • ${student.statusLabel}'),
          leading: student.needsReview
              ? const Tooltip(message: 'Class to confirm', child: Icon(Icons.help_outline, color: AppColors.warning))
              : const Icon(Icons.person_outline),
          trailing: PopupMenuButton<String>(
            onSelected: (value) => value == 'move'
                ? _moveStudent(student, data.info)
                : _change(() => _repo.confirmStudentClass(student.studentId), 'Class confirmed for ${student.fullName}.'),
            itemBuilder: (context) => [
              if (student.needsReview) const PopupMenuItem(value: 'confirm', child: Text('Confirm this class')),
              const PopupMenuItem(value: 'move', child: Text('Move to another class')),
            ],
          ),
        );
      },
    );
  }

  Widget _subjects(AdminClassDetail data) {
    if (data.subjects.isEmpty) {
      return const Center(
        child: Padding(
          padding: EdgeInsets.all(24),
          child: Text('No subjects yet. Use "Add subject" to add this semester\'s subjects and who teaches them.', textAlign: TextAlign.center),
        ),
      );
    }
    return ListView(
      padding: const EdgeInsets.only(bottom: 88),
      children: [
        for (final subject in data.subjects)
          ListTile(
            leading: const Icon(Icons.menu_book_outlined),
            title: Text('${subject.code} • ${subject.name}'),
            subtitle: Text(subject.teacherName != null ? 'Teacher: ${subject.teacherName}' : 'No teacher yet',
                style: subject.teacherName == null ? const TextStyle(color: AppColors.crimson) : null),
            onTap: () => _subjectTeacher(subject),
            trailing: IconButton(
              tooltip: 'Remove from class',
              icon: const Icon(Icons.remove_circle_outline),
              onPressed: () => _removeSubject(subject),
            ),
          ),
      ],
    );
  }
}

/// Add an existing subject of the department, or create a new one, with an optional teacher.
class _AddSubjectDialog extends ConsumerStatefulWidget {
  const _AddSubjectDialog({required this.info});

  final AdminClass info;

  @override
  ConsumerState<_AddSubjectDialog> createState() => _AddSubjectDialogState();
}

class _AddSubjectDialogState extends ConsumerState<_AddSubjectDialog> {
  final _code = TextEditingController();
  final _name = TextEditingController();
  final _credits = TextEditingController();
  List<AdminSubject>? _existing;
  String? _subjectId; // null = create new
  TeacherChoice _teacher = const TeacherChoice(null);
  String? _teacherName;
  bool _saving = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    ref.read(adminAcademicRepositoryProvider).subjects(departmentId: widget.info.departmentId).then((items) {
      if (mounted) setState(() => _existing = items);
    }).catchError((Object error) {
      if (mounted) setState(() => _existing = const []);
    });
  }

  @override
  void dispose() {
    _code.dispose();
    _name.dispose();
    _credits.dispose();
    super.dispose();
  }

  Future<void> _chooseTeacher() async {
    final choice = await pickTeacher(context, ref, title: 'Who teaches it?', currentTeacherId: _teacher.teacherId, allowNone: true);
    if (choice == null || !mounted) return;
    final teachers = await ref.read(adminTeachersProvider.future);
    setState(() {
      _teacher = choice;
      _teacherName = choice.teacherId == null ? null : teachers.where((t) => t.id == choice.teacherId).map((t) => t.fullName).firstOrNull;
    });
  }

  Future<void> _save() async {
    final repo = ref.read(adminAcademicRepositoryProvider);
    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      var subjectId = _subjectId;
      if (subjectId == null) {
        if (_code.text.trim().length < 2 || _name.text.trim().length < 2) {
          throw const _InputError('Enter the subject code and name.');
        }
        subjectId = await repo.createSubject(
          departmentId: widget.info.departmentId,
          code: _code.text.trim(),
          name: _name.text.trim(),
          credits: int.tryParse(_credits.text.trim()),
        );
      }
      await repo.addSubjectToClass(widget.info.sectionId, subjectId: subjectId, teacherId: _teacher.teacherId);
      if (mounted) Navigator.pop(context, true);
    } on _InputError catch (error) {
      setState(() => _error = error.message);
    } catch (error) {
      setState(() => _error = apiErrorMessage(error));
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final existing = _existing;
    return AlertDialog(
      title: Text('Add subject to ${widget.info.label}'),
      content: SizedBox(
        width: 420,
        child: existing == null
            ? const SizedBox(height: 80, child: Center(child: CircularProgressIndicator()))
            : SingleChildScrollView(
                child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                  DropdownButtonFormField<String?>(
                    initialValue: _subjectId,
                    isExpanded: true,
                    decoration: const InputDecoration(labelText: 'Subject'),
                    items: [
                      const DropdownMenuItem<String?>(value: null, child: Text('+ New subject')),
                      for (final subject in existing)
                        DropdownMenuItem<String?>(value: subject.id, child: Text('${subject.code} • ${subject.name}', overflow: TextOverflow.ellipsis)),
                    ],
                    onChanged: _saving ? null : (value) => setState(() => _subjectId = value),
                  ),
                  if (_subjectId == null) ...[
                    const SizedBox(height: 12),
                    TextField(controller: _code, textCapitalization: TextCapitalization.characters, decoration: const InputDecoration(labelText: 'Subject code (e.g. BCA301)')),
                    const SizedBox(height: 12),
                    TextField(controller: _name, decoration: const InputDecoration(labelText: 'Subject name')),
                    const SizedBox(height: 12),
                    TextField(controller: _credits, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'Credits (optional)')),
                  ],
                  const SizedBox(height: 12),
                  OutlinedButton.icon(
                    onPressed: _saving ? null : _chooseTeacher,
                    icon: const Icon(Icons.person_add_alt_outlined),
                    label: Text(_teacherName != null ? 'Teacher: $_teacherName' : 'Choose teacher (optional)'),
                  ),
                  if (_error != null)
                    Padding(
                      padding: const EdgeInsets.only(top: 12),
                      child: Text(_error!, style: TextStyle(color: Theme.of(context).colorScheme.error)),
                    ),
                ]),
              ),
      ),
      actions: [
        TextButton(onPressed: _saving ? null : () => Navigator.pop(context, false), child: const Text('Cancel')),
        FilledButton(onPressed: _saving || existing == null ? null : _save, child: Text(_saving ? 'Saving…' : 'Add')),
      ],
    );
  }
}

class _InputError implements Exception {
  const _InputError(this.message);
  final String message;
}
