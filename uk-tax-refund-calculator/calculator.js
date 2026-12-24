/* FreeToolBay — UK PAYE Income Tax + Class 1 National Insurance Refund Estimator (2026/27)
 * Rates: GOV.UK "Rates and thresholds for employers 2026 to 2027" (updated 1 Dec 2026)
 * and "Income Tax rates and Personal Allowances" (current tax year 6 Apr 2026 – 5 Apr 2027).
 * England / Wales / Northern Ireland main rates only. No Scottish rates, Marriage Allowance,
 * student loans, pension relief, Gift Aid or tax-code adjustments.
 */
(function (root) {
  'use strict';

  var V = {
    TAX_YEAR: '2026/27',
    TAX_YEAR_START: '2026-04-06',
    TAX_YEAR_END: '2027-04-05',
    PERSONAL_ALLOWANCE: 12570,
    PA_TAPER_START: 100000,
    PA_TAPER_END: 125140,
    BASIC_BAND: 37700,
    HIGHER_LIMIT: 125140,
    BASIC_RATE: 0.20,
    HIGHER_RATE: 0.40,
    ADDITIONAL_RATE: 0.45,
    NI_PRIMARY_THRESHOLD: 12570,
    NI_UPPER_EARNINGS_LIMIT: 50270,
    NI_MAIN_RATE: 0.08,
    NI_UPPER_RATE: 0.02
  };

  function num(v) {
    if (v === null || v === undefined || v === '') return 0;
    var n = typeof v === 'number' ? v : Number(String(v).replace(/[^0-9.\-]/g, ''));
    return isFinite(n) ? n : 0;
  }
  function money(n) { return Math.round((n + Number.EPSILON) * 100) / 100; }
  function blank(v) { return v === null || v === undefined || String(v).trim() === ''; }

  function calc(input) {
    input = input || {};
    var gross = Math.max(0, num(input.gross));

    // Personal Allowance tapers by £1 for every £2 of income above £100,000.
    var pa = Math.max(0, V.PERSONAL_ALLOWANCE - Math.max(0, (gross - V.PA_TAPER_START) / 2));
    pa = Math.min(pa, V.PERSONAL_ALLOWANCE);
    var taxable = Math.max(0, gross - pa);

    var basic = Math.min(taxable, V.BASIC_BAND) * V.BASIC_RATE;
    var higher = Math.min(Math.max(taxable - V.BASIC_BAND, 0), V.HIGHER_LIMIT - V.BASIC_BAND) * V.HIGHER_RATE;
    var additional = Math.max(0, taxable - V.HIGHER_LIMIT) * V.ADDITIONAL_RATE;
    var incomeTax = basic + higher + additional;

    // Class 1 employee (category A) NI: 8% PT–UEL, 2% above UEL. Annualised.
    var niMain = Math.min(Math.max(gross - V.NI_PRIMARY_THRESHOLD, 0), V.NI_UPPER_EARNINGS_LIMIT - V.NI_PRIMARY_THRESHOLD) * V.NI_MAIN_RATE;
    var niUpper = Math.max(0, gross - V.NI_UPPER_EARNINGS_LIMIT) * V.NI_UPPER_RATE;
    var ni = niMain + niUpper;

    var taxPaidAuto = blank(input.taxPaid);
    var niPaidAuto = blank(input.niPaid);
    var taxPaidUsed = taxPaidAuto ? incomeTax : Math.max(0, num(input.taxPaid));
    var niPaidUsed = niPaidAuto ? ni : Math.max(0, num(input.niPaid));

    var totalDue = incomeTax + ni;
    var totalPaid = taxPaidUsed + niPaidUsed;
    var refund = totalPaid - totalDue;

    return {
      gross: money(gross),
      personalAllowance: money(pa),
      taxableIncome: money(taxable),
      basicTax: money(basic),
      higherTax: money(higher),
      additionalTax: money(additional),
      incomeTax: money(incomeTax),
      niMain: money(niMain),
      niUpper: money(niUpper),
      ni: money(ni),
      totalDue: money(totalDue),
      taxPaidUsed: money(taxPaidUsed),
      niPaidUsed: money(niPaidUsed),
      taxPaidAuto: taxPaidAuto,
      niPaidAuto: niPaidAuto,
      taxRefund: money(taxPaidUsed - incomeTax),
      niRefund: money(niPaidUsed - ni),
      refund: money(refund),
      netPay: money(gross - totalDue),
      effectiveRate: gross > 0 ? (totalDue / gross) : 0,
      isRefund: refund > 0.004,
      isOwed: refund < -0.004
    };
  }

  var api = { V: V, calc: calc };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.TaxCalc = api;
})(typeof window !== 'undefined' ? window : globalThis);
