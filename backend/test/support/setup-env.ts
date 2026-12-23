// Runs before each suite's imports. DATABASE_URL and REDIS_* come from outside.
process.env.JWT_ACCESS_SECRET ??= 'e2e-only-access-secret-0123456789abcdef';
process.env.LOG_LEVEL ??= 'silent';
// Each test player gets an address of their own through X-Forwarded-For.
process.env.TRUST_PROXY_HOPS = '1';
process.env.STRIPE_SECRET_KEY = 'sk_test_e2e';
process.env.STRIPE_WEBHOOK_SECRET = 'whsec_e2e';
process.env.CORS_ORIGINS = 'http://localhost:8080';
