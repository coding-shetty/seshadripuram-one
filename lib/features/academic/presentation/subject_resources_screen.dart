import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/theme/app_theme.dart';
import '../../../core/widgets/app_back_button.dart';
import '../../auth/domain/user_role.dart';
import '../../auth/presentation/auth_providers.dart';
import '../domain/academic_models.dart';
import 'academic_providers.dart';

class SubjectResourcesScreen extends ConsumerStatefulWidget {
  const SubjectResourcesScreen({super.key});

  @override
  ConsumerState<SubjectResourcesScreen> createState() => _SubjectResourcesScreenState();
}

class _SubjectResourcesScreenState extends ConsumerState<SubjectResourcesScreen> {
  // Available subjects in Seshadripuram BCA Semester 4
  final _subjects = const [
    {'id': 'sub-bca-401', 'code': 'BCA401', 'name': 'Web Application Development'},
    {'id': 'sub-bca-402', 'code': 'BCA402', 'name': 'Database Management Systems'},
    {'id': 'sub-bca-403', 'code': 'BCA403', 'name': 'Operating Systems & Linux'},
  ];

  late String _selectedSubjectId;
  int? _selectedUnit;

  @override
  void initState() {
    super.initState();
    _selectedSubjectId = _subjects.first['id']!;
  }

  void _openUploadModal(String subjectId) {
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) => _UploadResourceModal(
        subjectId: subjectId,
        onUploaded: () {
          ref.invalidate(subjectResourcesProvider(subjectId));
        },
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final user = ref.watch(currentUserProvider);
    final isTeacherOrAdmin = user?.role == UserRole.teacher || user?.role == UserRole.admin;

    final resourcesAsync = ref.watch(subjectResourcesProvider(_selectedSubjectId));

    return Scaffold(
      appBar: AppBar(
        leading: const AppBackLeadingButton(),
        title: const Text('Subject Notes & Digital Resources'),
        actions: [
          IconButton(
            tooltip: 'Refresh',
            icon: const Icon(Icons.refresh),
            onPressed: () => ref.invalidate(subjectResourcesProvider(_selectedSubjectId)),
          ),
        ],
      ),
      floatingActionButton: isTeacherOrAdmin
          ? FloatingActionButton.extended(
              onPressed: () => _openUploadModal(_selectedSubjectId),
              icon: const Icon(Icons.upload_file_outlined),
              label: const Text('Upload Notes'),
            )
          : null,
      body: Column(
        children: [
          // Subject Picker Segment
          Container(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
            color: theme.colorScheme.surfaceContainerHighest.withAlpha(50),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('Select Subject:', style: theme.textTheme.labelMedium?.copyWith(color: theme.colorScheme.outline)),
                const SizedBox(height: 6),
                DropdownButtonFormField<String>(
                  initialValue: _selectedSubjectId,
                  decoration: const InputDecoration(
                    border: OutlineInputBorder(),
                    contentPadding: EdgeInsets.symmetric(horizontal: 14, vertical: 8),
                    prefixIcon: Icon(Icons.menu_book),
                  ),
                  items: _subjects.map((s) {
                    return DropdownMenuItem<String>(
                      value: s['id'],
                      child: Text('${s['code']} - ${s['name']}'),
                    );
                  }).toList(),
                  onChanged: (newId) {
                    if (newId != null) {
                      setState(() {
                        _selectedSubjectId = newId;
                        _selectedUnit = null; // reset filter
                      });
                    }
                  },
                ),
              ],
            ),
          ),

          // Unit Filter Chips
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
            child: Row(
              children: [
                FilterChip(
                  label: const Text('All Materials'),
                  selected: _selectedUnit == null,
                  onSelected: (_) => setState(() => _selectedUnit = null),
                ),
                const SizedBox(width: 8),
                for (int u = 1; u <= 5; u++) ...[
                  FilterChip(
                    label: Text('Unit $u'),
                    selected: _selectedUnit == u,
                    onSelected: (_) => setState(() => _selectedUnit = u),
                  ),
                  const SizedBox(width: 8),
                ],
              ],
            ),
          ),

          const Divider(height: 1),

          // Resources List
          Expanded(
            child: resourcesAsync.when(
              data: (resources) {
                // Apply unit filter locally if selected
                final filtered = _selectedUnit == null
                    ? resources
                    : resources.where((r) => r.unitNumber == _selectedUnit).toList();

                if (filtered.isEmpty) {
                  return Center(
                    child: Padding(
                      padding: const EdgeInsets.all(24.0),
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Icon(Icons.folder_open_outlined, size: 64, color: theme.colorScheme.outline),
                          const SizedBox(height: 16),
                          Text('No resources found', style: theme.textTheme.titleMedium),
                          const SizedBox(height: 6),
                          Text(
                            _selectedUnit != null
                                ? 'No study materials uploaded for Unit $_selectedUnit yet.'
                                : 'No notes or resources uploaded for this subject yet.',
                            textAlign: TextAlign.center,
                            style: theme.textTheme.bodyMedium?.copyWith(color: theme.colorScheme.outline),
                          ),
                          if (isTeacherOrAdmin) ...[
                            const SizedBox(height: 16),
                            FilledButton.icon(
                              onPressed: () => _openUploadModal(_selectedSubjectId),
                              icon: const Icon(Icons.upload_file),
                              label: const Text('Upload First Note'),
                            ),
                          ],
                        ],
                      ),
                    ),
                  );
                }

                return ListView.separated(
                  padding: const EdgeInsets.all(16.0),
                  itemCount: filtered.length,
                  separatorBuilder: (ctx, index) => const SizedBox(height: 12),
                  itemBuilder: (ctx, i) {
                    final item = filtered[i];
                    return _ResourceCard(
                      resource: item,
                      canDelete: isTeacherOrAdmin,
                      onDelete: () async {
                        final confirm = await showDialog<bool>(
                          context: context,
                          builder: (c) => AlertDialog(
                            title: const Text('Delete Resource?'),
                            content: Text('Are you sure you want to delete "${item.title}"?'),
                            actions: [
                              TextButton(onPressed: () => Navigator.of(c).pop(false), child: const Text('Cancel')),
                              FilledButton(onPressed: () => Navigator.of(c).pop(true), child: const Text('Delete')),
                            ],
                          ),
                        );
                        if (confirm == true) {
                          final repo = ref.read(academicRepositoryProvider);
                          await repo.deleteSubjectResource(item.id);
                          ref.invalidate(subjectResourcesProvider(_selectedSubjectId));
                        }
                      },
                    );
                  },
                );
              },
              loading: () => const Center(child: CircularProgressIndicator()),
              error: (err, _) => Center(
                child: Padding(
                  padding: const EdgeInsets.all(24.0),
                  child: Text('Failed to load resources: $err', style: const TextStyle(color: Colors.red)),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _ResourceCard extends StatelessWidget {
  const _ResourceCard({
    required this.resource,
    required this.canDelete,
    required this.onDelete,
  });

  final SubjectResourceItem resource;
  final bool canDelete;
  final VoidCallback onDelete;

  IconData _iconForType(String type) {
    switch (type) {
      case 'SYLLABUS':
        return Icons.auto_stories;
      case 'QUESTION_BANK':
        return Icons.quiz_outlined;
      case 'SLIDES':
        return Icons.slideshow_outlined;
      default:
        return Icons.menu_book_outlined;
    }
  }

  Color _colorForType(String type) {
    switch (type) {
      case 'SYLLABUS':
        return Colors.teal;
      case 'QUESTION_BANK':
        return Colors.orange;
      case 'SLIDES':
        return Colors.purple;
      default:
        return AppColors.purple800;
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final accentColor = _colorForType(resource.resourceType);

    return Card(
      elevation: 1,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
      child: Padding(
        padding: const EdgeInsets.all(16.0),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Container(
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: accentColor.withAlpha(25),
                    borderRadius: BorderRadius.circular(10),
                  ),
                  child: Icon(_iconForType(resource.resourceType), color: accentColor, size: 26),
                ),
                const SizedBox(width: 14),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          if (resource.unitNumber != null) ...[
                            Container(
                              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                              decoration: BoxDecoration(
                                color: AppColors.gold500.withAlpha(40),
                                borderRadius: BorderRadius.circular(6),
                              ),
                              child: Text(
                                'Unit ${resource.unitNumber}',
                                style: const TextStyle(
                                  fontWeight: FontWeight.bold,
                                  fontSize: 11,
                                  color: AppColors.purple950,
                                ),
                              ),
                            ),
                            const SizedBox(width: 8),
                          ],
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                            decoration: BoxDecoration(
                              color: theme.colorScheme.surfaceContainerHighest,
                              borderRadius: BorderRadius.circular(6),
                            ),
                            child: Text(
                              resource.resourceType,
                              style: theme.textTheme.labelSmall?.copyWith(fontSize: 10, fontWeight: FontWeight.w600),
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 6),
                      Text(
                        resource.title,
                        style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.bold),
                      ),
                    ],
                  ),
                ),
                if (canDelete)
                  IconButton(
                    icon: const Icon(Icons.delete_outline, size: 20, color: Colors.red),
                    onPressed: onDelete,
                    tooltip: 'Delete resource',
                  ),
              ],
            ),
            if (resource.description != null && resource.description!.isNotEmpty) ...[
              const SizedBox(height: 8),
              Text(
                resource.description!,
                style: theme.textTheme.bodyMedium?.copyWith(color: theme.colorScheme.onSurfaceVariant),
              ),
            ],
            const SizedBox(height: 12),
            const Divider(height: 1),
            const SizedBox(height: 8),
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Expanded(
                  child: Row(
                    children: [
                      const Icon(Icons.description_outlined, size: 14, color: Colors.grey),
                      const SizedBox(width: 4),
                      Expanded(
                        child: Text(
                          '${resource.fileName} • ${resource.fileSize ?? "PDF"}',
                          style: theme.textTheme.bodySmall?.copyWith(color: theme.colorScheme.outline),
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(width: 8),
                FilledButton.tonalIcon(
                  style: FilledButton.styleFrom(
                    visualDensity: VisualDensity.compact,
                    padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                  ),
                  onPressed: () {
                    Clipboard.setData(ClipboardData(text: resource.fileUrl));
                    ScaffoldMessenger.of(context).showSnackBar(
                      SnackBar(
                        content: Text('Document link copied: ${resource.fileUrl}'),
                        backgroundColor: AppColors.purple800,
                      ),
                    );
                  },
                  icon: const Icon(Icons.open_in_new, size: 14),
                  label: const Text('Access Material', style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold)),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

class _UploadResourceModal extends ConsumerStatefulWidget {
  const _UploadResourceModal({required this.subjectId, required this.onUploaded});

  final String subjectId;
  final VoidCallback onUploaded;

  @override
  ConsumerState<_UploadResourceModal> createState() => _UploadResourceModalState();
}

class _UploadResourceModalState extends ConsumerState<_UploadResourceModal> {
  final _formKey = GlobalKey<FormState>();
  final _titleCtrl = TextEditingController();
  final _descCtrl = TextEditingController();
  final _fileNameCtrl = TextEditingController();
  final _fileUrlCtrl = TextEditingController();
  final _fileSizeCtrl = TextEditingController(text: '2.5 MB');

  int? _unitNumber = 1;
  String _resourceType = 'NOTES';
  bool _isSubmitting = false;

  @override
  void dispose() {
    _titleCtrl.dispose();
    _descCtrl.dispose();
    _fileNameCtrl.dispose();
    _fileUrlCtrl.dispose();
    _fileSizeCtrl.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!_formKey.currentState!.validate()) return;

    setState(() => _isSubmitting = true);

    try {
      final repo = ref.read(academicRepositoryProvider);
      await repo.uploadSubjectResource(
        subjectId: widget.subjectId,
        title: _titleCtrl.text.trim(),
        description: _descCtrl.text.trim().isNotEmpty ? _descCtrl.text.trim() : null,
        resourceType: _resourceType,
        unitNumber: _unitNumber,
        fileUrl: _fileUrlCtrl.text.trim(),
        fileName: _fileNameCtrl.text.trim(),
        fileSize: _fileSizeCtrl.text.trim(),
      );

      widget.onUploaded();

      if (mounted) {
        Navigator.of(context).pop();
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Study resource uploaded successfully')),
        );
      }
    } catch (e) {
      if (mounted) {
        setState(() => _isSubmitting = false);
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Failed to upload: $e')),
        );
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final bottomInset = MediaQuery.of(context).viewInsets.bottom;

    return Container(
      decoration: BoxDecoration(
        color: theme.colorScheme.surface,
        borderRadius: const BorderRadius.vertical(top: Radius.circular(20)),
      ),
      padding: EdgeInsets.fromLTRB(20, 20, 20, 20 + bottomInset),
      child: SingleChildScrollView(
        child: Form(
          key: _formKey,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text('Upload Study Resource', style: theme.textTheme.titleLarge?.copyWith(fontWeight: FontWeight.bold)),
                  IconButton(icon: const Icon(Icons.close), onPressed: () => Navigator.of(context).pop()),
                ],
              ),
              const SizedBox(height: 16),
              TextFormField(
                controller: _titleCtrl,
                decoration: const InputDecoration(
                  labelText: 'Resource Title *',
                  hintText: 'e.g. Unit 1: Modern CSS Grid & Layout Models',
                  border: OutlineInputBorder(),
                ),
                validator: (val) => (val == null || val.trim().length < 2) ? 'Title is required' : null,
              ),
              const SizedBox(height: 12),
              Row(
                children: [
                  Expanded(
                    child: DropdownButtonFormField<String>(
                      initialValue: _resourceType,
                      decoration: const InputDecoration(labelText: 'Type', border: OutlineInputBorder()),
                      items: const [
                        DropdownMenuItem(value: 'NOTES', child: Text('Lecture Notes')),
                        DropdownMenuItem(value: 'SYLLABUS', child: Text('Syllabus')),
                        DropdownMenuItem(value: 'QUESTION_BANK', child: Text('Question Bank')),
                        DropdownMenuItem(value: 'SLIDES', child: Text('Presentation Slides')),
                        DropdownMenuItem(value: 'OTHER', child: Text('Other')),
                      ],
                      onChanged: (val) {
                        if (val != null) setState(() => _resourceType = val);
                      },
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: DropdownButtonFormField<int?>(
                      initialValue: _unitNumber,
                      decoration: const InputDecoration(labelText: 'Unit', border: OutlineInputBorder()),
                      items: [
                        const DropdownMenuItem(value: null, child: Text('None / All')),
                        for (int i = 1; i <= 5; i++)
                          DropdownMenuItem(value: i, child: Text('Unit $i')),
                      ],
                      onChanged: (val) => setState(() => _unitNumber = val),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 12),
              TextFormField(
                controller: _fileNameCtrl,
                decoration: const InputDecoration(
                  labelText: 'File Name *',
                  hintText: 'e.g. unit1_css_grid_notes.pdf',
                  prefixIcon: Icon(Icons.attach_file),
                  border: OutlineInputBorder(),
                ),
                validator: (val) => (val == null || val.trim().isEmpty) ? 'File name is required' : null,
              ),
              const SizedBox(height: 12),
              TextFormField(
                controller: _fileUrlCtrl,
                decoration: const InputDecoration(
                  labelText: 'Document URL (Secure CDN / Drive Link) *',
                  hintText: 'https://resources.seshadripuram.ac.in/...',
                  prefixIcon: Icon(Icons.link),
                  border: OutlineInputBorder(),
                ),
                validator: (val) {
                  if (val == null || !val.trim().startsWith('http')) {
                    return 'Enter a valid URL (starting with http or https)';
                  }
                  return null;
                },
              ),
              const SizedBox(height: 12),
              TextFormField(
                controller: _descCtrl,
                maxLines: 2,
                decoration: const InputDecoration(
                  labelText: 'Description (Optional)',
                  hintText: 'Key concepts, learning objectives, and examples covered...',
                  border: OutlineInputBorder(),
                ),
              ),
              const SizedBox(height: 20),
              SizedBox(
                width: double.infinity,
                height: 48,
                child: FilledButton(
                  onPressed: _isSubmitting ? null : _submit,
                  child: _isSubmitting
                      ? const SizedBox(height: 20, width: 20, child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2))
                      : const Text('Publish Resource', style: TextStyle(fontWeight: FontWeight.bold)),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
