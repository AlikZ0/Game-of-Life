import 'package:flutter/material.dart';

import '../../../../core/theme/app_colors.dart';

/// Mirrors Prisma `Difficulty`. Names are localized in `core/l10n/labels.dart`.
enum QuestDifficulty {
  trivial('TRIVIAL'),
  easy('EASY'),
  medium('MEDIUM'),
  hard('HARD'),
  epic('EPIC');

  const QuestDifficulty(this.apiValue);

  final String apiValue;

  Color get color => AppColors.difficulty[apiValue] ?? AppColors.info;

  static QuestDifficulty fromApi(String v) => values.firstWhere(
    (d) => d.apiValue == v,
    orElse: () => QuestDifficulty.medium,
  );
}

/// Mirrors Prisma `QuestCadence`.
enum QuestCadence {
  daily('DAILY', Icons.wb_sunny_rounded),
  weekly('WEEKLY', Icons.calendar_view_week_rounded),
  monthly('MONTHLY', Icons.calendar_month_rounded),
  oneOff('ONE_OFF', Icons.flag_rounded);

  const QuestCadence(this.apiValue, this.icon);

  final String apiValue;
  final IconData icon;

  static QuestCadence fromApi(String v) => values.firstWhere(
    (c) => c.apiValue == v,
    orElse: () => QuestCadence.daily,
  );
}

/// Mirrors Prisma `QuestStatus`.
enum QuestStatus {
  active('ACTIVE'),
  completed('COMPLETED'),
  archived('ARCHIVED');

  const QuestStatus(this.apiValue);
  final String apiValue;

  static QuestStatus fromApi(String v) => values.firstWhere(
    (s) => s.apiValue == v,
    orElse: () => QuestStatus.active,
  );
}
