import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/theme/app_theme.dart';
import 'approvals_data.dart';

/// Class teachers, HODs and admins approve students who signed up.
class StudentApprovalsScreen extends ConsumerStatefulWidget {
  const StudentApprovalsScreen({super.key});

  @override
  ConsumerState<StudentApprovalsScreen> createState() => _StudentApprovalsScreenState();
}

class _StudentApprovalsScreenState extends ConsumerState<StudentApprovalsScreen> {
  final Set<String> _busy = {};
  bool _approvingAll = false;

  String _message(Object error) {
    if (error is DioException) {
      final data = error.response?.data;
      if (data is Map && data['error'] is String) return data['error'] as String;
      return 'Could not reach the server. Check your connection and try again.';
    }
    return 'Something went wrong. Please try again.';
  }

  void _toast(String text) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(text)));
  }

  Future<void> _act(PendingSignup student, {required bool approve}) async {
    if (!approve) {
      final confirmed = await showDialog<bool>(
        context: context,
        builder: (context) => AlertDialog(
          title: const Text('Reject this sign-up?'),
          content: Text(
            '${student.fullName} (${student.studentNumber}) will not be able to sign in. '
            'The number and email become free, so the real student can sign up again.',
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(context, false), child: const Text('Cancel')),
            FilledButton(
              style: FilledButton.styleFrom(backgroundColor: AppColors.danger),
              onPressed: () => Navigator.pop(context, true),
              child: const Text('Reject'),
            ),
          ],
        ),
      );
      if (confirmed != true) return;
    }
    setState(() => _busy.add(student.userId));
    try {
      final repo = ref.read(approvalsRepositoryProvider);
      approve ? await repo.approve(student.userId) : await repo.reject(student.userId);
      _toast(approve ? '${student.fullName} can now sign in.' : 'Sign-up rejected.');
      ref.invalidate(pendingSignupsProvider);
    } catch (error) {
      _toast(_message(error));
    } finally {
      if (mounted) setState(() => _busy.remove(student.userId));
    }
  }

  Future<void> _approveAll(int count) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text('Approve all $count students?'),
        content: const Text('Check the names and numbers first. Each student will be able to sign in straight away.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context, false), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.pop(context, true), child: const Text('Approve all')),
        ],
      ),
    );
    if (confirmed != true) return;
    setState(() => _approvingAll = true);
    try {
      final approved = await ref.read(approvalsRepositoryProvider).approveAll();
      _toast('Approved $approved student${approved == 1 ? '' : 's'}.');
      ref.invalidate(pendingSignupsProvider);
    } catch (error) {
      _toast(_message(error));
    } finally {
      if (mounted) setState(() => _approvingAll = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final pending = ref.watch(pendingSignupsProvider);
    final theme = Theme.of(context);
    return Scaffold(
      appBar: AppBar(title: const Text('Student sign-ups')),
      floatingActionButton: pending.maybeWhen(
        data: (items) => items.length > 1
            ? FloatingActionButton.extended(
                key: const Key('approve-all'),
                onPressed: _approvingAll ? null : () => _approveAll(items.length),
                icon: const Icon(Icons.done_all),
                label: Text(_approvingAll ? 'Approving…' : 'Approve all (${items.length})'),
              )
            : null,
        orElse: () => null,
      ),
      body: RefreshIndicator(
        onRefresh: () async => ref.refresh(pendingSignupsProvider.future),
        child: pending.when(
          loading: () => const Center(child: CircularProgressIndicator()),
          error: (error, _) => ListView(children: [
            Padding(padding: const EdgeInsets.all(24), child: Text(_message(error), style: TextStyle(color: theme.colorScheme.error))),
          ]),
          data: (items) {
            if (items.isEmpty) {
              return ListView(children: const [
                SizedBox(height: 80),
                Icon(Icons.verified_user_outlined, size: 56),
                SizedBox(height: 12),
                Center(child: Text('No sign-ups are waiting for you.')),
                SizedBox(height: 4),
                Center(child: Text('Students in your classes appear here after they sign up.')),
              ]);
            }
            return ListView.separated(
              padding: const EdgeInsets.fromLTRB(16, 16, 16, 96),
              itemCount: items.length + 1,
              separatorBuilder: (_, _) => const SizedBox(height: 8),
              itemBuilder: (context, index) {
                if (index == 0) {
                  return Text(
                    'Approve only students you recognise. Each email can be linked to one number.',
                    style: theme.textTheme.bodySmall?.copyWith(color: theme.colorScheme.onSurfaceVariant),
                  );
                }
                final student = items[index - 1];
                final busy = _busy.contains(student.userId) || _approvingAll;
                return Card(
                  child: Padding(
                    padding: const EdgeInsets.all(12),
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(student.fullName, style: theme.textTheme.titleMedium),
                      const SizedBox(height: 2),
                      Text(student.studentNumber, style: theme.textTheme.bodyMedium),
                      if (student.email != null) Text(student.email!, style: theme.textTheme.bodySmall),
                      const SizedBox(height: 6),
                      Wrap(spacing: 6, runSpacing: 6, children: [
                        if (student.className != null) Chip(label: Text(student.className!), visualDensity: VisualDensity.compact),
                        if (student.room != null) Chip(label: Text('Room ${student.room}'), visualDensity: VisualDensity.compact),
                        if (student.sectionNeedsReview)
                          const Chip(
                            avatar: Icon(Icons.help_outline, size: 16),
                            label: Text('Section to confirm'),
                            visualDensity: VisualDensity.compact,
                          ),
                      ]),
                      const SizedBox(height: 8),
                      Row(mainAxisAlignment: MainAxisAlignment.end, children: [
                        TextButton(
                          onPressed: busy ? null : () => _act(student, approve: false),
                          child: const Text('Reject'),
                        ),
                        const SizedBox(width: 8),
                        FilledButton.icon(
                          key: Key('approve-${student.userId}'),
                          onPressed: busy ? null : () => _act(student, approve: true),
                          icon: const Icon(Icons.check),
                          label: const Text('Approve'),
                        ),
                      ]),
                    ]),
                  ),
                );
              },
            );
          },
        ),
      ),
    );
  }
}
