/* FreeToolBay — Australia Individual Income Tax Refund Estimator (2025–26 and 2026–27)
 * Rates: ATO "Tax rates – Australian resident" (updated 13 Aug 2026):
 *   2025–26: 16% / 30% / 37% / 45% (Stage 3 thresholds)
 *   2026–27: 15% / 30% / 37% / 45% (lowest rate cut from 1 July 2026)
 * LITO: ATO page updated 1 Dec 2026 ($700 up to $37,500, shaded to $66,667).
 * Medicare levy: 2% with $28,011 / $35,013 single low-income shade-in
 * (Taxation Administration (Withholding Schedules) Instrument 2026 and ATO 2025–26 page).
 * Private health, MLS, HECS/HELP, SAPTO and family thresholds are excluded.
 */
(function (root) {
  'use strict';

  var YEARS = {
    '2026-27': {
      label: '2026–27',
      period: '1 July 2026 – 30 June 2027',
      brackets: [
        { from: 0, to: 18200, rate: 0, base: 0 },
        { from: 18200, to: 45000, rate: 0.15, base: 0 },
        { from: 45000, to: 135000, rate: 0.30, base: 4020 },
        { from: 135000, to: 190000, rate: 0.37, base: 31020 },
        { from: 190000, to: Infinity, rate: 0.45, base: 51370 }
      ]
    },
    '2025-26': {
      label: '2025–26',
      period: '1 July 2025 – 30 June 2026',
      brackets: [
        { from: 0, to: 18200, rate: 0, base: 0 },
        { from: 18200, to: 45000, rate: 0.16, base: 0 },
        { from: 45000, to: 135000, rate: 0.30, base: 4288 },
        { from: 135000, to: 190000, rate: 0.37, base: 31288 },
        { from: 190000, to: Infinity, rate: 0.45, base: 51638 }
      ]
    }
  };

  var V = {
    LITO_MAX: 700,
    LITO_FIRST_CUTOFF: 37500,
    LITO_SECOND_CUTOFF: 45000,
    LITO_END: 66667,
    MEDICARE_RATE: 0.02,
    MEDICARE_LOWER: 28011,
    MEDICARE_UPPER: 35013,
    MEDICARE_SHADE_RATE: 0.10
  };

  function num(v) {
    if (v === null || v === undefined || v === '') return 0;
    var n = typeof v === 'number' ? v : Number(String(v).replace(/[^0-9.\-]/g, ''));
    return isFinite(n) ? n : 0;
  }
  function money(n) { return Math.round((n + Number.EPSILON) * 100) / 100; }
  function blank(v) { return v === null || v === undefined || String(v).trim() === ''; }

  function taxOnTaxable(taxable, year) {
    var cfg = YEARS[year] || YEARS['2026-27'];
    if (taxable <= 0) return 0;
    for (var i = 0; i < cfg.brackets.length; i++) {
      var b = cfg.brackets[i];
      if (taxable <= b.to) return b.base + Math.max(0, taxable - b.from) * b.rate;
    }
    return 0;
  }

  function litoFor(taxable) {
    if (taxable <= V.LITO_FIRST_CUTOFF) return V.LITO_MAX;
    if (taxable <= V.LITO_SECOND_CUTOFF) return Math.max(0, V.LITO_MAX - (taxable - V.LITO_FIRST_CUTOFF) * 0.05);
    if (taxable <= V.LITO_END) return Math.max(0, 325 - (taxable - V.LITO_SECOND_CUTOFF) * 0.015);
    return 0;
  }

  function medicareLevyFor(taxable) {
    if (taxable <= V.MEDICARE_LOWER) return 0;
    if (taxable <= V.MEDICARE_UPPER) {
      return Math.min(taxable * V.MEDICARE_RATE, (taxable - V.MEDICARE_LOWER) * V.MEDICARE_SHADE_RATE);
    }
    return taxable * V.MEDICARE_RATE;
  }

  function calc(input) {
    input = input || {};
    var year = YEARS[input.year] ? input.year : '2026-27';
    var gross = Math.max(0, num(input.gross));
    var deductionsInput = Math.max(0, num(input.deductions));
    var deductionsUsed = Math.min(deductionsInput, gross);
    var taxable = Math.max(0, gross - deductionsUsed);

    var incomeTaxBeforeLito = taxOnTaxable(taxable, year);
    var litoAmount = litoFor(taxable);
    var litoUsed = Math.min(litoAmount, incomeTaxBeforeLito);
    var incomeTaxAfterLito = Math.max(0, incomeTaxBeforeLito - litoUsed);
    var medicareLevy = medicareLevyFor(taxable);
    var totalDue = incomeTaxAfterLito + medicareLevy;

    var paygAuto = blank(input.payg);
    var paygUsed = paygAuto ? totalDue : Math.max(0, num(input.payg));
    var refund = paygUsed - totalDue;

    return {
      year: year,
      yearLabel: YEARS[year].label,
      period: YEARS[year].period,
      gross: money(gross),
      deductionsInput: money(deductionsInput),
      deductionsUsed: money(deductionsUsed),
      taxableIncome: money(taxable),
      incomeTaxBeforeLito: money(incomeTaxBeforeLito),
      litoAmount: money(litoAmount),
      litoUsed: money(litoUsed),
      incomeTaxAfterLito: money(incomeTaxAfterLito),
      medicareLevy: money(medicareLevy),
      totalDue: money(totalDue),
      paygUsed: money(paygUsed),
      paygAuto: paygAuto,
      refund: money(refund),
      afterTax: money(gross - totalDue),
      effectiveRate: gross > 0 ? (totalDue / gross) : 0,
      isRefund: refund > 0.004,
      isOwed: refund < -0.004
    };
  }

  var api = { V: V, YEARS: YEARS, calc: calc, taxOnTaxable: taxOnTaxable, litoFor: litoFor, medicareLevyFor: medicareLevyFor };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.TaxCalc = api;
})(typeof window !== 'undefined' ? window : globalThis);
