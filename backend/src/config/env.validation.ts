import { plainToInstance, Type } from 'class-transformer';
import {
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  MinLength,
  validateSync,
} from 'class-validator';

enum NodeEnv {
  Development = 'development',
  Test = 'test',
  Production = 'production',
}

const MIN_PRODUCTION_SECRET = 32;
/** Values from the example files that must never reach production. */
const PLACEHOLDER = /change[-_ ]?me|replace[-_ ]?me|example|placeholder|^dev-/i;

/**
 * Fail-fast validation of the environment at boot time.
 * Missing/invalid critical config throws before the app accepts traffic.
 */
class EnvironmentVariables {
  @IsEnum(NodeEnv)
  @IsOptional()
  NODE_ENV: NodeEnv = NodeEnv.Development;

  @Type(() => Number)
  @IsNumber()
  @IsOptional()
  PORT = 3000;

  @IsString()
  DATABASE_URL!: string;

  @IsString()
  @MinLength(16, { message: 'JWT_ACCESS_SECRET must be at least 16 chars' })
  JWT_ACCESS_SECRET!: string;
}

/** Settings that are fine on a laptop but not on a public server. */
function productionProblems(config: Record<string, unknown>): string[] {
  const problems: string[] = [];
  const secret = String(config.JWT_ACCESS_SECRET ?? '');
  if (secret.length < MIN_PRODUCTION_SECRET || PLACEHOLDER.test(secret)) {
    problems.push(
      `JWT_ACCESS_SECRET must be a random value of at least ${MIN_PRODUCTION_SECRET} chars (openssl rand -hex 32)`,
    );
  }
  if (String(config.CORS_ORIGINS ?? '').includes('*')) {
    problems.push('CORS_ORIGINS must list exact origins, not "*"');
  }
  if (config.STRIPE_SECRET_KEY && !config.STRIPE_WEBHOOK_SECRET) {
    problems.push('STRIPE_WEBHOOK_SECRET is required with STRIPE_SECRET_KEY');
  }
  return problems;
}

export function validateEnv(config: Record<string, unknown>) {
  const validated = plainToInstance(EnvironmentVariables, config, {
    enableImplicitConversion: true,
  });
  const problems = validateSync(validated, {
    skipMissingProperties: false,
  }).map((e) => Object.values(e.constraints ?? {}).join(', '));
  if (validated.NODE_ENV === NodeEnv.Production) {
    problems.push(...productionProblems(config));
  }
  if (problems.length > 0) {
    throw new Error(
      `Invalid environment configuration:\n${problems
        .map((p) => `  - ${p}`)
        .join('\n')}`,
    );
  }
  return validated;
}
