/**
 * Centralised, typed configuration loaded from environment variables.
 * Registered via `ConfigModule.forRoot({ load: [configuration] })`.
 */
export interface AppConfig {
  env: string;
  /** Which deployment this is (staging, production), for logs. */
  deployment: string;
  port: number;
  apiPrefix: string;
  /** `true` allows any origin; development only. */
  corsOrigins: string[] | boolean;
  logLevel: string;
  /** How many reverse proxies in front of the API to trust for client IPs. */
  trustProxyHops: number;
  swaggerEnabled: boolean;
  workerPort: number;
}

export interface JwtConfig {
  accessSecret: string;
  accessTtl: number;
  refreshTtl: number;
}

export interface RedisConfig {
  host: string;
  port: number;
  password?: string;
}

export interface OAuthConfig {
  googleClientId?: string;
  appleClientId?: string;
}

export interface BillingConfig {
  stripeSecretKey?: string;
  stripeWebhookSecret?: string;
  stripePremiumPriceId?: string;
  stripeSuccessUrl: string;
  stripeCancelUrl: string;
  /** Apple App Store shared secret for /verifyReceipt. */
  appleSharedSecret?: string;
  /** Android package name + service-account creds for the Publisher API. */
  googlePackageName?: string;
  googleServiceAccountEmail?: string;
  googleServiceAccountKey?: string;
}

export interface MailConfig {
  smtpUrl?: string;
  from: string;
}

export interface FirebaseConfig {
  projectId?: string;
  clientEmail?: string;
  privateKey?: string;
}

export interface AiConfig {
  provider: string;
  apiKey?: string;
  model: string;
}

export interface Configuration {
  app: AppConfig;
  database: { url: string };
  redis: RedisConfig;
  jwt: JwtConfig;
  oauth: OAuthConfig;
  billing: BillingConfig;
  mail: MailConfig;
  firebase: FirebaseConfig;
  ai: AiConfig;
  throttle: { ttl: number; limit: number };
}

const toInt = (v: string | undefined, fallback: number): number => {
  const n = Number(v);
  return v !== undefined && v !== '' && Number.isFinite(n) ? n : fallback;
};

const isProduction = () => process.env.NODE_ENV === 'production';

const corsOrigins = (): string[] | boolean => {
  const origins = (process.env.CORS_ORIGINS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (origins.includes('*')) return !isProduction();
  return origins.length ? origins : false;
};

export default (): Configuration => ({
  app: {
    env: process.env.NODE_ENV ?? 'development',
    deployment: process.env.APP_ENV || process.env.NODE_ENV || 'development',
    port: toInt(process.env.PORT, 3000),
    apiPrefix: process.env.API_PREFIX ?? 'api/v1',
    corsOrigins: corsOrigins(),
    logLevel: process.env.LOG_LEVEL ?? 'info',
    trustProxyHops: toInt(process.env.TRUST_PROXY_HOPS, 0),
    swaggerEnabled: process.env.SWAGGER_ENABLED
      ? process.env.SWAGGER_ENABLED === 'true'
      : !isProduction(),
    workerPort: toInt(process.env.WORKER_PORT, 9464),
  },
  database: {
    url: process.env.DATABASE_URL ?? '',
  },
  redis: {
    host: process.env.REDIS_HOST ?? 'localhost',
    port: toInt(process.env.REDIS_PORT, 6379),
    password: process.env.REDIS_PASSWORD || undefined,
  },
  jwt: {
    accessSecret: process.env.JWT_ACCESS_SECRET ?? '',
    accessTtl: toInt(process.env.JWT_ACCESS_TTL, 900),
    refreshTtl: toInt(process.env.JWT_REFRESH_TTL, 2592000),
  },
  oauth: {
    googleClientId: process.env.GOOGLE_CLIENT_ID,
    appleClientId: process.env.APPLE_CLIENT_ID,
  },
  billing: {
    stripeSecretKey: process.env.STRIPE_SECRET_KEY,
    stripeWebhookSecret: process.env.STRIPE_WEBHOOK_SECRET,
    stripePremiumPriceId: process.env.STRIPE_PREMIUM_PRICE_ID,
    stripeSuccessUrl:
      process.env.STRIPE_SUCCESS_URL || 'https://lifequest.app/billing/success',
    stripeCancelUrl:
      process.env.STRIPE_CANCEL_URL || 'https://lifequest.app/billing/cancel',
    appleSharedSecret: process.env.APPLE_SHARED_SECRET,
    googlePackageName: process.env.GOOGLE_PLAY_PACKAGE_NAME,
    googleServiceAccountEmail: process.env.GOOGLE_PLAY_SA_EMAIL,
    googleServiceAccountKey: process.env.GOOGLE_PLAY_SA_KEY,
  },
  mail: {
    smtpUrl: process.env.SMTP_URL || undefined,
    from: process.env.MAIL_FROM || 'Life Quest <no-reply@lifequest.app>',
  },
  firebase: {
    projectId: process.env.FIREBASE_PROJECT_ID,
    clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
    privateKey: process.env.FIREBASE_PRIVATE_KEY,
  },
  ai: {
    provider: process.env.AI_PROVIDER ?? 'anthropic',
    apiKey: process.env.AI_API_KEY,
    model: process.env.AI_MODEL ?? 'claude-sonnet-5',
  },
  throttle: {
    ttl: toInt(process.env.THROTTLE_TTL, 60),
    limit: toInt(process.env.THROTTLE_LIMIT, 120),
  },
});
