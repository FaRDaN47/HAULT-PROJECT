const env = require('../config/env');

/**
 * Fare estimate = base fare + distance charge + sum of per-item charges
 * (+ a flat surcharge if any item needs two people to carry).
 *
 * This is a starting model, not a researched pricing strategy — the rates
 * live in .env (PRICING_*) specifically so they can be tuned without a
 * code deploy. Multi-item pricing here is a simple additive default
 * (open product decision #3) — revisit if you want bundling discounts,
 * per-item minimums, or a cap.
 *
 * @param {number} distanceKm
 * @param {Array<{category: string, quantity: number, requiresTwoPerson: boolean}>} items
 */
function estimateFare(distanceKm, items) {
  const { baseFare, perKmRate, twoPersonSurcharge, itemBaseRates } = env.pricing;

  const distanceCharge = distanceKm * perKmRate;

  let itemsCharge = 0;
  let needsTwoPerson = false;

  for (const item of items) {
    const rate = itemBaseRates[item.category];
    if (rate === undefined) {
      throw new Error(`Unknown item category: ${item.category}`);
    }
    itemsCharge += rate * (item.quantity || 1);
    if (item.requiresTwoPerson) needsTwoPerson = true;
  }

  const surcharge = needsTwoPerson ? twoPersonSurcharge : 0;
  const total = baseFare + distanceCharge + itemsCharge + surcharge;

  return {
    baseFare,
    distanceCharge: round2(distanceCharge),
    itemsCharge: round2(itemsCharge),
    twoPersonSurcharge: surcharge,
    total: round2(total),
  };
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

module.exports = { estimateFare };
