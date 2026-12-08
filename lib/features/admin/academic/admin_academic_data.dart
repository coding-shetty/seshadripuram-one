import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/api/api_client.dart';

class AdminDepartment {
  const AdminDepartment({required this.id, required this.code, required this.name, this.hodTeacherId, this.hodName});

  final String id;
  final String code;
  final String name;
  final String? hodTeacherId;
  final String? hodName;

  factory AdminDepartment.fromJson(Map<String, dynamic> json) => AdminDepartment(
        id: json['id'] as String,
        code: json['code'] as String? ?? '',
        name: json['name'] as String? ?? '',
        hodTeacherId: json['hodTeacherId'] as String?,
        hodName: json['hodName'] as String?,
      );
}

class AdminClass {
  const AdminClass({
    required this.sectionId,
    required this.label,
    required this.programCode,
    required this.programName,
    required this.departmentId,
    required this.semesterNumber,
    required this.sectionName,
    this.room,
    this.floor,
    this.classTeacherId,
    this.classTeacherName,
    this.studentCount = 0,
    this.needsReviewCount = 0,
  });

  final String sectionId;
  final String label;
  final String programCode;
  final String programName;
  final String departmentId;
  final int semesterNumber;
  final String sectionName;
  final String? room;
  final String? floor;
  final String? classTeacherId;
  final String? classTeacherName;
  final int studentCount;
  final int needsReviewCount;

  String get location => [if (room != null) 'Room $room', ?floor].join(' • ');

  factory AdminClass.fromJson(Map<String, dynamic> json) => AdminClass(
        sectionId: json['sectionId'] as String,
        label: json['label'] as String? ?? '',
        programCode: json['programCode'] as String? ?? '',
        programName: json['programName'] as String? ?? '',
        departmentId: json['departmentId'] as String? ?? '',
        semesterNumber: (json['semesterNumber'] as num?)?.toInt() ?? 0,
        sectionName: json['sectionName'] as String? ?? '',
        room: json['room'] as String?,
        floor: json['floor'] as String?,
        classTeacherId: json['classTeacherId'] as String?,
        classTeacherName: json['classTeacherName'] as String?,
        studentCount: (json['studentCount'] as num?)?.toInt() ?? 0,
        needsReviewCount: (json['needsReviewCount'] as num?)?.toInt() ?? 0,
      );
}

class AdminClassesOverview {
  const AdminClassesOverview({required this.departments, required this.classes});

  final List<AdminDepartment> departments;
  final List<AdminClass> classes;
}

class AdminClassStudent {
  const AdminClassStudent({
    required this.studentId,
    required this.studentNumber,
    required this.fullName,
    required this.accountStatus,
    required this.needsReview,
  });

  final String studentId;
  final String studentNumber;
  final String fullName;
  final String accountStatus;
  final bool needsReview;

  String get statusLabel => switch (accountStatus) {
        'ACTIVE' => 'Active',
        'PENDING_APPROVAL' => 'Waiting for approval',
        _ => 'Not signed up',
      };

  factory AdminClassStudent.fromJson(Map<String, dynamic> json) => AdminClassStudent(
        studentId: json['studentId'] as String,
        studentNumber: json['studentNumber'] as String? ?? '',
        fullName: json['fullName'] as String? ?? '',
        accountStatus: json['accountStatus'] as String? ?? 'PRE_PROVISIONED',
        needsReview: json['needsReview'] == true,
      );
}

class AdminClassSubject {
  const AdminClassSubject({
    required this.offeringId,
    required this.subjectId,
    required this.code,
    required this.name,
    this.credits,
    this.teacherId,
    this.teacherName,
  });

  final String offeringId;
  final String subjectId;
  final String code;
  final String name;
  final int? credits;
  final String? teacherId;
  final String? teacherName;

  factory AdminClassSubject.fromJson(Map<String, dynamic> json) => AdminClassSubject(
        offeringId: json['offeringId'] as String,
        subjectId: json['subjectId'] as String,
        code: json['code'] as String? ?? '',
        name: json['name'] as String? ?? '',
        credits: (json['credits'] as num?)?.toInt(),
        teacherId: json['teacherId'] as String?,
        teacherName: json['teacherName'] as String?,
      );
}

class AdminClassDetail {
  const AdminClassDetail({required this.info, required this.students, required this.subjects});

  final AdminClass info;
  final List<AdminClassStudent> students;
  final List<AdminClassSubject> subjects;
}

class AdminSubject {
  const AdminSubject({required this.id, required this.departmentId, required this.code, required this.name, this.credits});

  final String id;
  final String departmentId;
  final String code;
  final String name;
  final int? credits;

  factory AdminSubject.fromJson(Map<String, dynamic> json) => AdminSubject(
        id: json['id'] as String,
        departmentId: json['departmentId'] as String? ?? '',
        code: json['code'] as String? ?? '',
        name: json['name'] as String? ?? '',
        credits: (json['credits'] as num?)?.toInt(),
      );
}

List<T> _list<T>(dynamic raw, T Function(Map<String, dynamic>) parse) =>
    (raw as List<dynamic>? ?? const []).whereType<Map<String, dynamic>>().map(parse).toList();

class AdminAcademicRepository {
  AdminAcademicRepository(this._dio);

  final Dio _dio;

  Future<AdminClassesOverview> classes() async {
    final data = (await _dio.get<Map<String, dynamic>>('/api/admin/classes')).data ?? const {};
    return AdminClassesOverview(
      departments: _list(data['departments'], AdminDepartment.fromJson),
      classes: _list(data['classes'], AdminClass.fromJson),
    );
  }

  Future<AdminClassDetail> classDetail(String sectionId) async {
    final data = (await _dio.get<Map<String, dynamic>>('/api/admin/classes/$sectionId')).data ?? const {};
    return AdminClassDetail(
      info: AdminClass.fromJson({...(data['class'] as Map<String, dynamic>? ?? const {}), 'sectionId': sectionId}),
      students: _list(data['students'], AdminClassStudent.fromJson),
      subjects: _list(data['subjects'], AdminClassSubject.fromJson),
    );
  }

  Future<List<AdminSubject>> subjects({String? departmentId}) async {
    final data = (await _dio.get<Map<String, dynamic>>(
      '/api/admin/subjects',
      queryParameters: {'departmentId': ?departmentId},
    )).data;
    return _list(data?['subjects'], AdminSubject.fromJson);
  }

  Future<String> createSubject({required String departmentId, required String code, required String name, int? credits}) async {
    final data = (await _dio.post<Map<String, dynamic>>('/api/admin/subjects', data: {
      'departmentId': departmentId,
      'code': code,
      'name': name,
      'credits': ?credits,
    })).data;
    return (data?['subject'] as Map<String, dynamic>?)?['id'] as String? ?? '';
  }

  Future<void> addSubjectToClass(String sectionId, {required String subjectId, String? teacherId}) =>
      _dio.post<dynamic>('/api/admin/classes/$sectionId/subjects', data: {'subjectId': subjectId, 'teacherId': teacherId});

  Future<void> setSubjectTeacher(String offeringId, String? teacherId) =>
      _dio.put<dynamic>('/api/admin/offerings/$offeringId/teacher', data: {'teacherId': teacherId});

  Future<void> removeSubjectFromClass(String offeringId) => _dio.delete<dynamic>('/api/admin/offerings/$offeringId');

  Future<void> setClassTeacher(String sectionId, String teacherId) =>
      _dio.put<dynamic>('/api/admin/sections/$sectionId/class-teacher', data: {'teacherId': teacherId});

  Future<void> setHod(String departmentId, String? teacherId) =>
      _dio.put<dynamic>('/api/admin/departments/$departmentId/hod', data: {'teacherId': teacherId});

  Future<void> moveStudent(String studentId, String sectionId) =>
      _dio.put<dynamic>('/api/admin/students/$studentId/class', data: {'sectionId': sectionId});

  Future<void> confirmStudentClass(String studentId) => _dio.post<dynamic>('/api/admin/students/$studentId/confirm-class');
}

final adminAcademicRepositoryProvider = Provider<AdminAcademicRepository>((ref) => AdminAcademicRepository(ref.watch(apiClientProvider)));

final adminClassesProvider = FutureProvider.autoDispose<AdminClassesOverview>((ref) => ref.watch(adminAcademicRepositoryProvider).classes());

final adminClassDetailProvider = FutureProvider.autoDispose.family<AdminClassDetail, String>(
  (ref, sectionId) => ref.watch(adminAcademicRepositoryProvider).classDetail(sectionId),
);
