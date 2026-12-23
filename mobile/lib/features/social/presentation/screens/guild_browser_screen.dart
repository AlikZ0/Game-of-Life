import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:life_quest/l10n/app_localizations.dart';

import '../../../../core/l10n/labels.dart';
import '../../../../core/router/app_routes.dart';
import '../../../../core/theme/app_spacing.dart';
import '../../../../core/utils/formatters.dart';
import '../../../../core/widgets/async_value_views.dart';
import '../../../../core/widgets/feedback.dart';
import '../../domain/entities/guild.dart';
import '../providers/social_providers.dart';
import '../widgets/social_sheets.dart';

/// Public guilds ranked by level and XP. For a player without a guild it is
/// also the place to join or found one.
class GuildBrowserScreen extends ConsumerStatefulWidget {
  const GuildBrowserScreen({super.key});

  @override
  ConsumerState<GuildBrowserScreen> createState() => _GuildBrowserScreenState();
}

class _GuildBrowserScreenState extends ConsumerState<GuildBrowserScreen> {
  String _search = '';

  void _joined() {
    ref.invalidate(myGuildProvider);
    context.pushReplacementNamed(AppRoute.guild.name);
  }

  Future<void> _open(Widget sheet) async {
    if (await showFormSheet<bool>(context, sheet) == true && mounted) _joined();
  }

  Future<void> _join(Guild guild) async {
    final ok = await runAction(context, () async {
      final result = await ref
          .read(socialRepositoryProvider)
          .joinGuild(guild.id);
      if (result.errorOrNull case final error?) throw error;
    });
    if (ok && mounted) _joined();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final text = Theme.of(context).textTheme;
    final mine = ref.watch(myGuildProvider);
    final guilds = ref.watch(topGuildsProvider(_search));
    final canJoin = mine.hasValue && mine.value == null;

    return Scaffold(
      appBar: AppBar(title: Text(l10n.guildRanking)),
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.all(AppSpacing.lg),
            child: TextField(
              textInputAction: TextInputAction.search,
              onSubmitted: (v) => setState(() => _search = v.trim()),
              decoration: InputDecoration(
                hintText: l10n.searchGuilds,
                prefixIcon: const Icon(Icons.search_rounded),
              ),
            ),
          ),
          if (canJoin)
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg),
              child: Wrap(
                spacing: AppSpacing.md,
                runSpacing: AppSpacing.sm,
                children: [
                  FilledButton.icon(
                    onPressed: () => _open(const CreateGuildSheet()),
                    icon: const Icon(Icons.add_rounded),
                    label: Text(l10n.createGuild),
                  ),
                  OutlinedButton.icon(
                    onPressed: () => _open(const JoinByCodeSheet()),
                    icon: const Icon(Icons.key_rounded),
                    label: Text(l10n.joinByCode),
                  ),
                ],
              ),
            ),
          Expanded(
            child: guilds.when(
              loading: () => const LoadingView(),
              error: (e, _) => ErrorView(
                message: l10n.errorText(e),
                onRetry: () => ref.invalidate(topGuildsProvider),
              ),
              data: (list) => list.isEmpty
                  ? EmptyView(
                      title: l10n.noGuildsFound,
                      icon: Icons.groups_rounded,
                    )
                  : ListView.builder(
                      padding: const EdgeInsets.all(AppSpacing.sm),
                      itemCount: list.length,
                      itemBuilder: (context, i) {
                        final g = list[i];
                        return ListTile(
                          leading: SizedBox(
                            width: 28,
                            child: Text(
                              '${i + 1}',
                              style: text.titleMedium,
                              textAlign: TextAlign.center,
                            ),
                          ),
                          title: Text('${g.name} [${g.tag}]'),
                          subtitle: Text(
                            '${l10n.levelShort(g.level)} • ${Formatters.xp(g.xp)} • ${l10n.membersCount(g.memberCount)}',
                          ),
                          trailing: canJoin
                              ? TextButton(
                                  onPressed: () => _join(g),
                                  child: Text(l10n.join),
                                )
                              : mine.valueOrNull?.id == g.id
                              ? const Icon(Icons.star_rounded)
                              : null,
                        );
                      },
                    ),
            ),
          ),
        ],
      ),
    );
  }
}
