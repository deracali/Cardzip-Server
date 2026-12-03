import PushAdCampaign from '../model/pushAdCampaignModel.js';
import { broadcastPushNotification } from '../controller/notificationService.js';

const PROCESS_INTERVAL_MS = 30_000;
const MAX_CAMPAIGNS_PER_TICK = 20;
const SENDING_TIMEOUT_MS = 15 * 60 * 1000;

export const runDuePushAdCampaigns = async () => {
  const staleBefore = new Date(Date.now() - SENDING_TIMEOUT_MS);
  await PushAdCampaign.updateMany(
    { status: 'sending', sendingStartedAt: { $lt: staleBefore } },
    {
      $set: { status: 'failed', reviewNote: 'Delivery was interrupted while the server was processing this notification.' },
    },
  );

  let processed = 0;
  while (processed < MAX_CAMPAIGNS_PER_TICK) {
    const campaign = await PushAdCampaign.findOneAndUpdate(
      { status: 'scheduled', scheduledAt: { $lte: new Date() } },
      { $set: { status: 'sending', sendingStartedAt: new Date() } },
      { new: true, sort: { scheduledAt: 1 } },
    );
    if (!campaign) break;
    processed += 1;

    try {
      const delivery = await broadcastPushNotification({
        title: campaign.title,
        body: campaign.body,
        data: {
          type: 'paid_advertisement',
          campaignId: String(campaign._id),
          ...(campaign.destinationUrl ? { url: campaign.destinationUrl } : {}),
        },
      });
      const status = delivery.accepted > 0 ? 'sent' : 'failed';
      await PushAdCampaign.updateOne(
        { _id: campaign._id, status: 'sending' },
        {
          $set: {
            status,
            sentAt: new Date(),
            users: delivery.users,
            devices: delivery.devices,
            accepted: delivery.accepted,
            failed: delivery.failed,
            deliveryErrors: delivery.errors,
            ...(status === 'failed' && delivery.devices === 0
              ? { reviewNote: 'No users had a valid registered push device at send time.' }
              : {}),
          },
        },
      );
    } catch (error) {
      console.error(`Scheduled push ad delivery failed for ${campaign._id}:`, error);
      await PushAdCampaign.updateOne(
        { _id: campaign._id, status: 'sending' },
        {
          $set: {
            status: 'failed',
            sentAt: new Date(),
            deliveryErrors: [typeof error?.message === 'string' ? error.message : 'Push delivery failed.'],
          },
        },
      );
    }
  }
  return processed;
};

export const startPushAdScheduler = () => {
  let running = false;
  const run = async () => {
    if (running) return;
    running = true;
    try {
      const processed = await runDuePushAdCampaigns();
      if (processed) console.info(`Processed ${processed} scheduled push advertisement(s).`);
    } catch (error) {
      console.error('Scheduled push advertisement processor failed:', error);
    } finally {
      running = false;
    }
  };

  void run();
  const intervalId = setInterval(run, PROCESS_INTERVAL_MS);
  intervalId.unref();
  return () => clearInterval(intervalId);
};
