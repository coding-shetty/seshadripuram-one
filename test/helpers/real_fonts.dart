import 'dart:io';

import 'package:flutter/services.dart';

/// Loads the fonts phones really show. The default test font is about twice as
/// wide, so it reports text overflows that never happen on a phone.
Future<void> loadRealFonts() async {
  Future<ByteData> read(String path) async => ByteData.sublistView(await File(path).readAsBytes());
  final outfit = FontLoader('Outfit');
  for (final weight in ['Regular', 'Medium', 'SemiBold', 'Bold', 'ExtraBold']) {
    outfit.addFont(read('assets/fonts/outfit/Outfit-$weight.ttf'));
  }
  await outfit.load();
  final sdkFonts = '${Platform.environment['FLUTTER_ROOT']}/bin/cache/artifacts/material_fonts';
  await (FontLoader('MaterialIcons')..addFont(read('$sdkFonts/MaterialIcons-Regular.otf'))).load();
}
