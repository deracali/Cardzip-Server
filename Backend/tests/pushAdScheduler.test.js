import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { Expo } from 'expo-server-sdk';
import User from '../model/userModel.js';
import PushAdCampaign from '../model/pushAdCampaignModel.js';
import { runDuePushAdCampaigns } from '../utils/pushAdScheduler.js';

const originalUserFind = User.find;
const originalUpdateMany = PushAdCampaign.updateMany;
const originalFindOneAndUpdate = PushAdCampaign.findOneAndUpdate;
const originalUpdateOne = PushAdCampaign.updateOne;
const originalSendPushNotifications = Expo.prototype.sendPushNotificationsAsync;

afterEach(() => {
  User.find = originalUserFind;
  PushAdCampaign.updateMany = originalUpdateMany;
  PushAdCampaign.findOneAndUpdate = originalFindOneAndUpdate;
  PushAdCampaign.updateOne = originalUpdateOne;
  Expo.prototype.sendPushNotificationsAsync = originalSendPushNotifications;
});

test('scheduled push ads send once and persist aggregate delivery results', async () => {
  let claimed = false;
  let savedUpdate;
  let sentMessages;
  User.find = () => ({
    select() { return this; },
    lean() { return this; },
    cursor() {
      return (async function* streamUsers() {
        yield { pushTokens: ['ExponentPushToken[push-ad-device]'] };
      }());
    },
  });
  PushAdCampaign.updateMany = async () => ({ modifiedCount: 0 });
  PushAdCampaign.findOneAndUpdate = async () => {
    if (claimed) return null;
    claimed = true;
    return {
      _id: 'push-ad-123',
      title: 'Special offer',
      body: 'A new offer is available.',
      destinationUrl: 'https://cardzip.example/offer',
    };
  };
  PushAdCampaign.updateOne = async (filter, update) => {
    savedUpdate = update;
    assert.deepEqual(filter, { _id: 'push-ad-123', status: 'sending' });
  };
  Expo.prototype.sendPushNotificationsAsync = async (messages) => {
    sentMessages = messages;
    return messages.map(() => ({ status: 'ok' }));
  };

  assert.equal(await runDuePushAdCampaigns(), 1);
  assert.equal(sentMessages.length, 1);
  assert.equal(sentMessages[0].title, 'Special offer');
  assert.deepEqual(sentMessages[0].data, {
    type: 'paid_advertisement',
    campaignId: 'push-ad-123',
    url: 'https://cardzip.example/offer',
  });
  assert.equal(savedUpdate.$set.status, 'sent');
  assert.equal(savedUpdate.$set.devices, 1);
  assert.equal(savedUpdate.$set.accepted, 1);
  assert.equal(savedUpdate.$set.failed, 0);
});
