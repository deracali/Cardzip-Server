import test from 'node:test';
import assert from 'node:assert/strict';
import { createVtpassRequestId } from '../utils/vtpassRequestId.js';

test('uses Africa/Lagos date and time in the first 12 request ID digits', () => {
  const requestId = createVtpassRequestId(new Date('2026-11-30T23:30:00.000Z'));

  assert.match(requestId, /^202612010030[A-F0-9]{8}$/);
});
