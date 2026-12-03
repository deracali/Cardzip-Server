export const GIFT_CARD_RATE_DEDUCTION_NGN = 60;

export const calculateGiftCardPayoutRate = (sourceRate) => {
  const rate = Number(sourceRate);
  if (!Number.isFinite(rate) || rate < 0) {
    throw new RangeError('Gift card rate must be a non-negative number.');
  }

  return Math.max(0, rate - GIFT_CARD_RATE_DEDUCTION_NGN);
};
