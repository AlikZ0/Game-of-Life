import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { TestApp } from './support/app';

/**
 * Smoke e2e: boots the full Nest app and hits the public liveness probe.
 * Illustrative — it exercises the real wiring and therefore needs a reachable
 * database (the /health handler performs a `SELECT 1` round-trip).
 */
describe('App (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    ({ app } = await TestApp.start());
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /health → 200 with a status field', async () => {
    const res = await request(app.getHttpServer()).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveProperty('status');
  });

  it('GET /health/ready → reports DB + Redis dependencies', async () => {
    const res = await request(app.getHttpServer()).get('/health/ready');
    expect(res.status).toBe(200);
    expect(res.body.data.dependencies).toHaveProperty('db');
    expect(res.body.data.dependencies).toHaveProperty('redis');
  });

  it('GET /metrics → Prometheus exposition', async () => {
    const res = await request(app.getHttpServer()).get('/metrics');
    expect(res.status).toBe(200);
    expect(res.text).toContain('http_requests_total');
  });
});
