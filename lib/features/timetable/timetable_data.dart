import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/api/api_client.dart';

const weekdays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

class EditableClass {
  const EditableClass({required this.sectionId, required this.label, this.room, this.isClassTeacher = false});

  final String sectionId;
  final String label;
  final String? room;
  final bool isClassTeacher;

  factory EditableClass.fromJson(Map<String, dynamic> json) => EditableClass(
        sectionId: json['sectionId'] as String,
        label: json['label'] as String? ?? '',
        room: json['room'] as String?,
        isClassTeacher: json['isClassTeacher'] == true,
      );
}

/// One period in the editor. Either [subjectId] (a subject of the class) or a free [label] such as "Library".
class Period {
  const Period({
    required this.dayOfWeek,
    required this.startTime,
    required this.endTime,
    this.subjectId,
    this.label,
    this.teacherId,
    this.teacherName,
    this.room,
  });

  final int dayOfWeek; // 1 = Monday … 6 = Saturday
  final String startTime; // HH:MM
  final String endTime;
  final String? subjectId;
  final String? label;
  final String? teacherId;
  final String? teacherName;
  final String? room;

  Map<String, dynamic> toJson() => {
        'dayOfWeek': dayOfWeek,
        'startTime': startTime,
        'endTime': endTime,
        if (subjectId != null) 'subjectId': subjectId else 'subject': label,
        'teacherId': teacherId,
        if (room != null && room!.isNotEmpty) 'room': room,
      };
}

class ClassSubjectOption {
  const ClassSubjectOption({required this.subjectId, required this.code, required this.name, this.teacherId, this.teacherName});

  final String subjectId;
  final String code;
  final String name;
  final String? teacherId;
  final String? teacherName;

  factory ClassSubjectOption.fromJson(Map<String, dynamic> json) => ClassSubjectOption(
        subjectId: json['subjectId'] as String,
        code: json['code'] as String? ?? '',
        name: json['name'] as String? ?? '',
        teacherId: json['teacherId'] as String?,
        teacherName: json['teacherName'] as String?,
      );
}

class ClassTimetable {
  const ClassTimetable({required this.label, this.room, required this.canEdit, required this.periods, required this.subjects});

  final String label;
  final String? room;
  final bool canEdit;
  final List<Period> periods;
  final List<ClassSubjectOption> subjects;
}

class TimetableRepository {
  TimetableRepository(this._dio);

  final Dio _dio;

  Future<List<EditableClass>> myClasses() async {
    final data = (await _dio.get<Map<String, dynamic>>('/api/timetable/my-classes')).data;
    return (data?['classes'] as List<dynamic>? ?? const []).whereType<Map<String, dynamic>>().map(EditableClass.fromJson).toList();
  }

  Future<ClassTimetable> load(String sectionId) async {
    final data = (await _dio.get<Map<String, dynamic>>('/api/timetable/classes/$sectionId')).data ?? const {};
    final subjects = (data['subjects'] as List<dynamic>? ?? const []).whereType<Map<String, dynamic>>().map(ClassSubjectOption.fromJson).toList();
    final byName = {for (final s in subjects) s.name: s};
    final info = data['class'] as Map<String, dynamic>? ?? const {};
    return ClassTimetable(
      label: info['label'] as String? ?? '',
      room: info['room'] as String?,
      canEdit: data['canEdit'] == true,
      subjects: subjects,
      periods: (data['entries'] as List<dynamic>? ?? const []).whereType<Map<String, dynamic>>().map((e) {
        final name = e['subject'] as String? ?? '';
        final subject = byName[name];
        return Period(
          dayOfWeek: (e['dayOfWeek'] as num).toInt(),
          startTime: e['startTime'] as String,
          endTime: e['endTime'] as String,
          subjectId: subject?.subjectId,
          label: subject == null ? name : null,
          teacherId: e['teacherId'] as String?,
          teacherName: (e['teacherName'] as String?)?.isEmpty == true ? null : e['teacherName'] as String?,
          room: e['room'] as String?,
        );
      }).toList(),
    );
  }

  Future<void> save(String sectionId, List<Period> periods) =>
      _dio.put<dynamic>('/api/timetable/classes/$sectionId', data: {'entries': periods.map((p) => p.toJson()).toList()});
}

final timetableRepositoryProvider = Provider<TimetableRepository>((ref) => TimetableRepository(ref.watch(apiClientProvider)));

final myEditableClassesProvider = FutureProvider.autoDispose<List<EditableClass>>((ref) => ref.watch(timetableRepositoryProvider).myClasses());
