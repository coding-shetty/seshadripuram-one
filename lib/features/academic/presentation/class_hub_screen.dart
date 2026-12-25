import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/widgets/app_back_button.dart';
import '../domain/academic_models.dart';
import 'academic_providers.dart';

class ClassHubScreen extends ConsumerStatefulWidget {
  const ClassHubScreen({super.key});

  @override
  ConsumerState<ClassHubScreen> createState() => _ClassHubScreenState();
}

class _ClassHubScreenState extends ConsumerState<ClassHubScreen> {
  String? _selectedSectionId;

  void _openCreatePostModal(String sectionId, bool canPin) {
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) => _CreatePostModal(sectionId: sectionId, canPin: canPin),
    );
  }

  void _openInviteFacultyDialog(String sectionId) async {
    final repo = ref.read(academicRepositoryProvider);
    try {
      final availableFaculty = await repo.getAvailableFaculty(sectionId);
      if (!mounted) return;

      showDialog<void>(
        context: context,
        builder: (ctx) => _InviteFacultyDialog(
          sectionId: sectionId,
          availableFaculty: availableFaculty,
          onInvited: () {
            ref.invalidate(classHubDetailsProvider(sectionId));
          },
        ),
      );
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Failed to load faculty list: $e')),
        );
      }
    }
  }

  void _openStudentRosterSheet(ClassHubDetails details) {
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) => _StudentRosterSheet(details: details),
    );
  }

  void _openCommentsSheet(String postId, String postTitle) {
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (ctx) => _CommentsSheet(postId: postId, postTitle: postTitle),
    );
  }

  @override
  Widget build(BuildContext context) {
    final myClassesAsync = ref.watch(myClassesProvider);
    final theme = Theme.of(context);

    return Scaffold(
      appBar: AppBar(
        leading: const AppBackLeadingButton(),
        title: const Text('Class Hub & Group'),
        actions: [
          IconButton(
            tooltip: 'Refresh',
            icon: const Icon(Icons.refresh),
            onPressed: () {
              ref.invalidate(myClassesProvider);
              final activeSections = myClassesAsync.asData?.value;
              final targetId = _selectedSectionId ?? (activeSections?.isNotEmpty == true ? activeSections!.first.id : null);
              if (targetId != null) {
                ref.invalidate(classHubDetailsProvider(targetId));
                ref.invalidate(classPostsProvider(targetId));
              }
            },
          ),
        ],
      ),
      body: myClassesAsync.when(
        data: (sections) {
          if (sections.isEmpty) {
            return Center(
              child: Padding(
                padding: const EdgeInsets.all(24.0),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(Icons.groups_outlined, size: 64, color: theme.colorScheme.outline),
                    const SizedBox(height: 16),
                    Text('No class groups found', style: theme.textTheme.titleMedium),
                    const SizedBox(height: 8),
                    Text(
                      'You are not currently assigned as a class teacher or enrolled in an active section.',
                      textAlign: TextAlign.center,
                      style: theme.textTheme.bodyMedium?.copyWith(color: theme.colorScheme.onSurfaceVariant),
                    ),
                  ],
                ),
              ),
            );
          }

          final currentSectionId = _selectedSectionId ?? sections.first.id;
          final hubDetailsAsync = ref.watch(classHubDetailsProvider(currentSectionId));
          final postsAsync = ref.watch(classPostsProvider(currentSectionId));

          return Column(
            children: [
              // Section Selector (if user belongs to more than 1 section)
              if (sections.length > 1)
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                  color: theme.colorScheme.surfaceContainerHighest.withAlpha(50),
                  child: Row(
                    children: [
                      const Icon(Icons.school_outlined, size: 20),
                      const SizedBox(width: 8),
                      Text('Section:', style: theme.textTheme.labelLarge),
                      const SizedBox(width: 12),
                      Expanded(
                        child: DropdownButtonHideUnderline(
                          child: DropdownButton<String>(
                            value: currentSectionId,
                            isExpanded: true,
                            items: sections.map((s) {
                              return DropdownMenuItem<String>(
                                value: s.id,
                                child: Text('${s.name} (${s.programName})'),
                              );
                            }).toList(),
                            onChanged: (newId) {
                              if (newId != null) {
                                setState(() {
                                  _selectedSectionId = newId;
                                });
                              }
                            },
                          ),
                        ),
                      ),
                    ],
                  ),
                ),

              // Main Class Hub Content
              Expanded(
                child: hubDetailsAsync.when(
                  data: (hub) {
                    return RefreshIndicator(
                      onRefresh: () async {
                        ref.invalidate(classHubDetailsProvider(currentSectionId));
                        ref.invalidate(classPostsProvider(currentSectionId));
                      },
                      child: ListView(
                        padding: const EdgeInsets.all(16.0),
                        children: [
                          // Group Card Banner
                          Card(
                            elevation: 2,
                            color: theme.colorScheme.primaryContainer,
                            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                            child: Padding(
                              padding: const EdgeInsets.all(20.0),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Row(
                                    children: [
                                      Container(
                                        padding: const EdgeInsets.all(10),
                                        decoration: BoxDecoration(
                                          color: theme.colorScheme.primary,
                                          borderRadius: BorderRadius.circular(12),
                                        ),
                                        child: const Icon(Icons.groups, color: Colors.white, size: 28),
                                      ),
                                      const SizedBox(width: 16),
                                      Expanded(
                                        child: Column(
                                          crossAxisAlignment: CrossAxisAlignment.start,
                                          children: [
                                            Text(
                                              '${hub.section.name} Class Group',
                                              style: theme.textTheme.titleLarge?.copyWith(
                                                fontWeight: FontWeight.bold,
                                                color: theme.colorScheme.onPrimaryContainer,
                                              ),
                                            ),
                                            Text(
                                              '${hub.section.programName} • Semester ${hub.section.semesterNumber}',
                                              style: theme.textTheme.bodyMedium?.copyWith(
                                                color: theme.colorScheme.onPrimaryContainer.withAlpha(200),
                                              ),
                                            ),
                                          ],
                                        ),
                                      ),
                                    ],
                                  ),
                                  const SizedBox(height: 16),
                                  const Divider(height: 1),
                                  const SizedBox(height: 16),

                                  // Class Teacher row
                                  Row(
                                    crossAxisAlignment: CrossAxisAlignment.center,
                                    children: [
                                      const Icon(Icons.stars, color: Colors.amber, size: 20),
                                      const SizedBox(width: 8),
                                      Text(
                                        'Class Teacher: ',
                                        style: TextStyle(
                                          fontWeight: FontWeight.bold,
                                          color: theme.colorScheme.onPrimaryContainer,
                                        ),
                                      ),
                                      Expanded(
                                        child: Text(
                                          hub.classTeacher?.fullName ?? 'Not assigned yet',
                                          style: TextStyle(
                                            color: theme.colorScheme.onPrimaryContainer,
                                            fontWeight: FontWeight.w600,
                                          ),
                                        ),
                                      ),
                                      InkWell(
                                        onTap: () => _openStudentRosterSheet(hub),
                                        borderRadius: BorderRadius.circular(8),
                                        child: Padding(
                                          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                                          child: Row(
                                            mainAxisSize: MainAxisSize.min,
                                            children: [
                                              const Icon(Icons.people, size: 16),
                                              const SizedBox(width: 4),
                                              Text(
                                                '${hub.studentCount} Students',
                                                style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 13),
                                              ),
                                            ],
                                          ),
                                        ),
                                      ),
                                    ],
                                  ),

                                  // Subject Teachers (Invited) Section
                                  const SizedBox(height: 14),
                                  Row(
                                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                    children: [
                                      Expanded(
                                        child: Text(
                                          'Subject Faculty in this Group (${hub.invitedFaculty.length}):',
                                          style: theme.textTheme.labelMedium?.copyWith(
                                            color: theme.colorScheme.onPrimaryContainer.withAlpha(200),
                                          ),
                                        ),
                                      ),
                                      if (hub.canManageFaculty)
                                        TextButton.icon(
                                          style: TextButton.styleFrom(
                                            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                                            visualDensity: VisualDensity.compact,
                                          ),
                                          onPressed: () => _openInviteFacultyDialog(currentSectionId),
                                          icon: const Icon(Icons.person_add_alt_1, size: 16),
                                          label: const Text('Invite Faculty', style: TextStyle(fontSize: 12, fontWeight: FontWeight.bold)),
                                        ),
                                    ],
                                  ),

                                  if (hub.invitedFaculty.isEmpty)
                                    Padding(
                                      padding: const EdgeInsets.only(top: 4.0),
                                      child: Text(
                                        'No additional subject teachers added yet.',
                                        style: theme.textTheme.bodySmall?.copyWith(
                                          fontStyle: FontStyle.italic,
                                          color: theme.colorScheme.onPrimaryContainer.withAlpha(180),
                                        ),
                                      ),
                                    )
                                  else
                                    Padding(
                                      padding: const EdgeInsets.only(top: 6.0),
                                      child: Wrap(
                                        spacing: 8,
                                        runSpacing: 6,
                                        children: hub.invitedFaculty.map((f) {
                                          return Chip(
                                            avatar: CircleAvatar(
                                              backgroundColor: Colors.white,
                                              child: Text(
                                                f.fullName.isNotEmpty ? f.fullName[0].toUpperCase() : 'F',
                                                style: const TextStyle(fontSize: 10, fontWeight: FontWeight.bold),
                                              ),
                                            ),
                                            label: Text(f.fullName, style: const TextStyle(fontSize: 12)),
                                            deleteIcon: hub.canManageFaculty ? const Icon(Icons.close, size: 14) : null,
                                            onDeleted: hub.canManageFaculty
                                                ? () async {
                                                    final confirm = await showDialog<bool>(
                                                      context: context,
                                                      builder: (ctx) => AlertDialog(
                                                        title: const Text('Remove Faculty?'),
                                                        content: Text('Remove ${f.fullName} from this class group?'),
                                                        actions: [
                                                          TextButton(
                                                            onPressed: () => Navigator.of(ctx).pop(false),
                                                            child: const Text('Cancel'),
                                                          ),
                                                          FilledButton(
                                                            onPressed: () => Navigator.of(ctx).pop(true),
                                                            child: const Text('Remove'),
                                                          ),
                                                        ],
                                                      ),
                                                    );
                                                    if (confirm == true) {
                                                      final repo = ref.read(academicRepositoryProvider);
                                                      await repo.removeFaculty(currentSectionId, f.teacherId);
                                                      ref.invalidate(classHubDetailsProvider(currentSectionId));
                                                    }
                                                  }
                                                : null,
                                          );
                                        }).toList(),
                                      ),
                                    ),
                                ],
                              ),
                            ),
                          ),

                          const SizedBox(height: 20),

                          // Feed Header with Create Post button
                          Row(
                            mainAxisAlignment: MainAxisAlignment.spaceBetween,
                            children: [
                              Expanded(
                                child: Text(
                                  'Class Announcements & Feed',
                                  style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.bold),
                                ),
                              ),
                              FilledButton.icon(
                                onPressed: () => _openCreatePostModal(currentSectionId, hub.canManageFaculty),
                                icon: const Icon(Icons.add, size: 18),
                                label: const Text('New Post'),
                              ),
                            ],
                          ),

                          const SizedBox(height: 12),

                          // Posts list
                          postsAsync.when(
                            data: (posts) {
                              if (posts.isEmpty) {
                                return Card(
                                  child: Padding(
                                    padding: const EdgeInsets.all(24.0),
                                    child: Center(
                                      child: Column(
                                        children: [
                                          Icon(Icons.forum_outlined, size: 48, color: theme.colorScheme.outline),
                                          const SizedBox(height: 12),
                                          const Text('No announcements posted yet in this group.'),
                                          const SizedBox(height: 4),
                                          const Text(
                                            'Class teacher and students can share updates and ask questions here.',
                                            style: TextStyle(fontSize: 12, color: Colors.grey),
                                          ),
                                        ],
                                      ),
                                    ),
                                  ),
                                );
                              }

                              return Column(
                                children: posts.map((p) {
                                  return _PostCard(
                                    post: p,
                                    onTapComments: () => _openCommentsSheet(p.id, p.title),
                                  );
                                }).toList(),
                              );
                            },
                            loading: () => const Center(child: Padding(padding: EdgeInsets.all(24.0), child: CircularProgressIndicator())),
                            error: (e, _) => Card(
                              child: Padding(
                                padding: const EdgeInsets.all(16.0),
                                child: Text('Failed to load feed: $e', style: const TextStyle(color: Colors.red)),
                              ),
                            ),
                          ),
                        ],
                      ),
                    );
                  },
                  loading: () => const Center(child: CircularProgressIndicator()),
                  error: (err, _) => Center(
                    child: Padding(
                      padding: const EdgeInsets.all(24.0),
                      child: Text('Failed to load class hub: $err', style: const TextStyle(color: Colors.red)),
                    ),
                  ),
                ),
              ),
            ],
          );
        },
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (err, _) => Center(child: Text('Error loading classes: $err')),
      ),
    );
  }
}

class _PostCard extends StatelessWidget {
  const _PostCard({
    required this.post,
    required this.onTapComments,
  });

  final ClassPostItem post;
  final VoidCallback onTapComments;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);

    return Card(
      elevation: post.isPinned ? 2 : 1,
      margin: const EdgeInsets.only(bottom: 12),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(12),
        side: post.isPinned
            ? const BorderSide(color: Colors.amber, width: 1.5)
            : BorderSide(color: theme.colorScheme.outlineVariant),
      ),
      child: Padding(
        padding: const EdgeInsets.all(16.0),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            // Pinned Banner
            if (post.isPinned) ...[
              Row(
                children: [
                  const Icon(Icons.push_pin, size: 14, color: Colors.amber),
                  const SizedBox(width: 4),
                  Text(
                    'PINNED NOTICE',
                    style: TextStyle(
                      color: Colors.amber.shade900,
                      fontWeight: FontWeight.bold,
                      fontSize: 11,
                      letterSpacing: 0.5,
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 8),
            ],

            // Author Header
            Row(
              children: [
                CircleAvatar(
                  radius: 18,
                  backgroundColor: post.authorRole == 'TEACHER'
                      ? theme.colorScheme.primaryContainer
                      : theme.colorScheme.secondaryContainer,
                  child: Text(
                    post.authorName.isNotEmpty ? post.authorName[0].toUpperCase() : 'U',
                    style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 14),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        post.authorName,
                        style: theme.textTheme.titleSmall?.copyWith(fontWeight: FontWeight.bold),
                      ),
                      Text(
                        '${post.authorRole} • ${post.createdAt.length >= 10 ? post.createdAt.substring(0, 10) : post.createdAt}',
                        style: theme.textTheme.bodySmall?.copyWith(color: theme.colorScheme.outline),
                      ),
                    ],
                  ),
                ),
              ],
            ),

            const SizedBox(height: 12),
            Text(
              post.title,
              style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.bold),
            ),
            const SizedBox(height: 6),
            Text(
              post.content,
              style: theme.textTheme.bodyMedium,
            ),

            if (post.attachmentUrl != null && post.attachmentUrl!.isNotEmpty) ...[
              const SizedBox(height: 12),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                decoration: BoxDecoration(
                  color: theme.colorScheme.surfaceContainerHighest,
                  borderRadius: BorderRadius.circular(8),
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    const Icon(Icons.attachment, size: 16),
                    const SizedBox(width: 6),
                    Flexible(
                      child: Text(
                        post.attachmentUrl!,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(color: theme.colorScheme.primary, fontSize: 12),
                      ),
                    ),
                  ],
                ),
              ),
            ],

            const SizedBox(height: 12),
            const Divider(height: 1),
            const SizedBox(height: 8),

            // Comments Action Button
            InkWell(
              onTap: onTapComments,
              borderRadius: BorderRadius.circular(8),
              child: Padding(
                padding: const EdgeInsets.symmetric(vertical: 4, horizontal: 8),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(Icons.chat_bubble_outline, size: 18, color: theme.colorScheme.primary),
                    const SizedBox(width: 6),
                    Text(
                      '${post.commentCount} Discussion & Comments',
                      style: TextStyle(
                        color: theme.colorScheme.primary,
                        fontWeight: FontWeight.w600,
                        fontSize: 13,
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _CreatePostModal extends ConsumerStatefulWidget {
  const _CreatePostModal({required this.sectionId, required this.canPin});

  final String sectionId;
  final bool canPin;

  @override
  ConsumerState<_CreatePostModal> createState() => _CreatePostModalState();
}

class _CreatePostModalState extends ConsumerState<_CreatePostModal> {
  final _formKey = GlobalKey<FormState>();
  final _titleCtrl = TextEditingController();
  final _contentCtrl = TextEditingController();
  final _attachCtrl = TextEditingController();
  bool _isPinned = false;
  bool _isSubmitting = false;

  @override
  void dispose() {
    _titleCtrl.dispose();
    _contentCtrl.dispose();
    _attachCtrl.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!_formKey.currentState!.validate()) return;

    setState(() => _isSubmitting = true);

    try {
      final repo = ref.read(academicRepositoryProvider);
      await repo.createClassPost(
        sectionId: widget.sectionId,
        title: _titleCtrl.text.trim(),
        content: _contentCtrl.text.trim(),
        attachmentUrl: _attachCtrl.text.trim().isNotEmpty ? _attachCtrl.text.trim() : null,
        isPinned: _isPinned,
      );

      ref.invalidate(classPostsProvider(widget.sectionId));

      if (mounted) {
        Navigator.of(context).pop();
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('Post published to class group')),
        );
      }
    } catch (e) {
      if (mounted) {
        setState(() => _isSubmitting = false);
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Failed to publish post: $e')),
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
                  Text('New Class Post', style: theme.textTheme.titleLarge?.copyWith(fontWeight: FontWeight.bold)),
                  IconButton(icon: const Icon(Icons.close), onPressed: () => Navigator.of(context).pop()),
                ],
              ),
              const SizedBox(height: 16),
              TextFormField(
                controller: _titleCtrl,
                decoration: const InputDecoration(
                  labelText: 'Title / Subject *',
                  hintText: 'e.g. IA-1 Discussion & Review Notes',
                  border: OutlineInputBorder(),
                ),
                validator: (val) => (val == null || val.trim().length < 2) ? 'Title is required' : null,
              ),
              const SizedBox(height: 12),
              TextFormField(
                controller: _contentCtrl,
                maxLines: 4,
                decoration: const InputDecoration(
                  labelText: 'Announcement or Query Content *',
                  hintText: 'Enter details for your class...',
                  border: OutlineInputBorder(),
                ),
                validator: (val) => (val == null || val.trim().length < 3) ? 'Content is required' : null,
              ),
              const SizedBox(height: 12),
              TextFormField(
                controller: _attachCtrl,
                decoration: const InputDecoration(
                  labelText: 'Attachment Document URL (Optional)',
                  hintText: 'https://...',
                  prefixIcon: Icon(Icons.link),
                  border: OutlineInputBorder(),
                ),
              ),
              if (widget.canPin) ...[
                const SizedBox(height: 12),
                SwitchListTile(
                  title: const Text('Pin this announcement to top'),
                  subtitle: const Text('Pins the notice with high priority for all students'),
                  value: _isPinned,
                  onChanged: (val) => setState(() => _isPinned = val),
                ),
              ],
              const SizedBox(height: 20),
              SizedBox(
                width: double.infinity,
                height: 48,
                child: FilledButton(
                  onPressed: _isSubmitting ? null : _submit,
                  child: _isSubmitting
                      ? const SizedBox(height: 20, width: 20, child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2))
                      : const Text('Publish Announcement', style: TextStyle(fontWeight: FontWeight.bold)),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _CommentsSheet extends ConsumerStatefulWidget {
  const _CommentsSheet({required this.postId, required this.postTitle});

  final String postId;
  final String postTitle;

  @override
  ConsumerState<_CommentsSheet> createState() => _CommentsSheetState();
}

class _CommentsSheetState extends ConsumerState<_CommentsSheet> {
  final _commentCtrl = TextEditingController();
  bool _isPosting = false;

  @override
  void dispose() {
    _commentCtrl.dispose();
    super.dispose();
  }

  Future<void> _submitComment() async {
    final text = _commentCtrl.text.trim();
    if (text.isEmpty) return;

    setState(() => _isPosting = true);

    try {
      final repo = ref.read(academicRepositoryProvider);
      await repo.createPostComment(postId: widget.postId, content: text);
      _commentCtrl.clear();
      ref.invalidate(postCommentsProvider(widget.postId));
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Failed to post comment: $e')),
        );
      }
    } finally {
      if (mounted) {
        setState(() => _isPosting = false);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final commentsAsync = ref.watch(postCommentsProvider(widget.postId));
    final theme = Theme.of(context);
    final bottomInset = MediaQuery.of(context).viewInsets.bottom;

    return Container(
      height: MediaQuery.of(context).size.height * 0.75,
      decoration: BoxDecoration(
        color: theme.colorScheme.surface,
        borderRadius: const BorderRadius.vertical(top: Radius.circular(20)),
      ),
      padding: EdgeInsets.fromLTRB(16, 16, 16, 16 + bottomInset),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('Discussion & Comments', style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.bold)),
                    Text(
                      widget.postTitle,
                      overflow: TextOverflow.ellipsis,
                      style: theme.textTheme.bodySmall?.copyWith(color: theme.colorScheme.outline),
                    ),
                  ],
                ),
              ),
              IconButton(icon: const Icon(Icons.close), onPressed: () => Navigator.of(context).pop()),
            ],
          ),
          const Divider(),
          Expanded(
            child: commentsAsync.when(
              data: (comments) {
                if (comments.isEmpty) {
                  return const Center(
                    child: Text('No comments yet. Be the first to ask or reply!'),
                  );
                }

                return ListView.separated(
                  padding: const EdgeInsets.symmetric(vertical: 8),
                  itemCount: comments.length,
                  separatorBuilder: (ctx, index) => const SizedBox(height: 12),
                  itemBuilder: (ctx, i) {
                    final c = comments[i];
                    return Container(
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: theme.colorScheme.surfaceContainerHighest.withAlpha(80),
                        borderRadius: BorderRadius.circular(10),
                      ),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              Text(c.authorName, style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 13)),
                              const SizedBox(width: 6),
                              Container(
                                padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 1),
                                decoration: BoxDecoration(
                                  color: c.authorRole == 'TEACHER' ? Colors.blue.withAlpha(30) : Colors.green.withAlpha(30),
                                  borderRadius: BorderRadius.circular(4),
                                ),
                                child: Text(
                                  c.authorRole,
                                  style: TextStyle(
                                    fontSize: 10,
                                    fontWeight: FontWeight.bold,
                                    color: c.authorRole == 'TEACHER' ? Colors.blue.shade800 : Colors.green.shade800,
                                  ),
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 6),
                          Text(c.content, style: theme.textTheme.bodyMedium),
                        ],
                      ),
                    );
                  },
                );
              },
              loading: () => const Center(child: CircularProgressIndicator()),
              error: (err, _) => Center(child: Text('Failed to load comments: $err')),
            ),
          ),
          const SizedBox(height: 8),
          Row(
            children: [
              Expanded(
                child: TextField(
                  controller: _commentCtrl,
                  decoration: const InputDecoration(
                    hintText: 'Add a comment or answer...',
                    border: OutlineInputBorder(),
                    contentPadding: EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                  ),
                ),
              ),
              const SizedBox(width: 8),
              IconButton.filled(
                onPressed: _isPosting ? null : _submitComment,
                icon: _isPosting
                    ? const SizedBox(height: 16, width: 16, child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2))
                    : const Icon(Icons.send),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

class _InviteFacultyDialog extends StatefulWidget {
  const _InviteFacultyDialog({
    required this.sectionId,
    required this.availableFaculty,
    required this.onInvited,
  });

  final String sectionId;
  final List<ClassTeacherInfo> availableFaculty;
  final VoidCallback onInvited;

  @override
  State<_InviteFacultyDialog> createState() => _InviteFacultyDialogState();
}

class _InviteFacultyDialogState extends State<_InviteFacultyDialog> {
  String? _selectedTeacherId;
  bool _isInviting = false;

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: const Text('Invite Subject Teacher'),
      content: SizedBox(
        width: double.maxFinite,
        child: widget.availableFaculty.isEmpty
            ? const Text('All available teachers in this college are already part of this group.')
            : Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text('Select a faculty member to give them access to this class group:'),
                  const SizedBox(height: 16),
                  DropdownButtonFormField<String>(
                    decoration: const InputDecoration(
                      labelText: 'Faculty Member',
                      border: OutlineInputBorder(),
                    ),
                    initialValue: _selectedTeacherId,
                    items: widget.availableFaculty.map((f) {
                      return DropdownMenuItem<String>(
                        value: f.id,
                        child: Text('${f.fullName} (${f.designation ?? "Faculty"})'),
                      );
                    }).toList(),
                    onChanged: (val) => setState(() => _selectedTeacherId = val),
                  ),
                ],
              ),
      ),
      actions: [
        TextButton(onPressed: () => Navigator.of(context).pop(), child: const Text('Cancel')),
        if (widget.availableFaculty.isNotEmpty)
          Consumer(
            builder: (ctx, ref, _) {
              return FilledButton(
                onPressed: (_selectedTeacherId == null || _isInviting)
                    ? null
                    : () async {
                        setState(() => _isInviting = true);
                        try {
                          final repo = ref.read(academicRepositoryProvider);
                          await repo.inviteFaculty(widget.sectionId, _selectedTeacherId!);
                          widget.onInvited();
                          if (ctx.mounted) {
                            Navigator.of(ctx).pop();
                            ScaffoldMessenger.of(ctx).showSnackBar(
                              const SnackBar(content: Text('Faculty member added to class group')),
                            );
                          }
                        } catch (e) {
                          if (ctx.mounted) {
                            setState(() => _isInviting = false);
                            ScaffoldMessenger.of(ctx).showSnackBar(
                              SnackBar(content: Text('Failed to invite faculty: $e')),
                            );
                          }
                        }
                      },
                child: _isInviting
                    ? const SizedBox(height: 16, width: 16, child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2))
                    : const Text('Add to Group'),
              );
            },
          ),
      ],
    );
  }
}

class _StudentRosterSheet extends StatelessWidget {
  const _StudentRosterSheet({required this.details});

  final ClassHubDetails details;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);

    return Container(
      height: MediaQuery.of(context).size.height * 0.7,
      decoration: BoxDecoration(
        color: theme.colorScheme.surface,
        borderRadius: const BorderRadius.vertical(top: Radius.circular(20)),
      ),
      padding: const EdgeInsets.all(20),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text(
                'Enrolled Students (${details.students.length})',
                style: theme.textTheme.titleLarge?.copyWith(fontWeight: FontWeight.bold),
              ),
              IconButton(icon: const Icon(Icons.close), onPressed: () => Navigator.of(context).pop()),
            ],
          ),
          const SizedBox(height: 12),
          Expanded(
            child: ListView.separated(
              itemCount: details.students.length,
              separatorBuilder: (ctx, index) => const Divider(height: 1),
              itemBuilder: (ctx, i) {
                final s = details.students[i];
                return ListTile(
                  leading: CircleAvatar(
                    child: Text(s.fullName.isNotEmpty ? s.fullName[0].toUpperCase() : 'S'),
                  ),
                  title: Text(s.fullName, style: const TextStyle(fontWeight: FontWeight.bold)),
                  subtitle: Text('USN: ${s.studentId} • ${s.contactEmail}'),
                );
              },
            ),
          ),
        ],
      ),
    );
  }
}
