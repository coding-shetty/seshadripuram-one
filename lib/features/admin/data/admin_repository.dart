import 'package:dio/dio.dart';
import '../domain/admin_models.dart';
import '../../academic/domain/academic_models.dart';

class AdminRepository {
  AdminRepository(this._dio);
  final Dio _dio;

  Future<AdminStats> getStats() async {
    final res = await _dio.get<Map<String, dynamic>>('/api/admin/stats');
    final stats = res.data?['stats'] as Map<String, dynamic>? ?? {};
    return AdminStats.fromJson(stats);
  }

  Future<List<AdminAuditLogItem>> getAuditLogs() async {
    final res = await _dio.get<Map<String, dynamic>>('/api/admin/audit-logs');
    final logs = res.data?['logs'] as List<dynamic>? ?? [];
    return logs.whereType<Map<String, dynamic>>().map(AdminAuditLogItem.fromJson).toList();
  }

  Future<List<AdminTeacherItem>> getTeachers() async {
    final res = await _dio.get<Map<String, dynamic>>('/api/admin/teachers');
    final items = res.data?['teachers'] as List<dynamic>? ?? [];
    return items.whereType<Map<String, dynamic>>().map(AdminTeacherItem.fromJson).toList();
  }

  Future<void> createTeacher({
    required String fullName,
    required String employeeId,
    required String contactEmail,
    String? department,
    String? designation,
  }) async {
    await _dio.post<dynamic>(
      '/api/admin/teachers',
      data: {
        'fullName': fullName,
        'employeeId': employeeId,
        'contactEmail': contactEmail,
        if (department != null && department.isNotEmpty) 'department': department,
        if (designation != null && designation.isNotEmpty) 'designation': designation,
      },
    );
  }

  Future<void> assignClassTeacher(String sectionId, String teacherId) async {
    await _dio.put<dynamic>(
      '/api/admin/sections/$sectionId/class-teacher',
      data: {'teacherId': teacherId},
    );
  }

  Future<void> createCollegeAnnouncement({
    required String title,
    required String body,
    String category = 'GENERAL',
    String? audienceRole = 'ALL',
  }) async {
    await _dio.post<dynamic>(
      '/api/academic/announcements',
      data: {
        'title': title,
        'body': body,
        'category': category,
        'audienceRole': audienceRole,
      },
    );
  }
}
