// notificationService.mjs
import { Expo } from 'expo-server-sdk';
import User from '../model/userModel.js';

const expo = new Expo();

export const sendUserPushNotification = async (user, { title, body, data = {} }) => {
  const tokens = [...new Set((user?.pushTokens || []).filter((token) => Expo.isExpoPushToken(token)))];
  if (!tokens.length) return;
  const messages = tokens.map((to) => ({
    to,
    sound: 'default',
    title,
    body,
    data,
    priority: 'high',
    channelId: 'default',
  }));
  for (const chunk of expo.chunkPushNotifications(messages)) {
    try {
      await expo.sendPushNotificationsAsync(chunk);
    } catch (error) {
      console.error('User push notification failed:', error);
    }
  }
};

export const broadcastPushNotification = async ({ title, body, data = { type: 'admin_broadcast' } }) => {
  const uniqueTokens = new Set();
  const errors = new Set();
  const batch = [];
  let usersWithDevices = 0;
  let accepted = 0;
  let failed = 0;

  const sendBatch = async () => {
    const messages = batch.splice(0, batch.length);
    let tickets;
    try {
      tickets = await expo.sendPushNotificationsAsync(messages);
    } catch (error) {
      failed += messages.length;
      errors.add(typeof error?.message === 'string' ? error.message : 'Expo could not process a message batch.');
      console.error('Push notification broadcast batch failed:', error);
      return;
    }

    for (let index = 0; index < messages.length; index += 1) {
      const ticket = Array.isArray(tickets) ? tickets[index] : undefined;
      if (ticket?.status === 'ok') {
        accepted += 1;
      } else {
        failed += 1;
        const message = typeof ticket?.message === 'string'
          ? ticket.message
          : typeof ticket?.details?.error === 'string' ? ticket.details.error : null;
        if (message) errors.add(message);
      }
    }
  };

  const cursor = User.find({ pushTokens: { $exists: true, $ne: [] } })
    .select('pushTokens')
    .lean()
    .cursor();

  for await (const user of cursor) {
    const tokens = [...new Set((Array.isArray(user.pushTokens) ? user.pushTokens : [])
      .filter((token) => typeof token === 'string' && Expo.isExpoPushToken(token)))];
    if (!tokens.length) continue;
    usersWithDevices += 1;

    for (const token of tokens) {
      if (uniqueTokens.has(token)) continue;
      uniqueTokens.add(token);
      batch.push({
        to: token,
        sound: 'default',
        title,
        body,
        data,
        priority: 'high',
        channelId: 'default',
      });
      if (batch.length === 100) await sendBatch();
    }
  }

  if (batch.length) await sendBatch();

  return {
    users: usersWithDevices,
    devices: uniqueTokens.size,
    accepted,
    failed,
    errors: [...errors].slice(0, 3),
  };
};

export const sendAdminNotification = async (title, body, data = {}) => {
  try {
    const configuredIds = (process.env.ADMIN_PUSH_USER_IDS || '')
      .split(',')
      .map((id) => id.trim())
      .filter(Boolean);
    const fallbackIds = ['6921cac16812ca69503f8528', '694e7a696d94aa677ce9b7a3'];
    const userIds = [...new Set(configuredIds.length ? configuredIds : fallbackIds)];

    // 🔹 Fetch all configured admin push users
    const users = await User.find({ _id: { $in: userIds } });
    if (!users.length) {
      console.log('No admin users found');
      return;
    }

    // 🔹 Collect all unique valid Expo tokens from all users
    const uniqueTokens = new Set();
    users.forEach(user => {
      if (user.pushTokens?.length) {
        user.pushTokens
          .filter(token => Expo.isExpoPushToken(token))
          .forEach(token => uniqueTokens.add(token));
      }
    });

    if (!uniqueTokens.size) {
      console.log('No valid Expo tokens for admins');
      return;
    }

    const messages = [...uniqueTokens].map(token => ({
      to: token,
      sound: 'default',
      title,
      body,
      data,
      priority: 'high',
      channelId: 'default',
      android: {
        channelId: 'default',
        priority: 'max',
      },
    }));

    const chunks = expo.chunkPushNotifications(messages);
    for (const chunk of chunks) {
      try {
        const ticketChunk = await expo.sendPushNotificationsAsync(chunk);
        console.log('Notification sent:', ticketChunk);
      } catch (err) {
        console.error('Error sending notification chunk:', err);
      }
    }
  } catch (err) {
    console.error('Error sending admin notification:', err);
  }
};
