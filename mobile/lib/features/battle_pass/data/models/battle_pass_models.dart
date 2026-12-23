import 'package:freezed_annotation/freezed_annotation.dart';

import '../../domain/entities/battle_pass.dart';

part 'battle_pass_models.freezed.dart';
part 'battle_pass_models.g.dart';

@freezed
abstract class BattlePassResponseModel with _$BattlePassResponseModel {
  const BattlePassResponseModel._();

  const factory BattlePassResponseModel({
    SeasonModel? season,
    @Default(<BattlePassTierModel>[]) List<BattlePassTierModel> tiers,
    BattlePassProgressModel? progress,
  }) = _BattlePassResponseModel;

  factory BattlePassResponseModel.fromJson(Map<String, dynamic> json) =>
      _$BattlePassResponseModelFromJson(json);

  BattlePass toEntity() {
    final p = progress ?? const BattlePassProgressModel();
    return BattlePass(
      seasonId: season?.id ?? '',
      seasonName: season?.name ?? '',
      endAt: season?.endAt ?? DateTime.now(),
      currentTier: p.tier,
      xp: p.xp,
      isPremium: p.isPremium,
      claimedTiers: p.claimedTiers,
      claimedPremiumTiers: p.claimedPremiumTiers,
      tiers: tiers.map((t) => t.toEntity()).toList(),
    );
  }
}

@freezed
abstract class SeasonModel with _$SeasonModel {
  const factory SeasonModel({
    required String id,
    @Default('Season') String name,
    @JsonKey(name: 'startAt') DateTime? startAt,
    @JsonKey(name: 'endAt') DateTime? endAt,
  }) = _SeasonModel;

  factory SeasonModel.fromJson(Map<String, dynamic> json) =>
      _$SeasonModelFromJson(json);
}

@freezed
abstract class BattlePassTierModel with _$BattlePassTierModel {
  const BattlePassTierModel._();

  const factory BattlePassTierModel({
    required int tier,
    @JsonKey(name: 'xpRequired') @Default(0) int xpRequired,
    TierRewardModel? freeReward,
    TierRewardModel? premiumReward,
  }) = _BattlePassTierModel;

  factory BattlePassTierModel.fromJson(Map<String, dynamic> json) =>
      _$BattlePassTierModelFromJson(json);

  BattlePassTier toEntity() => BattlePassTier(
    tier: tier,
    xpRequired: xpRequired,
    freeReward: freeReward?.toEntity(),
    premiumReward: premiumReward?.toEntity(),
  );
}

@freezed
abstract class BattlePassProgressModel with _$BattlePassProgressModel {
  const factory BattlePassProgressModel({
    @Default(0) int xp,
    @Default(0) int tier,
    @JsonKey(name: 'isPremium') @Default(false) bool isPremium,
    @JsonKey(name: 'claimedTiers') @Default(<int>[]) List<int> claimedTiers,
    @Default(<int>[]) List<int> claimedPremiumTiers,
  }) = _BattlePassProgressModel;

  factory BattlePassProgressModel.fromJson(Map<String, dynamic> json) =>
      _$BattlePassProgressModelFromJson(json);
}

@freezed
abstract class TierRewardModel with _$TierRewardModel {
  const TierRewardModel._();

  const factory TierRewardModel({
    required String type,
    @Default(1) int amount,
    @Default('') String refKey,
    @Default('') String name,
  }) = _TierRewardModel;

  factory TierRewardModel.fromJson(Map<String, dynamic> json) =>
      _$TierRewardModelFromJson(json);

  TierReward toEntity() =>
      TierReward(type: type, amount: amount, refKey: refKey, name: name);
}
