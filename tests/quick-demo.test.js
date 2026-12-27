import test from 'node:test';
import assert from 'node:assert/strict';
import { quickDemo } from '../scripts/quick-demo.js';

test('one-command walkthrough completes with a temporary database', async () => {
  const output = [];
  await quickDemo(line => output.push(line));
  assert.ok(output.some(line => line.includes('Aiden publishes')));
  assert.ok(output.some(line => line.includes('Harshil (confirmed)')));
  assert.ok(output.some(line => line.includes('temporary database')));
});
