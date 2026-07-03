// backend/tests/setup.ts
// Vitest global test setup — runs before all test files.

import { vi, afterAll, beforeAll } from 'vitest';

// Set test environment variables before any module imports
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://blendify:password@localhost:5432/blendify_test';
process.env.REDIS_URL = 'redis://localhost:6379';
process.env.JWT_ACCESS_PRIVATE_KEY = 'test-private-key-placeholder';
process.env.JWT_ACCESS_PUBLIC_KEY = 'test-public-key-placeholder';
process.env.JWT_REFRESH_SECRET = 'test-refresh-secret-64-chars-xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx';
process.env.JWT_ACCESS_EXPIRES_IN = '15m';
process.env.JWT_REFRESH_EXPIRES_IN = '30d';
process.env.FIREBASE_PROJECT_ID = 'test-project';
process.env.FIREBASE_CLIENT_EMAIL = 'test@test-project.iam.gserviceaccount.com';
process.env.FIREBASE_PRIVATE_KEY = 'test-firebase-key';
process.env.FIREBASE_DATABASE_URL = 'https://test-project.firebaseio.com';
process.env.AWS_REGION = 'us-east-1';
process.env.AWS_ACCESS_KEY_ID = 'test-key-id';
process.env.AWS_SECRET_ACCESS_KEY = 'test-secret-key';
process.env.AWS_S3_BUCKET = 'test-bucket';
process.env.AWS_CLOUDFRONT_DOMAIN = 'test.cloudfront.net';
process.env.ELASTICSEARCH_URL = 'http://localhost:9200';
process.env.TWILIO_ACCOUNT_SID = 'ACtest';
process.env.TWILIO_AUTH_TOKEN = 'test-token';
process.env.TWILIO_VERIFY_SERVICE_SID = 'VAtest';
process.env.PHONE_HASH_PEPPER = 'test-pepper-32-chars-xxxxxxxxxxxx';
process.env.CORS_ORIGINS = 'http://localhost:3000';
process.env.RATE_LIMIT_MAX = '1000';
process.env.RATE_LIMIT_WINDOW_MS = '60000';
process.env.LOG_LEVEL = 'silent';

// Mock console methods that should not appear in test output
// (services log to pino, not console, so this just cleans up noise)
beforeAll(() => {
  vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
  vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
});

afterAll(() => {
  vi.restoreAllMocks();
});
