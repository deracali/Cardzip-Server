import { broadcastPushNotification } from './notificationService.js';

export const sendPushNotificationBroadcast = async (req, res) => {
  const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
  const body = typeof req.body?.body === 'string' ? req.body.body.trim() : '';

  if (!title || title.length > 80) {
    return res.status(400).json({ success: false, message: 'Enter a notification title of 1–80 characters.' });
  }
  if (!body || body.length > 500) {
    return res.status(400).json({ success: false, message: 'Enter a notification message of 1–500 characters.' });
  }

  try {
    const result = await broadcastPushNotification({ title, body });
    if (result.devices === 0) {
      return res.status(409).json({
        success: false,
        message: 'No users have a valid registered push-notification device.',
        data: result,
      });
    }
    return res.json({ success: true, data: result });
  } catch (error) {
    console.error('Admin push notification broadcast error:', error);
    return res.status(500).json({ success: false, message: 'Could not send the push notification.' });
  }
};
