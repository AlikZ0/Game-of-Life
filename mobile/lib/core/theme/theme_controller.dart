import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../config/di.dart';
import '../storage/local_store.dart';

/// The user's theme preference, persisted to [LocalStore]. Dark by default.
class ThemeController extends StateNotifier<ThemeMode> {
  ThemeController(this._store) : super(_decode(_store.themeMode));

  final LocalStore _store;

  static ThemeMode _decode(String name) => ThemeMode.values.firstWhere(
    (m) => m.name == name,
    orElse: () => ThemeMode.dark,
  );

  Future<void> setMode(ThemeMode mode) async {
    state = mode;
    await _store.setThemeMode(mode.name);
  }
}

final themeModeProvider = StateNotifierProvider<ThemeController, ThemeMode>(
  (ref) => ThemeController(ref.watch(localStoreProvider)),
);
