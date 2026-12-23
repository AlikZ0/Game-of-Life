import 'package:flutter/material.dart';

/// Icons of the avatars; the server only stores their keys.
const heroAvatars = <String, IconData>{
  'avatar_01': Icons.face_rounded,
  'avatar_02': Icons.face_3_rounded,
  'avatar_03': Icons.face_4_rounded,
  'avatar_04': Icons.face_6_rounded,
  'avatar_05': Icons.pets_rounded,
  'avatar_06': Icons.smart_toy_rounded,
};

/// How the equipped cosmetics (battle-pass rewards) change the hero card.
class HeroLooks {
  const HeroLooks({this.avatar, this.background, this.frame});

  factory HeroLooks.of(String avatarKey, Iterable<String> equipped) =>
      HeroLooks(
        avatar:
            equipped.map((k) => _cosmeticAvatars[k]).nonNulls.firstOrNull ??
            heroAvatars[avatarKey],
        background: equipped.map((k) => _themes[k]).nonNulls.firstOrNull,
        frame: equipped.map((k) => _frames[k]).nonNulls.firstOrNull,
      );

  final IconData? avatar;
  final Gradient? background;
  final Color? frame;

  static const _cosmeticAvatars = <String, IconData>{
    'avatar_phoenix': Icons.local_fire_department_rounded,
    'avatar_dragon': Icons.whatshot_rounded,
  };

  static const _themes = <String, Gradient>{
    'theme_aurora': LinearGradient(
      colors: [Color(0xFF0B7A75), Color(0xFF5B3FE0)],
      begin: Alignment.topLeft,
      end: Alignment.bottomRight,
    ),
    'theme_obsidian': LinearGradient(
      colors: [Color(0xFF23232F), Color(0xFF4A4A63)],
      begin: Alignment.topLeft,
      end: Alignment.bottomRight,
    ),
  };

  static const _frames = <String, Color>{
    'frame_ember': Color(0xFFFF8A3D),
    'frame_starlight': Color(0xFFBFD7FF),
    'frame_legend': Color(0xFFFFC848),
  };
}
