import { afterEach, expect, test, vi } from 'vitest';

vi.mock('dotenv/config', () => ({}));
vi.mock('prisma/config', () => ({
  defineConfig: (config: unknown) => config,
  env: (key: string) => {
    if (!process.env[key]) throw new Error(`Missing ${key}`);
    return process.env[key];
  },
}));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

test('migration CLI prefers DIRECT_URL over the runtime connection', async () => {
  vi.stubEnv('DIRECT_URL', 'postgresql://localhost:5432/migration');
  vi.stubEnv('DATABASE_URL', 'postgresql://localhost:6543/runtime');
  const { default: config } = await import('../../prisma.config');
  expect(config.datasource?.url).toBe('postgresql://localhost:5432/migration');
});

test('local development falls back to DATABASE_URL', async () => {
  vi.stubEnv('DIRECT_URL', '');
  vi.stubEnv('DATABASE_URL', 'postgresql://localhost:5432/local');
  const { default: config } = await import('../../prisma.config');
  expect(config.datasource?.url).toBe('postgresql://localhost:5432/local');
});

test('migration-only environments do not require DATABASE_URL', async () => {
  vi.stubEnv('DIRECT_URL', 'postgresql://localhost:5432/migration');
  vi.stubEnv('DATABASE_URL', '');
  const { default: config } = await import('../../prisma.config');
  expect(config.datasource?.url).toBe('postgresql://localhost:5432/migration');
});
