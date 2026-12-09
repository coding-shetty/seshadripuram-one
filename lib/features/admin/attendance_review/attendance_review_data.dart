import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/api/api_client.dart';

class ClassAttendanceSummary {
  const ClassAttendanceSummary({required this.sectionId, required this.label, required this.programCode, required this.students, this.averagePercent, required this.belowThreshold});

  final String sectionId;
  final String label;
  final String programCode;
  final int students;
  final double? averagePercent; // null when no attendance has been taken yet
  final int belowThreshold;

  factory ClassAttendanceSummary.fromJson(Map<String, dynamic> json) => ClassAttendanceSummary(
        sectionId: json['sectionId'] as String,
        label: json['label'] as String? ?? '',
        programCode: json['programCode'] as String? ?? '',
        students: (json['students'] as num?)?.toInt() ?? 0,
        averagePercent: (json['averagePercent'] as num?)?.toDouble(),
        belowThreshold: (json['belowThreshold'] as num?)?.toInt() ?? 0,
      );
}

class StudentAttendanceRow {
  const StudentAttendanceRow({required this.studentNumber, required this.fullName, required this.attended, required this.total, required this.percent, this.classLabel});

  final String studentNumber;
  final String fullName;
  final int attended;
  final int total;
  final double percent;
  final String? classLabel;

  factory StudentAttendanceRow.fromJson(Map<String, dynamic> json) => StudentAttendanceRow(
        studentNumber: json['studentNumber'] as String? ?? '',
        fullName: json['fullName'] as String? ?? '',
        attended: (json['attended'] as num?)?.toInt() ?? 0,
        total: (json['total'] as num?)?.toInt() ?? 0,
        percent: (json['percent'] as num?)?.toDouble() ?? 0,
        classLabel: json['classLabel'] as String?,
      );
}

class AttendanceReview {
  const AttendanceReview({required this.threshold, required this.classes, required this.belowThreshold});

  final int threshold;
  final List<ClassAttendanceSummary> classes;
  final List<StudentAttendanceRow> belowThreshold;
}

class SubjectAttendance {
  const SubjectAttendance({required this.subjectName, required this.attended, required this.total, required this.percent});

  final String subjectName;
  final int attended;
  final int total;
  final double percent;
}

class ClassAttendanceDetail {
  const ClassAttendanceDetail({required this.label, required this.students, required this.bySubject});

  final String label;
  final List<StudentAttendanceRow> students;
  final List<SubjectAttendance> bySubject;
}

List<Map<String, dynamic>> _maps(dynamic raw) => (raw as List<dynamic>? ?? const []).whereType<Map<String, dynamic>>().toList();

class AttendanceReviewRepository {
  AttendanceReviewRepository(this._dio);

  final Dio _dio;

  Future<AttendanceReview> overview({int threshold = 75}) async {
    final data = (await _dio.get<Map<String, dynamic>>('/api/admin/attendance-review', queryParameters: {'threshold': threshold})).data ?? const {};
    return AttendanceReview(
      threshold: (data['threshold'] as num?)?.toInt() ?? threshold,
      classes: _maps(data['classes']).map(ClassAttendanceSummary.fromJson).toList(),
      belowThreshold: _maps(data['belowThreshold']).map(StudentAttendanceRow.fromJson).toList(),
    );
  }

  Future<ClassAttendanceDetail> classDetail(String sectionId) async {
    final data = (await _dio.get<Map<String, dynamic>>('/api/admin/attendance-review/classes/$sectionId')).data ?? const {};
    return ClassAttendanceDetail(
      label: (data['class'] as Map<String, dynamic>?)?['label'] as String? ?? '',
      students: _maps(data['students']).map(StudentAttendanceRow.fromJson).toList(),
      bySubject: _maps(data['bySubject'])
          .map((s) => SubjectAttendance(
                subjectName: s['subjectName'] as String? ?? 'General',
                attended: (s['attended'] as num?)?.toInt() ?? 0,
                total: (s['total'] as num?)?.toInt() ?? 0,
                percent: (s['percent'] as num?)?.toDouble() ?? 0,
              ))
          .toList(),
    );
  }
}

final attendanceReviewRepositoryProvider = Provider<AttendanceReviewRepository>((ref) => AttendanceReviewRepository(ref.watch(apiClientProvider)));

final attendanceReviewProvider = FutureProvider.autoDispose.family<AttendanceReview, int>(
  (ref, threshold) => ref.watch(attendanceReviewRepositoryProvider).overview(threshold: threshold),
);

final classAttendanceProvider = FutureProvider.autoDispose.family<ClassAttendanceDetail, String>(
  (ref, sectionId) => ref.watch(attendanceReviewRepositoryProvider).classDetail(sectionId),
);
