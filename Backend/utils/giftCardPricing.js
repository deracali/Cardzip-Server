export const calculateGiftCardPayoutRate = (sourceRate) => {
  const rate = Number(sourceRate);
  if (!Number.isFinite(rate) || rate < 0) {
    throw new RangeError('Gift card rate must be a non-negative number.');
  }

  return rate;
};

export const getGiftCardCountryName = (country) =>
  String(country || '').split('/')[0].trim();

const getAmountRules = (country) => {
  const category = String(country || '').split('/').slice(1).join('/').trim();
  if (!category) return [];

  const rules = [];
  const boundedMultiples = /(\d+(?:\.\d+)?)\s*\(\s*(\d+(?:\.\d+)?)\s*~\s*(\d+(?:\.\d+)?)\s*\)/g;
  for (const match of category.matchAll(boundedMultiples)) {
    rules.push({ multiple: Number(match[1]), min: Number(match[2]), max: Number(match[3]) });
  }

  const openMultiples = /(\d+(?:\.\d+)?)\s*\(\s*(\d+(?:\.\d+)?)\s*\+\s*\)/g;
  for (const match of category.matchAll(openMultiples)) {
    rules.push({ multiple: Number(match[1]), min: Number(match[2]), max: Number.POSITIVE_INFINITY });
  }

  const ranges = /(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)/g;
  for (const match of category.matchAll(ranges)) {
    rules.push({ multiple: 1, min: Number(match[1]), max: Number(match[2]) });
  }

  const fixedValues = /fixed\s*\(([^)]*)\)/gi;
  for (const match of category.matchAll(fixedValues)) {
    for (const value of match[1].matchAll(/\d+(?:\.\d+)?/g)) {
      const amount = Number(value[0]);
      rules.push({ multiple: 1, min: amount, max: amount });
    }
  }

  const exactValues = /(?:^|[,;])\s*(\d+(?:\.\d+)?)\s*(?=[,;)]|$)/g;
  for (const match of category.matchAll(exactValues)) {
    const value = Number(match[1]);
    rules.push({ multiple: 1, min: value, max: value });
  }

  if (rules.length) return rules;

  const directMultiple = category.match(/multiple\s+(\d+(?:\.\d+)?)/i);
  if (!directMultiple) return [];
  const multiple = Number(directMultiple[1]);
  return [{ multiple, min: multiple, max: Number.POSITIVE_INFINITY }];
};

const getMatchingRules = (rules, amount) => {
  return rules.filter((rule) => {
    if (amount < rule.min || amount > rule.max || rule.multiple <= 0) return false;
    const steps = (amount - rule.min) / rule.multiple;
    return Math.abs(steps - Math.round(steps)) < 1e-8;
  });
};

const getRateCardType = (rate) => {
  const category = String(rate?.country || '').split('/').slice(1).join('/').toLowerCase();
  if (/\bphysical\b/.test(category)) return 'physical';
  if (/\bcode\b|\bdigital\b/.test(category)) return 'digital';
  if (/\ball\b/.test(category)) return 'all';
  return 'general';
};

export const getGiftCardRateForAmount = (rates, requestedAmount, requestedCardType) => {
  if (!Array.isArray(rates) || rates.length === 0) return null;
  const selectedType = String(requestedCardType || '').toLowerCase();
  const preferredType = /physical/.test(selectedType)
    ? 'physical'
    : /code|digital/.test(selectedType) ? 'digital' : null;
  const matchingRates = preferredType
    ? rates.filter((rate) => getRateCardType(rate) === preferredType)
    : rates;
  if (matchingRates.length === 0) return null;
  const amount = Number(requestedAmount);
  if (!Number.isFinite(amount) || amount <= 0) return matchingRates[0];

  const matches = matchingRates.map((rate, index) => {
    const rules = getAmountRules(rate.country);
    if (rules.length && getMatchingRules(rules, amount).length === 0) return null;
    const category = String(rate.country || '').split('/').slice(1).join('/');
    return { rate, index, hasAmountTier: /\bmultiple\b|\brange\b/i.test(category) };
  }).filter(Boolean);

  const tierMatches = matches.filter((match) => match.hasAmountTier);
  const candidates = tierMatches.length ? tierMatches : matches;
  candidates.sort((left, right) => left.index - right.index);
  return candidates[0]?.rate || null;
};
