import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:seshadripuram_one/features/academic/domain/academic_models.dart';
import 'package:seshadripuram_one/features/academic/presentation/academic_providers.dart';
import 'package:seshadripuram_one/features/academic/presentation/live_academic_sections.dart';

const _week = [
  TimetableEntry(id: '1', dayOfWeek: 1, startTime: '09:00', endTime: '10:00', subject: 'Operating Systems', teacherName: 'Ms. Nair', room: 'N203'),
  TimetableEntry(id: '2', dayOfWeek: 4, startTime: '09:00', endTime: '10:00', subject: 'Data Structures', teacherName: 'Prof. Kumar', room: 'N203'),
];

Future<void> _pump(WidgetTester tester, Widget child) async {
  tester.view.physicalSize = const Size(800, 1400);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(ProviderScope(
    overrides: [timetableProvider.overrideWith((ref) async => _week)],
    child: MaterialApp(home: Scaffold(body: SingleChildScrollView(child: child))),
  ));
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('dashboard shows only today\'s periods', (tester) async {
    await _pump(tester, const LiveTimetableSection(limit: 2, weekday: 4));
    expect(find.text('Data Structures'), findsOneWidget);
    expect(find.text('Operating Systems'), findsNothing);
  });

  testWidgets('says so when there are no classes today', (tester) async {
    await _pump(tester, const LiveTimetableSection(limit: 2, weekday: 7));
    expect(find.text('No classes today.'), findsOneWidget);
  });

  testWidgets('full timetable lists the week by day', (tester) async {
    await _pump(tester, const LiveTimetableSection());
    expect(find.text('WEEKLY TIMETABLE'), findsOneWidget);
    expect(find.text('Monday'), findsOneWidget);
    expect(find.text('Thursday'), findsOneWidget);
    expect(find.text('Operating Systems'), findsOneWidget);
  });
}
