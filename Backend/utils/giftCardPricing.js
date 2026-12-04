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
    const matchingRules = rules.length ? getMatchingRules(rules, amount) : [];
    if (rules.length && matchingRules.length === 0) return null;
    const category = String(rate.country || '').split('/').slice(1).join('/');
    matchingRules.sort((left, right) => (
      right.multiple - left.multiple
      || left.min - right.min
      || (left.max - left.min) - (right.max - right.min)
    ));
    return {
      rate,
      index,
      rule: matchingRules[0],
      hasAmountTier: /\bmultiple\b|\brange\b/i.test(category),
    };
  }).filter(Boolean);

  const tierMatches = matches.filter((match) => match.hasAmountTier);
  const candidates = tierMatches.length ? tierMatches : matches;
  const comparePhysicalRules = (left, right) => {
    const leftRule = left.rule;
    const rightRule = right.rule;
    const leftWidth = leftRule ? leftRule.max - leftRule.min : Number.POSITIVE_INFINITY;
    const rightWidth = rightRule ? rightRule.max - rightRule.min : Number.POSITIVE_INFINITY;
    const leftBoundary = requestedAmount === leftRule?.max ? 2 : requestedAmount === leftRule?.min ? 0 : 1;
    const rightBoundary = requestedAmount === rightRule?.max ? 2 : requestedAmount === rightRule?.min ? 0 : 1;

    return (rightRule?.multiple || 0) - (leftRule?.multiple || 0)
      || (leftRule?.min || 0) - (rightRule?.min || 0)
      || rightBoundary - leftBoundary
      || (leftBoundary === 0 ? rightWidth - leftWidth : leftWidth - rightWidth)
      || left.index - right.index;
  };
  const compareDigitalRules = (left, right) => (
    (right.rule?.multiple || 0) - (left.rule?.multiple || 0)
    || left.index - right.index
  );
  candidates.sort((left, right) => (
    preferredType === 'physical'
      ? comparePhysicalRules(left, right)
      : preferredType === 'digital' ? compareDigitalRules(left, right) : left.index - right.index
  ));
  return candidates[0]?.rate || null;
};
