import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api/api_client.dart';

/// A student who signed up and is waiting for approval.
class PendingSignup {
  const PendingSignup({
    required this.userId,
    required this.studentNumber,
    required this.fullName,
    this.email,
    this.className,
    this.room,
    this.sectionNeedsReview = false,
  });

  final String userId;
  final String studentNumber;
  final String fullName;
  final String? email;
  final String? className;
  final String? room;
  final bool sectionNeedsReview;

  factory PendingSignup.fromJson(Map<String, dynamic> json) => PendingSignup(
        userId: json['userId'] as String,
        studentNumber: json['studentNumber'] as String,
        fullName: json['fullName'] as String,
        email: json['email'] as String?,
        className: json['className'] as String?,
        room: json['room'] as String?,
        sectionNeedsReview: json['sectionNeedsReview'] == true,
      );
}

class ApprovalsRepository {
  ApprovalsRepository(this._dio);

  final Dio _dio;

  Future<List<PendingSignup>> pending() async {
    final response = await _dio.get<Map<String, dynamic>>('/api/approvals/students');
    final items = response.data?['students'] as List<dynamic>? ?? const [];
    return items.whereType<Map<String, dynamic>>().map(PendingSignup.fromJson).toList();
  }

  Future<void> approve(String userId) => _dio.post<dynamic>('/api/approvals/students/$userId/approve');

  Future<void> reject(String userId) => _dio.post<dynamic>('/api/approvals/students/$userId/reject');

  /// Approves every student the caller can see. Returns how many were approved.
  Future<int> approveAll() async {
    final response = await _dio.post<Map<String, dynamic>>('/api/approvals/students/approve-all', data: const <String, dynamic>{});
    return (response.data?['approved'] as num?)?.toInt() ?? 0;
  }
}

final approvalsRepositoryProvider = Provider<ApprovalsRepository>((ref) => ApprovalsRepository(ref.watch(apiClientProvider)));

final pendingSignupsProvider = FutureProvider.autoDispose<List<PendingSignup>>(
  (ref) => ref.watch(approvalsRepositoryProvider).pending(),
);
