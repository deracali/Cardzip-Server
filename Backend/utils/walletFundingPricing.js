const RATE = 0.015;
const FIXED_FEE = 100;
const FIXED_FEE_WAIVER_THRESHOLD = 2500;
const FEE_CAP = 2000;

export function calculateWalletFundingProcessingFee(amount) {
  if (!Number.isSafeInteger(amount) || amount < 0) {
    throw new RangeError('Wallet funding amount must be a non-negative whole number of naira.');
  }
  const percentageFee = Math.round(amount * RATE);
  const fixedFee = amount < FIXED_FEE_WAIVER_THRESHOLD ? 0 : FIXED_FEE;
  return Math.min(percentageFee + fixedFee, FEE_CAP);
}
