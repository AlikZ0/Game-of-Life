import { Injectable } from '@nestjs/common';
import { Difficulty, QuestCadence } from '@prisma/client';
import { CharacterRef } from '../../../common/decorators/current-user.decorator';
import { SubscriptionService } from '../../monetization/application/subscription.service';
import { StatsService } from '../../stats/application/stats.service';
import { LlmClient } from '../infrastructure/llm-client';

export interface SuggestedQuest {
  title: string;
  cadence: QuestCadence;
  difficulty: Difficulty;
  skillKey: string;
  rationale: string;
}

export interface CoachAnalysis {
  summary: string;
  weakAreas: string[];
  strengths: string[];
  suggestedQuests: SuggestedQuest[];
  predictedLevelIn30d: number | null;
  /** Whether the richer LLM-personalised coaching is unlocked for this user. */
  premium: boolean;
}

/**
 * The AI Coach turns behavioural data into guidance. It ships with a
 * deterministic, rule-based engine (works with zero external cost / offline)
 * and an optional LLM path (`AI_API_KEY`) that can enrich the summary and
 * personalise quests. This keeps the feature useful for free users while
 * reserving the richer LLM experience for Premium.
 */
@Injectable()
export class AiCoachService {
  constructor(
    private readonly stats: StatsService,
    private readonly subscriptions: SubscriptionService,
    private readonly llm: LlmClient,
  ) {}

  async analyze(me: CharacterRef): Promise<CoachAnalysis> {
    const [balance, dashboard, series, premium] = await Promise.all([
      this.stats.lifeBalance(me.id),
      this.stats.dashboard(me.id, me.timezone),
      this.stats.xpSeries(me.id, 14, me.timezone),
      this.subscriptions.isPremium(me.userId),
    ]);

    const weak = balance.filter((b) => b.neglected).map((b) => b.name);
    const strengths = balance.slice(0, 2).map((b) => b.name);

    const suggestedQuests = this.suggestQuests(balance);
    const predictedLevelIn30d = this.predictLevel(dashboard.level, series);

    let summary = this.buildSummary(dashboard, weak, strengths);

    // LLM enrichment is a Premium perk: only run it for subscribers, and only
    // when an AI provider key is configured. Free users get the (still useful)
    // rule-based summary above.
    if (premium && this.llm.enabled) {
      summary = await this.enrichWithLlm(summary, {
        weak,
        strengths,
        streak: dashboard.currentStreak,
        questsCompleted30d: dashboard.questsCompleted30d,
      });
    }

    return {
      summary,
      weakAreas: weak,
      strengths,
      suggestedQuests,
      predictedLevelIn30d,
      premium,
    };
  }

  /**
   * The Premium LLM path: rewrite the rule-based summary into personalised,
   * empathetic coaching using the configured provider. Only anonymised,
   * aggregate stats are sent — never identifiers or raw content. Falls back to
   * the base summary if the provider is unavailable or returns nothing, so it
   * can never break the free analysis.
   */
  private async enrichWithLlm(
    baseSummary: string,
    context: {
      weak: string[];
      strengths: string[];
      streak: number;
      questsCompleted30d: number;
    },
  ): Promise<string> {
    const prompt = [
      'You are a warm, motivating life-RPG coach. Rewrite the stats below into',
      '2-3 sentences of encouraging, concrete, actionable coaching. Address the',
      'player as "you". Do not invent numbers beyond those given.',
      '',
      `Quests completed in the last 30 days: ${context.questsCompleted30d}`,
      `Current streak: ${context.streak} day(s)`,
      `Strengths: ${context.strengths.join(', ') || 'none yet'}`,
      `Neglected areas: ${context.weak.join(', ') || 'none'}`,
      '',
      `Rule-based summary to improve: "${baseSummary}"`,
    ].join('\n');

    const enriched = await this.llm.complete({
      system: 'You are an encouraging productivity and self-improvement coach.',
      prompt,
      maxTokens: 300,
    });
    return enriched ?? baseSummary;
  }

  /** Generate personalised quests biased toward neglected skills. */
  suggestQuests(
    balance: { key: string; name: string; neglected: boolean }[],
  ): SuggestedQuest[] {
    const templates: Record<string, string> = {
      programming: 'Code for 30 focused minutes',
      fitness: 'Complete a 20-minute workout',
      reading: 'Read 15 pages of a book',
      english: 'Practice English for 15 minutes',
      business: 'Work on your side project for 30 minutes',
      finance: 'Review your budget / track expenses',
      leadership: 'Mentor or give feedback to someone',
      discipline: 'Wake up on time and plan your day',
    };
    const targets = balance
      .filter((b) => b.neglected)
      .slice(0, 3)
      .concat(balance.slice(0, 1)); // include one strength to stay motivating
    return targets.map((t) => ({
      title: templates[t.key] ?? `Improve your ${t.name}`,
      cadence: QuestCadence.DAILY,
      difficulty: t.neglected ? Difficulty.EASY : Difficulty.MEDIUM,
      skillKey: t.key,
      rationale: t.neglected
        ? `${t.name} is under 5% of your recent XP — a small daily habit will rebalance your life.`
        : `Keep the momentum on ${t.name}, one of your strengths.`,
    }));
  }

  /** Linear projection of level from recent XP velocity (bounded, honest). */
  private predictLevel(
    currentLevel: number,
    series: { date: string; xp: number }[],
  ): number | null {
    if (series.length === 0) return null;
    const avgDaily = series.reduce((s, p) => s + p.xp, 0) / 14; // idle days count too
    // ~ how many levels the projected 30-day XP roughly buys (heuristic).
    const projectedXp = avgDaily * 30;
    const levelsGained = Math.floor(
      projectedXp / (100 * Math.sqrt(currentLevel)),
    );
    return currentLevel + Math.max(0, levelsGained);
  }

  private buildSummary(
    dashboard: { currentStreak: number; questsCompleted30d: number },
    weak: string[],
    strengths: string[],
  ): string {
    const parts: string[] = [];
    parts.push(
      `You've completed ${dashboard.questsCompleted30d} quests in the last 30 days`,
    );
    if (dashboard.currentStreak > 0) {
      parts.push(`and you're on a ${dashboard.currentStreak}-day streak 🔥`);
    }
    if (strengths.length) parts.push(`Strengths: ${strengths.join(', ')}.`);
    if (weak.length) {
      parts.push(`Consider more attention on: ${weak.join(', ')}.`);
    }
    return parts.join(' ');
  }
}
