import mongoose from 'mongoose';
import PushAdCampaign from '../model/pushAdCampaignModel.js';
import PushAdSettings from '../model/pushAdSettingsModel.js';
import { createPaginationMetadata, parsePagination } from '../utils/pagination.js';
import { requestPushAdRefund } from '../utils/pushAdRefund.js';

const getSettings = async () => PushAdSettings.findOneAndUpdate(
  { key: 'default' },
  { $setOnInsert: { key: 'default', fee: 0 } },
  { upsert: true, new: true, setDefaultsOnInsert: true },
).lean();

const normalizeUrl = (value) => {
  if (!value) return '';
  try {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol)) return null;
    return url.toString();
  } catch {
    return null;
  }
};

export const getPushAdPricing = async (req, res) => {
  try {
    const settings = await getSettings();
    return res.json({ success: true, data: { fee: settings.fee } });
  } catch (error) {
    console.error('Get push ad pricing error:', error);
    return res.status(500).json({ success: false, message: 'Could not load one-time push notification pricing.' });
  }
};

export const updatePushAdPricing = async (req, res) => {
  const fee = Number(req.body?.fee);
  if (!Number.isSafeInteger(fee) || fee < 0 || fee > 5000000) {
    return res.status(400).json({ success: false, message: 'Set a whole-naira fee between ₦0 and ₦5,000,000.' });
  }
  try {
    const settings = await PushAdSettings.findOneAndUpdate(
      { key: 'default' },
      { $set: { fee }, $setOnInsert: { key: 'default' } },
      { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true },
    ).lean();
    return res.json({ success: true, data: { fee: settings.fee } });
  } catch (error) {
    console.error('Update push ad pricing error:', error);
    return res.status(500).json({ success: false, message: 'Could not save the one-time push notification fee.' });
  }
};

export const createPushAdCheckout = async (req, res) => {
  const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
  const body = typeof req.body?.body === 'string' ? req.body.body.trim() : '';
  const destinationUrl = normalizeUrl(typeof req.body?.destinationUrl === 'string' ? req.body.destinationUrl.trim() : '');
  const requestedSendAt = new Date(req.body?.requestedSendAt);
  if (title.length < 3 || title.length > 80 || body.length < 8 || body.length > 500
    || !Number.isFinite(requestedSendAt.getTime()) || requestedSendAt <= new Date()
    || destinationUrl === null) {
    return res.status(400).json({ success: false, message: 'Enter a valid title, message, future requested send time, and optional web link.' });
  }
  try {
    const settings = await getSettings();
    if (!Number.isSafeInteger(settings.fee) || settings.fee < 1) {
      return res.status(409).json({ success: false, message: 'One-time push advertising is not available until Cardzip sets a fee.' });
    }
    const campaign = await PushAdCampaign.create({
      advertiser: req.authUserId,
      title,
      body,
      destinationUrl,
      requestedSendAt,
      amount: settings.fee,
      status: 'pending_payment',
    });
    return res.status(201).json({
      success: true,
      data: { campaignId: String(campaign._id), amount: campaign.amount, requestedSendAt: campaign.requestedSendAt },
    });
  } catch (error) {
    console.error('Create push ad request error:', error);
    return res.status(500).json({ success: false, message: 'Could not create this push advertising request.' });
  }
};

export const listMyPushAds = async (req, res) => {
  try {
    const { page, limit, skip } = parsePagination(req.query, 20, 50);
    const [campaigns, totalItems] = await Promise.all([
      PushAdCampaign.find({ advertiser: req.authUserId })
        .select('-deliveryErrors')
        .sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      PushAdCampaign.countDocuments({ advertiser: req.authUserId }),
    ]);
    return res.json({
      success: true,
      data: campaigns,
      pagination: createPaginationMetadata(totalItems, page, limit),
    });
  } catch (error) {
    console.error('List advertiser push ads error:', error);
    return res.status(500).json({ success: false, message: 'Could not load your one-time push advertisements.' });
  }
};

export const listAdminPushAds = async (req, res) => {
  const allowedStatuses = ['pending_review', 'scheduled', 'sent', 'rejected', 'failed'];
  const status = allowedStatuses.includes(req.query.status) ? req.query.status : 'pending_review';
  try {
    const { page, limit, skip } = parsePagination(req.query, 20, 100);
    const [campaigns, totalItems] = await Promise.all([
      PushAdCampaign.find({ status }).populate('advertiser', 'name email')
        .sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      PushAdCampaign.countDocuments({ status }),
    ]);
    return res.json({
      success: true,
      data: campaigns,
      pagination: createPaginationMetadata(totalItems, page, limit),
    });
  } catch (error) {
    console.error('List admin push ads error:', error);
    return res.status(500).json({ success: false, message: 'Could not load one-time push advertising requests.' });
  }
};

export const reviewPushAd = async (req, res) => {
  const status = req.body?.status;
  const reviewNote = typeof req.body?.reviewNote === 'string' ? req.body.reviewNote.trim().slice(0, 500) : '';
  const scheduledAt = new Date(req.body?.scheduledAt);
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ success: false, message: 'Push advertisement request is invalid.' });
  }
  if (!['scheduled', 'rejected'].includes(status)) {
    return res.status(400).json({ success: false, message: 'Choose scheduled or rejected as the review result.' });
  }
  if (status === 'scheduled' && !Number.isFinite(scheduledAt.getTime())) {
    return res.status(400).json({ success: false, message: 'Choose a valid final send time.' });
  }
  if (status === 'rejected' && reviewNote.length < 5) {
    return res.status(400).json({ success: false, message: 'Add a short reason when rejecting a push advertisement.' });
  }
  if (status === 'scheduled' && scheduledAt <= new Date()) {
    return res.status(400).json({ success: false, message: 'The final send time must be in the future.' });
  }
  try {
    let campaign = await PushAdCampaign.findOneAndUpdate(
      { _id: req.params.id, status: 'pending_review' },
      {
        $set: {
          status,
          scheduledAt: status === 'scheduled' ? scheduledAt : null,
          reviewNote,
          reviewedAt: new Date(),
          ...(status === 'rejected' ? { refundStatus: 'pending', refundRequestedAt: new Date() } : {}),
        },
      },
      { new: true, runValidators: true },
    ).populate('advertiser', 'name email');
    if (!campaign) return res.status(404).json({ success: false, message: 'Pending push advertisement request not found.' });
    if (status === 'rejected') {
      try {
        await requestPushAdRefund(campaign);
      } catch (refundError) {
        console.error(`Push ad refund requires attention for ${campaign._id}:`, refundError);
        const updatedCampaign = await PushAdCampaign.findById(campaign._id)
          .populate('advertiser', 'name email')
          .select('-deliveryErrors')
          .lean();
        return res.status(502).json({
          success: false,
          message: refundError.message,
          data: updatedCampaign,
        });
      }
      campaign = await PushAdCampaign.findById(campaign._id)
        .populate('advertiser', 'name email')
        .lean();
    }
    return res.json({ success: true, data: campaign });
  } catch (error) {
    console.error('Review push ad error:', error);
    return res.status(500).json({ success: false, message: 'Could not review this push advertisement.' });
  }
};
