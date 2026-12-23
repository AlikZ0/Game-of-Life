import { Prisma } from '@prisma/client';

/** True for a unique-constraint violation, and nothing else. */
export function isUniqueViolation(e: unknown): boolean {
  return (
    e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002'
  );
}
