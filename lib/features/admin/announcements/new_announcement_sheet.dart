import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../academic/presentation/academic_providers.dart';
import '../presentation/admin_providers.dart';

/// Opens the form an admin uses to send a notice to the college.
Future<void> showNewAnnouncementSheet(BuildContext context) => showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      builder: (_) => const _NewAnnouncementSheet(),
    );

class _NewAnnouncementSheet extends ConsumerStatefulWidget {
  const _NewAnnouncementSheet();

  @override
  ConsumerState<_NewAnnouncementSheet> createState() => _NewAnnouncementSheetState();
}

class _NewAnnouncementSheetState extends ConsumerState<_NewAnnouncementSheet> {
  static const _audiences = {'ALL': 'Everyone', 'STUDENT': 'Students', 'TEACHER': 'Teachers'};
  static const _categories = {'GENERAL': 'General', 'ACADEMIC': 'Academic', 'EVENT': 'Event', 'STAFF': 'Staff'};

  final _formKey = GlobalKey<FormState>();
  final _title = TextEditingController();
  final _body = TextEditingController();
  String _audience = 'ALL';
  String _category = 'GENERAL';
  bool _posting = false;
  String? _error;

  @override
  void dispose() {
    _title.dispose();
    _body.dispose();
    super.dispose();
  }

  Future<void> _post() async {
    if (!_formKey.currentState!.validate()) return;
    setState(() {
      _posting = true;
      _error = null;
    });
    final messenger = ScaffoldMessenger.of(context);
    try {
      await ref.read(adminRepositoryProvider).createCollegeAnnouncement(
            title: _title.text.trim(),
            body: _body.text.trim(),
            category: _category,
            audienceRole: _audience,
          );
      if (!mounted) return;
      ref.invalidate(announcementsProvider);
      Navigator.of(context).pop();
      messenger.showSnackBar(const SnackBar(content: Text('Announcement posted')));
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _posting = false;
        _error = 'The announcement was not posted. Check your internet and try again.';
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return SingleChildScrollView(
      padding: EdgeInsets.fromLTRB(20, 20, 20, 20 + MediaQuery.viewInsetsOf(context).bottom),
      child: Form(
        key: _formKey,
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Row(children: [
            Expanded(child: Text('New announcement', style: theme.textTheme.titleLarge?.copyWith(fontWeight: FontWeight.bold))),
            IconButton(tooltip: 'Close', icon: const Icon(Icons.close), onPressed: () => Navigator.of(context).pop()),
          ]),
          const SizedBox(height: 12),
          TextFormField(
            key: const Key('announcement-title'),
            controller: _title,
            maxLength: 200,
            textCapitalization: TextCapitalization.sentences,
            decoration: const InputDecoration(labelText: 'Title', counterText: ''),
            validator: (value) => (value ?? '').trim().isEmpty ? 'Enter a title' : null,
          ),
          const SizedBox(height: 12),
          TextFormField(
            key: const Key('announcement-body'),
            controller: _body,
            minLines: 4,
            maxLines: 8,
            maxLength: 10000,
            textCapitalization: TextCapitalization.sentences,
            decoration: const InputDecoration(labelText: 'Message', alignLabelWithHint: true, counterText: ''),
            validator: (value) => (value ?? '').trim().isEmpty ? 'Enter the message' : null,
          ),
          const SizedBox(height: 16),
          Text('Who should see it?', style: theme.textTheme.titleSmall),
          const SizedBox(height: 8),
          Wrap(spacing: 8, runSpacing: 8, children: [
            for (final MapEntry(:key, :value) in _audiences.entries)
              ChoiceChip(label: Text(value), selected: _audience == key, onSelected: (_) => setState(() => _audience = key)),
          ]),
          const SizedBox(height: 16),
          DropdownButtonFormField<String>(
            initialValue: _category,
            decoration: const InputDecoration(labelText: 'Type'),
            items: [for (final MapEntry(:key, :value) in _categories.entries) DropdownMenuItem(value: key, child: Text(value))],
            onChanged: (value) => setState(() => _category = value ?? _category),
          ),
          if (_error != null)
            Padding(
              padding: const EdgeInsets.only(top: 12),
              child: Text(_error!, style: TextStyle(color: theme.colorScheme.error)),
            ),
          const SizedBox(height: 20),
          FilledButton(onPressed: _posting ? null : _post, child: Text(_posting ? 'Posting…' : 'Post announcement')),
        ]),
      ),
    );
  }
}
