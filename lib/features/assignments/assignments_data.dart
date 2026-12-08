import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api/api_client.dart';

class StudentAssignment {
  const StudentAssignment({
    required this.id,
    required this.title,
    required this.subjectName,
    required this.subjectCode,
    required this.dueDate,
    required this.maxMarks,
    required this.state,
    this.description,
    this.marksObtained,
  });

  final String id;
  final String title;
  final String subjectName;
  final String subjectCode;
  final String dueDate;
  final double maxMarks;
  /// DUE, PAST_DUE or GRADED.
  final String state;
  final String? description;
  final double? marksObtained;

  factory StudentAssignment.fromJson(Map<String, dynamic> json) => StudentAssignment(
        id: json['id'] as String,
        title: json['title'] as String? ?? '',
        subjectName: json['subjectName'] as String? ?? '',
        subjectCode: json['subjectCode'] as String? ?? '',
        dueDate: json['dueDate'] as String? ?? '',
        maxMarks: (json['maxMarks'] as num?)?.toDouble() ?? 0,
        state: json['state'] as String? ?? 'DUE',
        description: json['description'] as String?,
        marksObtained: (json['marksObtained'] as num?)?.toDouble(),
      );
}

class AssignmentsRepository {
  AssignmentsRepository(this._dio);

  final Dio _dio;

  Future<List<StudentAssignment>> mine() async {
    final data = (await _dio.get<Map<String, dynamic>>('/api/academic/my-assignments')).data;
    return (data?['assignments'] as List<dynamic>? ?? const []).whereType<Map<String, dynamic>>().map(StudentAssignment.fromJson).toList();
  }
}

final assignmentsRepositoryProvider = Provider<AssignmentsRepository>((ref) => AssignmentsRepository(ref.watch(apiClientProvider)));

final myAssignmentsProvider = FutureProvider.autoDispose<List<StudentAssignment>>((ref) => ref.watch(assignmentsRepositoryProvider).mine());
