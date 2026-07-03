// backend/tests/helpers/testApp.ts
// Creates an isolated Fastify test instance.
// Used in integration tests — requires real DB and Redis connections.

import { buildApp } from '../../src/app';
import type { FastifyInstance } from 'fastify';

let _testApp: FastifyInstance | null = null;

export const getTestApp = async (): Promise<FastifyInstance> => {
  if (_testApp) return _testApp;
  _testApp = await buildApp();
  await _testApp.ready();
  return _testApp;
};

export const closeTestApp = async (): Promise<void> => {
  if (_testApp) {
    await _testApp.close();
    _testApp = null;
  }
};
