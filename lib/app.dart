import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'core/router/app_router.dart';
import 'core/theme/app_theme.dart';

/// Keeps every screen, pop-up form and button above the phone's own
/// navigation buttons, which newer Android versions draw on top of the app.
Widget appFrame(BuildContext context, Widget? child) => ColoredBox(
      color: Theme.of(context).scaffoldBackgroundColor,
      child: SafeArea(top: false, left: false, right: false, child: child ?? const SizedBox.shrink()),
    );

class SeshadripuramOneApp extends ConsumerWidget {
  const SeshadripuramOneApp({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final goRouter = ref.watch(appRouterProvider);

    return MaterialApp.router(
      title: 'Seshadripuram One',
      theme: AppTheme.lightTheme,
      // The app always uses the light college theme, whatever the phone's setting.
      themeMode: ThemeMode.light,
      builder: appFrame,
      routerConfig: goRouter,
    );
  }
}
