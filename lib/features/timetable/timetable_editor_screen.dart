import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api/api_error.dart';
import 'timetable_data.dart';

/// Classes whose timetable this teacher (class teacher / HOD) can edit.
class MyTimetableClassesScreen extends ConsumerWidget {
  const MyTimetableClassesScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final classes = ref.watch(myEditableClassesProvider);
    return Scaffold(
      appBar: AppBar(title: const Text('Class timetables')),
      body: classes.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (error, _) => Center(child: Text(apiErrorMessage(error))),
        data: (items) => items.isEmpty
            ? const Center(
                child: Padding(
                  padding: EdgeInsets.all(24),
                  child: Text('You can edit a timetable once the admin makes you a class teacher or HOD.', textAlign: TextAlign.center),
                ),
              )
            : ListView(children: [
                for (final item in items)
                  ListTile(
                    leading: const Icon(Icons.calendar_view_week_outlined),
                    title: Text(item.label),
                    subtitle: Text([if (item.isClassTeacher) 'Your class' else 'Your department', if (item.room != null) 'Room ${item.room}'].join(' • ')),
                    trailing: const Icon(Icons.chevron_right),
                    onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => TimetableEditorScreen(sectionId: item.sectionId))),
                  ),
              ]),
      ),
    );
  }
}

/// Weekly timetable of one class. Saved as a whole week.
class TimetableEditorScreen extends ConsumerStatefulWidget {
  const TimetableEditorScreen({super.key, required this.sectionId});

  final String sectionId;

  @override
  ConsumerState<TimetableEditorScreen> createState() => _TimetableEditorScreenState();
}

class _TimetableEditorScreenState extends ConsumerState<TimetableEditorScreen> {
  ClassTimetable? _data;
  List<Period> _periods = [];
  String? _loadError;
  bool _dirty = false;
  bool _saving = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final data = await ref.read(timetableRepositoryProvider).load(widget.sectionId);
      if (!mounted) return;
      setState(() {
        _data = data;
        _periods = [...data.periods];
        _dirty = false;
        _loadError = null;
      });
    } catch (error) {
      if (mounted) setState(() => _loadError = apiErrorMessage(error));
    }
  }

  Future<void> _save() async {
    setState(() => _saving = true);
    try {
      await ref.read(timetableRepositoryProvider).save(widget.sectionId, _periods);
      if (!mounted) return;
      setState(() => _dirty = false);
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Timetable saved. Students see it now.')));
    } catch (error) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(apiErrorMessage(error))));
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  Future<void> _edit(int day, [Period? existing]) async {
    final data = _data!;
    final result = await showDialog<_PeriodResult>(
      context: context,
      builder: (_) => _PeriodDialog(day: day, subjects: data.subjects, existing: existing, defaultRoom: data.room),
    );
    if (result == null) return;
    setState(() {
      if (existing != null) _periods.remove(existing);
      if (result.period != null) _periods.add(result.period!);
      _periods.sort((a, b) => a.dayOfWeek != b.dayOfWeek ? a.dayOfWeek.compareTo(b.dayOfWeek) : a.startTime.compareTo(b.startTime));
      _dirty = true;
    });
  }

  String _subjectTitle(Period period) {
    if (period.subjectId == null) return period.label ?? '';
    final subject = _data!.subjects.where((s) => s.subjectId == period.subjectId).firstOrNull;
    return subject == null ? '' : '${subject.code} • ${subject.name}';
  }

  @override
  Widget build(BuildContext context) {
    final data = _data;
    if (data == null) {
      return Scaffold(
        appBar: AppBar(title: const Text('Timetable')),
        body: Center(child: _loadError != null ? Text(_loadError!) : const CircularProgressIndicator()),
      );
    }
    return PopScope(
      canPop: !_dirty,
      onPopInvokedWithResult: (didPop, _) async {
        if (didPop) return;
        final leave = await showDialog<bool>(
          context: context,
          builder: (context) => AlertDialog(
            title: const Text('Discard changes?'),
            content: const Text('Your timetable changes are not saved yet.'),
            actions: [
              TextButton(onPressed: () => Navigator.pop(context, false), child: const Text('Keep editing')),
              FilledButton(onPressed: () => Navigator.pop(context, true), child: const Text('Discard')),
            ],
          ),
        );
        if (leave == true && context.mounted) Navigator.of(context).pop();
      },
      child: DefaultTabController(
        length: weekdays.length,
        child: Scaffold(
          appBar: AppBar(
            title: Text(data.label),
            actions: [
              if (data.canEdit)
                // A text button: the theme's filled buttons are full-width and would push the title out.
                Padding(
                  padding: const EdgeInsets.only(right: 8),
                  child: TextButton.icon(
                    key: const Key('save-timetable'),
                    style: TextButton.styleFrom(foregroundColor: Colors.white, disabledForegroundColor: Colors.white54),
                    onPressed: _dirty && !_saving ? _save : null,
                    icon: const Icon(Icons.save_outlined),
                    label: Text(_saving ? 'Saving…' : (_dirty ? 'Save changes' : 'Saved')),
                  ),
                ),
            ],
            bottom: TabBar(isScrollable: true, tabs: [for (final day in weekdays) Tab(text: day.substring(0, 3))]),
          ),
          body: TabBarView(children: [
            for (var day = 1; day <= weekdays.length; day++) _day(day, data),
          ]),
        ),
      ),
    );
  }

  Widget _day(int day, ClassTimetable data) {
    final periods = _periods.where((p) => p.dayOfWeek == day).toList();
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        if (data.subjects.isEmpty && data.canEdit)
          const Card(
            child: Padding(
              padding: EdgeInsets.all(12),
              child: Text('Tip: ask the admin to add this class\'s subjects and teachers first (Classes & departments). You can still add periods like "Library".'),
            ),
          ),
        if (periods.isEmpty) Padding(padding: const EdgeInsets.all(24), child: Center(child: Text('No periods on ${weekdays[day - 1]}.'))),
        for (final period in periods)
          Card(
            child: ListTile(
              leading: Text('${period.startTime}\n${period.endTime}', textAlign: TextAlign.center),
              title: Text(_subjectTitle(period)),
              subtitle: Text([if (period.teacherName != null) period.teacherName!, if (period.room?.isNotEmpty == true) 'Room ${period.room}'].join(' • ')),
              onTap: data.canEdit ? () => _edit(day, period) : null,
              trailing: data.canEdit ? const Icon(Icons.edit_outlined) : null,
            ),
          ),
        if (data.canEdit)
          Padding(
            padding: const EdgeInsets.only(top: 8),
            child: OutlinedButton.icon(
              key: Key('add-period-$day'),
              onPressed: () => _edit(day),
              icon: const Icon(Icons.add),
              label: Text('Add period on ${weekdays[day - 1]}'),
            ),
          ),
      ],
    );
  }
}

class _PeriodResult {
  const _PeriodResult(this.period);
  final Period? period; // null = delete
}

class _PeriodDialog extends StatefulWidget {
  const _PeriodDialog({required this.day, required this.subjects, this.existing, this.defaultRoom});

  final int day;
  final List<ClassSubjectOption> subjects;
  final Period? existing;
  final String? defaultRoom;

  @override
  State<_PeriodDialog> createState() => _PeriodDialogState();
}

class _PeriodDialogState extends State<_PeriodDialog> {
  static final _timePattern = RegExp(r'^([01]\d|2[0-3]):[0-5]\d$');

  late final _start = TextEditingController(text: widget.existing?.startTime ?? '09:00');
  late final _end = TextEditingController(text: widget.existing?.endTime ?? '10:00');
  late final _label = TextEditingController(text: widget.existing?.label ?? '');
  late final _room = TextEditingController(text: widget.existing?.room ?? widget.defaultRoom ?? '');
  late String? _subjectId = widget.existing != null ? widget.existing!.subjectId : widget.subjects.firstOrNull?.subjectId;
  String? _error;

  @override
  void dispose() {
    _start.dispose();
    _end.dispose();
    _label.dispose();
    _room.dispose();
    super.dispose();
  }

  Future<void> _pickTime(TextEditingController controller) async {
    final parts = controller.text.split(':');
    final initial = TimeOfDay(hour: int.tryParse(parts.first) ?? 9, minute: int.tryParse(parts.length > 1 ? parts[1] : '0') ?? 0);
    final picked = await showTimePicker(context: context, initialTime: initial);
    if (picked != null) {
      controller.text = '${picked.hour.toString().padLeft(2, '0')}:${picked.minute.toString().padLeft(2, '0')}';
    }
  }

  void _submit() {
    final start = _start.text.trim();
    final end = _end.text.trim();
    if (!_timePattern.hasMatch(start) || !_timePattern.hasMatch(end)) {
      setState(() => _error = 'Use 24-hour times like 09:00.');
      return;
    }
    if (start.compareTo(end) >= 0) {
      setState(() => _error = 'The period must end after it starts.');
      return;
    }
    if (_subjectId == null && _label.text.trim().isEmpty) {
      setState(() => _error = 'Choose a subject or type a label such as "Library".');
      return;
    }
    final subject = widget.subjects.where((s) => s.subjectId == _subjectId).firstOrNull;
    Navigator.pop(
      context,
      _PeriodResult(Period(
        dayOfWeek: widget.day,
        startTime: start,
        endTime: end,
        subjectId: subject?.subjectId,
        label: subject == null ? _label.text.trim() : null,
        teacherId: subject?.teacherId,
        teacherName: subject?.teacherName,
        room: _room.text.trim(),
      )),
    );
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: Text('${widget.existing == null ? 'Add' : 'Edit'} period • ${weekdays[widget.day - 1]}'),
      content: SizedBox(
        width: 400,
        child: SingleChildScrollView(
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Row(children: [
              Expanded(
                child: TextField(
                  key: const Key('period-start'),
                  controller: _start,
                  decoration: InputDecoration(labelText: 'Starts', suffixIcon: IconButton(icon: const Icon(Icons.schedule), onPressed: () => _pickTime(_start))),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: TextField(
                  key: const Key('period-end'),
                  controller: _end,
                  decoration: InputDecoration(labelText: 'Ends', suffixIcon: IconButton(icon: const Icon(Icons.schedule), onPressed: () => _pickTime(_end))),
                ),
              ),
            ]),
            const SizedBox(height: 12),
            DropdownButtonFormField<String?>(
              initialValue: _subjectId,
              isExpanded: true,
              decoration: const InputDecoration(labelText: 'Subject'),
              items: [
                for (final subject in widget.subjects)
                  DropdownMenuItem<String?>(
                    value: subject.subjectId,
                    child: Text('${subject.code} • ${subject.name}${subject.teacherName != null ? ' (${subject.teacherName})' : ''}', overflow: TextOverflow.ellipsis),
                  ),
                const DropdownMenuItem<String?>(value: null, child: Text('Other (Library, Sports, Break…)')),
              ],
              onChanged: (value) => setState(() => _subjectId = value),
            ),
            if (_subjectId == null) ...[
              const SizedBox(height: 12),
              TextField(key: const Key('period-label'), controller: _label, decoration: const InputDecoration(labelText: 'Label')),
            ],
            const SizedBox(height: 12),
            TextField(controller: _room, decoration: const InputDecoration(labelText: 'Room')),
            if (_error != null)
              Padding(padding: const EdgeInsets.only(top: 12), child: Text(_error!, style: TextStyle(color: Theme.of(context).colorScheme.error))),
          ]),
        ),
      ),
      actions: [
        if (widget.existing != null)
          TextButton(onPressed: () => Navigator.pop(context, const _PeriodResult(null)), child: const Text('Delete')),
        TextButton(onPressed: () => Navigator.pop(context), child: const Text('Cancel')),
        FilledButton(key: const Key('period-ok'), onPressed: _submit, child: const Text('OK')),
      ],
    );
  }
}
