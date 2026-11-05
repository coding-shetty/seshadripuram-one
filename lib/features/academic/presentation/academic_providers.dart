import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/api/api_client.dart';
import '../data/academic_repository.dart';
import '../domain/academic_models.dart';

final academicRepositoryProvider = Provider<AcademicRepository>((ref) => AcademicRepository(ref.watch(apiClientProvider)));

final announcementsProvider = FutureProvider.autoDispose((ref) => ref.watch(academicRepositoryProvider).getAnnouncements());

final timetableProvider = FutureProvider.autoDispose((ref) => ref.watch(academicRepositoryProvider).getTimetable());

final attendanceProvider = FutureProvider.autoDispose((ref) => ref.watch(academicRepositoryProvider).getAttendance());

final sectionStudentsProvider = FutureProvider.autoDispose.family<SectionStudentRoster, String>(
  (ref, sectionId) => ref.watch(academicRepositoryProvider).getSectionStudents(sectionId),
);

final sectionAssessmentsProvider = FutureProvider.autoDispose.family<SectionAssessmentsResponse, String>(
  (ref, sectionId) => ref.watch(academicRepositoryProvider).getSectionAssessments(sectionId),
);

final assessmentMarksProvider = FutureProvider.autoDispose.family<AssessmentMarksRosterResponse, String>(
  (ref, assessmentId) => ref.watch(academicRepositoryProvider).getAssessmentMarks(assessmentId),
);

final studentGradesProvider = FutureProvider.autoDispose<StudentGradeCardSummary>(
  (ref) => ref.watch(academicRepositoryProvider).getMyGrades(),
);

final mySectionsProvider = FutureProvider.autoDispose<List<Map<String, String>>>(
  (ref) => ref.watch(academicRepositoryProvider).getMySections(),
);

final myLeavesProvider = FutureProvider.autoDispose<List<LeaveRequestItem>>(
  (ref) => ref.watch(academicRepositoryProvider).getMyLeaves(),
);

final sectionLeavesProvider = FutureProvider.autoDispose.family<List<SectionLeaveRequestItem>, String?>(
  (ref, status) => ref.watch(academicRepositoryProvider).getSectionLeaves(status: status),
);

final myClassesProvider = FutureProvider.autoDispose<List<ClassSectionItem>>(
  (ref) => ref.watch(academicRepositoryProvider).getMyClasses(),
);

final classHubDetailsProvider = FutureProvider.autoDispose.family<ClassHubDetails, String>(
  (ref, sectionId) => ref.watch(academicRepositoryProvider).getClassHubDetails(sectionId),
);

final classPostsProvider = FutureProvider.autoDispose.family<List<ClassPostItem>, String>(
  (ref, sectionId) => ref.watch(academicRepositoryProvider).getClassPosts(sectionId),
);

final postCommentsProvider = FutureProvider.autoDispose.family<List<ClassCommentItem>, String>(
  (ref, postId) => ref.watch(academicRepositoryProvider).getPostComments(postId),
);

final subjectResourcesProvider = FutureProvider.autoDispose.family<List<SubjectResourceItem>, String>(
  (ref, subjectId) => ref.watch(academicRepositoryProvider).getSubjectResources(subjectId),
);




