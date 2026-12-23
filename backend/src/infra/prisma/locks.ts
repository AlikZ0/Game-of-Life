import { Character, Prisma } from '@prisma/client';

/**
 * Locks a character row for the rest of the transaction and returns its current
 * state. Everything that changes gold, XP, energy or the streak goes through
 * this lock, so concurrent requests of one player are applied one after another.
 *
 * Lock order (to stay deadlock-free): duel → guild → characters by ascending
 * id → anything that belongs to a single character.
 */
export async function lockCharacter(
  tx: Prisma.TransactionClient,
  characterId: string,
): Promise<Character | null> {
  await tx.$queryRaw`SELECT 1 FROM "characters" WHERE "id" = ${characterId} FOR UPDATE`;
  return tx.character.findUnique({ where: { id: characterId } });
}

/** Serialises membership, mission and leaderboard changes of one guild. */
export async function lockGuild(
  tx: Prisma.TransactionClient,
  guildId: string,
): Promise<void> {
  await tx.$queryRaw`SELECT 1 FROM "guilds" WHERE "id" = ${guildId} FOR UPDATE`;
}
