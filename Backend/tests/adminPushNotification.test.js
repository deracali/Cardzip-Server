import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { Expo } from 'expo-server-sdk';
import User from '../model/userModel.js';
import { broadcastPushNotification } from '../controller/notificationService.js';

const originalUserFind = User.find;
const originalSendPushNotifications = Expo.prototype.sendPushNotificationsAsync;

afterEach(() => {
  User.find = originalUserFind;
  Expo.prototype.sendPushNotificationsAsync = originalSendPushNotifications;
});

test('broadcasts once per valid device token in Expo-sized batches', async () => {
  const users = Array.from({ length: 101 }, (_, index) => ({
    pushTokens: [`ExponentPushToken[device${index}]`],
  }));
  users.push({ pushTokens: [users[0].pushTokens[0]] });
  users.push({ pushTokens: ['invalid-token'] });
  User.find = () => ({
    select() { return this; },
    lean() { return this; },
    cursor() {
      return (async function* streamUsers() {
        yield* users;
      }());
    },
  });

  const batchSizes = [];
  Expo.prototype.sendPushNotificationsAsync = async (messages) => {
    batchSizes.push(messages.length);
    assert.ok(messages.every((message) => message.title === 'Service update' && message.body === 'A new feature is available.'));
    return messages.map(() => ({ status: 'ok' }));
  };

  const result = await broadcastPushNotification({
    title: 'Service update',
    body: 'A new feature is available.',
  });

  assert.deepEqual(batchSizes, [100, 1]);
  assert.deepEqual(result, {
    users: 102,
    devices: 101,
    accepted: 101,
    failed: 0,
    errors: [],
  });
});

test('reports Expo ticket errors without hiding partial broadcast failures', async () => {
  User.find = () => ({
    select() { return this; },
    lean() { return this; },
    cursor() {
      return (async function* streamUsers() {
        yield { pushTokens: ['ExponentPushToken[device123]'] };
      }());
    },
  });
  Expo.prototype.sendPushNotificationsAsync = async () => [{
    status: 'error',
    message: 'Device is unavailable.',
  }];

  const result = await broadcastPushNotification({ title: 'Update', body: 'Message' });

  assert.equal(result.devices, 1);
  assert.equal(result.accepted, 0);
  assert.equal(result.failed, 1);
  assert.deepEqual(result.errors, ['Device is unavailable.']);
});

test('counts missing Expo tickets as failures without inflating accepted totals', async () => {
  User.find = () => ({
    select() { return this; },
    lean() { return this; },
    cursor() {
      return (async function* streamUsers() {
        yield { pushTokens: ['ExponentPushToken[device123]', 'ExponentPushToken[device456]'] };
      }());
    },
  });
  Expo.prototype.sendPushNotificationsAsync = async () => [{ status: 'ok' }];

  const result = await broadcastPushNotification({ title: 'Update', body: 'Message' });

  assert.equal(result.devices, 2);
  assert.equal(result.accepted, 1);
  assert.equal(result.failed, 1);
});
