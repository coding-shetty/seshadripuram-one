import 'package:dio/dio.dart';

import '../domain/academic_models.dart';

class AcademicRepository {
  AcademicRepository(this._dio);

  final Dio _dio;

  Future<List<AcademicAnnouncement>> getAnnouncements() async {
    final response = await _dio.get<Map<String, dynamic>>('/api/academic/announcements');
    final items = response.data?['announcements'] as List<dynamic>? ?? const [];
    return items.whereType<Map<String, dynamic>>().map(AcademicAnnouncement.fromJson).toList();
  }

  Future<List<TimetableEntry>> getTimetable() async {
    final response = await _dio.get<Map<String, dynamic>>('/api/academic/timetable');
    final items = response.data?['timetable'] as List<dynamic>? ?? const [];
    return items.whereType<Map<String, dynamic>>().map(TimetableEntry.fromJson).toList();
  }

  Future<AttendanceSummary> getAttendance() async {
    final response = await _dio.get<Map<String, dynamic>>('/api/academic/attendance');
    return AttendanceSummary.fromJson(response.data ?? {});
  }

  Future<SectionStudentRoster> getSectionStudents(String sectionId) async {
    final response = await _dio.get<Map<String, dynamic>>('/api/academic/sections/$sectionId/students');
    return SectionStudentRoster.fromJson(response.data ?? {});
  }

  Future<void> submitAttendance({
    required String sectionId,
    String? subjectId,
    required String date,
    required int period,
    required List<Map<String, dynamic>> records,
  }) async {
    await _dio.post<dynamic>(
      '/api/academic/attendance',
      data: {
        'sectionId': sectionId,
        if (subjectId != null && subjectId.isNotEmpty) 'subjectId': subjectId,
        'date': date,
        'period': period,
        'records': records,
      },
    );
  }

  Future<SectionAssessmentsResponse> getSectionAssessments(String sectionId) async {
    final response = await _dio.get<Map<String, dynamic>>('/api/academic/sections/$sectionId/assessments');
    return SectionAssessmentsResponse.fromJson(response.data ?? {});
  }

  Future<String> createAssessment({
    required String sectionId,
    required String title,
    required String assessmentType,
    required String subjectId,
    required double maxMarks,
    required int weightage,
    required String date,
    String? description,
    String? dueDate,
  }) async {
    final response = await _dio.post<Map<String, dynamic>>(
      '/api/academic/sections/$sectionId/assessments',
      data: {
        'title': title,
        'assessmentType': assessmentType,
        'subjectId': subjectId,
        'maxMarks': maxMarks,
        'weightage': weightage,
        'date': date,
        if (description != null && description.isNotEmpty) 'description': description,
        'dueDate': ?dueDate,
      },
    );
    return response.data?['assessmentId']?.toString() ?? '';
  }

  Future<AssessmentMarksRosterResponse> getAssessmentMarks(String assessmentId) async {
    final response = await _dio.get<Map<String, dynamic>>('/api/academic/assessments/$assessmentId/marks');
    return AssessmentMarksRosterResponse.fromJson(response.data ?? {});
  }

  Future<void> submitAssessmentMarks({
    required String assessmentId,
    required List<Map<String, dynamic>> records,
  }) async {
    await _dio.post<dynamic>(
      '/api/academic/assessments/$assessmentId/marks',
      data: {
        'records': records,
      },
    );
  }

  Future<StudentGradeCardSummary> getMyGrades() async {
    final response = await _dio.get<Map<String, dynamic>>('/api/academic/my-grades');
    return StudentGradeCardSummary.fromJson(response.data ?? {});
  }

  Future<List<Map<String, String>>> getMySections() async {
    final response = await _dio.get<Map<String, dynamic>>('/api/academic/my-sections');
    final items = response.data?['sections'] as List<dynamic>? ?? const [];
    return items.whereType<Map<String, dynamic>>().map((s) => {
      'id': s['id']?.toString() ?? '',
      // Many classes are just called "A", so prefer "BCA · Sem 3 · A".
      'name': (s['label'] ?? s['name'])?.toString() ?? '',
    }).toList();
  }

  Future<void> applyLeave({
    required String leaveType,
    required String startDate,
    required String endDate,
    required String reason,
    String? documentUrl,
  }) async {
    await _dio.post<dynamic>(
      '/api/academic/leave-requests',
      data: {
        'leaveType': leaveType,
        'startDate': startDate,
        'endDate': endDate,
        'reason': reason,
        if (documentUrl != null && documentUrl.isNotEmpty) 'documentUrl': documentUrl,
      },
    );
  }

  Future<List<LeaveRequestItem>> getMyLeaves() async {
    final response = await _dio.get<Map<String, dynamic>>('/api/academic/my-leave-requests');
    final items = response.data?['leaveRequests'] as List<dynamic>? ?? const [];
    return items.whereType<Map<String, dynamic>>().map(LeaveRequestItem.fromJson).toList();
  }

  Future<List<SectionLeaveRequestItem>> getSectionLeaves({String? status}) async {
    final query = (status != null && status.isNotEmpty) ? '?status=$status' : '';
    final response = await _dio.get<Map<String, dynamic>>('/api/academic/section-leave-requests$query');
    final items = response.data?['leaveRequests'] as List<dynamic>? ?? const [];
    return items.whereType<Map<String, dynamic>>().map(SectionLeaveRequestItem.fromJson).toList();
  }

  Future<void> reviewLeave({
    required String leaveId,
    required String status,
    String? reviewRemarks,
  }) async {
    await _dio.patch<dynamic>(
      '/api/academic/leave-requests/$leaveId/review',
      data: {
        'status': status,
        if (reviewRemarks != null && reviewRemarks.isNotEmpty) 'reviewRemarks': reviewRemarks,
      },
    );
  }

  // --- Class Hub ---
  Future<List<ClassSectionItem>> getMyClasses() async {
    final response = await _dio.get<Map<String, dynamic>>('/api/class-hub/my-classes');
    final items = response.data?['sections'] as List<dynamic>? ?? const [];
    return items.whereType<Map<String, dynamic>>().map(ClassSectionItem.fromJson).toList();
  }

  Future<ClassHubDetails> getClassHubDetails(String sectionId) async {
    final response = await _dio.get<Map<String, dynamic>>('/api/class-hub/sections/$sectionId');
    return ClassHubDetails.fromJson(response.data ?? {});
  }

  Future<List<ClassTeacherInfo>> getAvailableFaculty(String sectionId) async {
    final response = await _dio.get<Map<String, dynamic>>('/api/class-hub/sections/$sectionId/available-faculty');
    final items = response.data?['faculty'] as List<dynamic>? ?? const [];
    return items.whereType<Map<String, dynamic>>().map(ClassTeacherInfo.fromJson).toList();
  }

  Future<void> inviteFaculty(String sectionId, String teacherId) async {
    await _dio.post<dynamic>(
      '/api/class-hub/sections/$sectionId/faculty',
      data: {'teacherId': teacherId},
    );
  }

  Future<void> removeFaculty(String sectionId, String teacherId) async {
    await _dio.delete<dynamic>('/api/class-hub/sections/$sectionId/faculty/$teacherId');
  }

  Future<List<ClassPostItem>> getClassPosts(String sectionId) async {
    final response = await _dio.get<Map<String, dynamic>>('/api/class-hub/sections/$sectionId/posts');
    final items = response.data?['posts'] as List<dynamic>? ?? const [];
    return items.whereType<Map<String, dynamic>>().map(ClassPostItem.fromJson).toList();
  }

  Future<void> createClassPost({
    required String sectionId,
    required String title,
    required String content,
    String? attachmentUrl,
    bool isPinned = false,
  }) async {
    await _dio.post<dynamic>(
      '/api/class-hub/sections/$sectionId/posts',
      data: {
        'title': title,
        'content': content,
        if (attachmentUrl != null && attachmentUrl.isNotEmpty) 'attachmentUrl': attachmentUrl,
        'isPinned': isPinned,
      },
    );
  }

  Future<List<ClassCommentItem>> getPostComments(String postId) async {
    final response = await _dio.get<Map<String, dynamic>>('/api/class-hub/posts/$postId/comments');
    final items = response.data?['comments'] as List<dynamic>? ?? const [];
    return items.whereType<Map<String, dynamic>>().map(ClassCommentItem.fromJson).toList();
  }

  Future<void> createPostComment({
    required String postId,
    required String content,
  }) async {
    await _dio.post<dynamic>(
      '/api/class-hub/posts/$postId/comments',
      data: {'content': content},
    );
  }

  // --- Subject Resources ---
  Future<List<SubjectResourceItem>> getSubjectResources(String subjectId, {int? unit, String? type}) async {
    final queryParams = <String, dynamic>{};
    if (unit != null) queryParams['unit'] = unit;
    if (type != null && type.isNotEmpty) queryParams['type'] = type;

    final response = await _dio.get<Map<String, dynamic>>(
      '/api/resources/subjects/$subjectId',
      queryParameters: queryParams,
    );
    final items = response.data?['resources'] as List<dynamic>? ?? const [];
    return items.whereType<Map<String, dynamic>>().map(SubjectResourceItem.fromJson).toList();
  }

  Future<void> uploadSubjectResource({
    required String subjectId,
    required String title,
    String? description,
    required String resourceType,
    int? unitNumber,
    required String fileUrl,
    required String fileName,
    String? fileSize,
    String? sectionId,
  }) async {
    final data = <String, dynamic>{
      'title': title,
      'resourceType': resourceType,
      'fileUrl': fileUrl,
      'fileName': fileName,
    };
    if (description != null) data['description'] = description;
    if (unitNumber != null) data['unitNumber'] = unitNumber;
    if (fileSize != null) data['fileSize'] = fileSize;
    if (sectionId != null) data['sectionId'] = sectionId;

    await _dio.post<dynamic>(
      '/api/resources/subjects/$subjectId',
      data: data,
    );
  }

  Future<void> deleteSubjectResource(String resourceId) async {
    await _dio.delete<dynamic>('/api/resources/$resourceId');
  }
}


