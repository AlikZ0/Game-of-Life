import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:life_quest/l10n/app_localizations.dart';

import '../../../../core/theme/app_colors.dart';
import '../../../../core/theme/app_spacing.dart';
import '../../../../core/utils/formatters.dart';
import '../../../../core/widgets/async_value_views.dart';
import '../../../../core/widgets/xp_bar.dart';
import '../../domain/entities/guild.dart';
import '../providers/social_providers.dart';
import '../widgets/leaderboard_tile.dart';
import '../../../../core/l10n/labels.dart';
import '../../../../core/widgets/feedback.dart';
import '../../../../core/router/app_routes.dart';
import 'package:go_router/go_router.dart';
import 'package:flutter/services.dart';
import '../widgets/guild_chat_tab.dart';
import '../widgets/social_sheets.dart';

/// Guild screen with three tabs: Missions, Leaderboard, Chat.
class GuildScreen extends ConsumerWidget {
  const GuildScreen({super.key});

  Future<void> _leave(BuildContext context, WidgetRef ref, Guild guild) async {
    final l10n = AppLocalizations.of(context);
    final sure = await confirm(
      context,
      title: l10n.leaveGuildTitle,
      body: guild.isLeader ? l10n.leaveGuildLeader : null,
      action: l10n.leaveGuild,
      destructive: true,
    );
    if (!sure || !context.mounted) return;
    await runAction(context, () async {
      final result = await ref
          .read(socialRepositoryProvider)
          .leaveGuild(guild.id);
      if (result.errorOrNull case final error?) throw error;
      ref.invalidate(myGuildProvider);
    });
  }

  Future<void> _copyCode(BuildContext context, String code) async {
    final l10n = AppLocalizations.of(context);
    await runAction(
      context,
      () => Clipboard.setData(ClipboardData(text: code)),
      success: l10n.inviteCodeCopied(code),
    );
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context);
    final guild = ref.watch(myGuildProvider);

    return guild.when(
      loading: () => const Scaffold(body: LoadingView()),
      error: (e, _) => Scaffold(
        appBar: AppBar(title: Text(l10n.guildTitle)),
        body: ErrorView(
          message: l10n.errorText(e),
          onRetry: () => ref.invalidate(myGuildProvider),
        ),
      ),
      data: (g) {
        if (g == null) {
          return Scaffold(
            appBar: AppBar(title: Text(l10n.guildTitle)),
            body: EmptyView(
              title: l10n.noGuild,
              subtitle: l10n.noGuildHint,
              icon: Icons.groups_rounded,
              action: FilledButton(
                onPressed: () => context.pushNamed(AppRoute.guilds.name),
                child: Text(l10n.findGuild),
              ),
            ),
          );
        }
        return DefaultTabController(
          length: 3,
          child: Scaffold(
            appBar: AppBar(
              title: Text('${g.name} [${g.tag}]'),
              actions: [
                if (g.inviteCode != null)
                  IconButton(
                    onPressed: () => _copyCode(context, g.inviteCode!),
                    tooltip: l10n.copyInviteCode,
                    icon: const Icon(Icons.person_add_alt_1_rounded),
                  ),
                IconButton(
                  onPressed: () => _leave(context, ref, g),
                  tooltip: l10n.leaveGuild,
                  icon: const Icon(Icons.logout_rounded),
                ),
              ],
              bottom: TabBar(
                tabs: [
                  Tab(text: l10n.guildMissions),
                  Tab(text: l10n.guildLeaderboard),
                  Tab(text: l10n.guildChat),
                ],
              ),
            ),
            body: TabBarView(
              children: [
                _MissionsTab(guild: g),
                _LeaderboardTab(guild: g),
                GuildChatTab(guildId: g.id),
              ],
            ),
          ),
        );
      },
    );
  }
}

class _MissionsTab extends ConsumerWidget {
  const _MissionsTab({required this.guild});
  final Guild guild;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = AppLocalizations.of(context);
    return Scaffold(
      floatingActionButton: guild.isLeader
          ? FloatingActionButton.extended(
              heroTag: null,
              onPressed: () async {
                final created = await showFormSheet<bool>(
                  context,
                  CreateMissionSheet(guildId: guild.id),
                );
                if (created == true) ref.invalidate(myGuildProvider);
              },
              icon: const Icon(Icons.add_rounded),
              label: Text(l10n.newMission),
            )
          : null,
      body: guild.missions.isEmpty
          ? EmptyView(title: l10n.missionsEmpty, icon: Icons.flag_rounded)
          : _list(l10n),
    );
  }

  Widget _list(AppLocalizations l10n) {
    return ListView.separated(
      padding: const EdgeInsets.fromLTRB(
        AppSpacing.lg,
        AppSpacing.lg,
        AppSpacing.lg,
        100,
      ),
      itemCount: guild.missions.length,
      separatorBuilder: (_, __) => AppSpacing.vLg,
      itemBuilder: (context, i) {
        final m = guild.missions[i];
        final text = Theme.of(context).textTheme;
        return Container(
          padding: const EdgeInsets.all(AppSpacing.lg),
          decoration: BoxDecoration(
            color: Theme.of(context).colorScheme.surface,
            borderRadius: AppRadius.rLg,
            border: Border.all(color: Theme.of(context).colorScheme.outline),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Expanded(child: Text(m.title, style: text.titleSmall)),
                  Text(
                    '+${l10n.goldAmount(Formatters.count(m.rewardGold))}',
                    style: text.labelMedium?.copyWith(color: AppColors.gold),
                  ),
                ],
              ),
              AppSpacing.vMd,
              XpBar(value: m.progress),
              AppSpacing.gapXs,
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text(
                    '${Formatters.count(m.currentValue)} / ${Formatters.count(m.targetValue)} ${l10n.metric(m.metric)}',
                    style: text.labelSmall,
                  ),
                  Text(
                    m.isCompleted
                        ? l10n.missionDone
                        : l10n.countdown(
                            m.expiresAt.difference(DateTime.now()),
                          ),
                    style: text.labelSmall,
                  ),
                ],
              ),
            ],
          ),
        );
      },
    );
  }
}

class _LeaderboardTab extends StatelessWidget {
  const _LeaderboardTab({required this.guild});
  final Guild guild;

  @override
  Widget build(BuildContext context) {
    final members = [...guild.members]
      ..sort((a, b) => b.weeklyXp.compareTo(a.weeklyXp));
    return ListView.builder(
      padding: const EdgeInsets.all(AppSpacing.lg),
      itemCount: members.length,
      itemBuilder: (context, i) =>
          LeaderboardTile(rank: i + 1, member: members[i]),
    );
  }
}
