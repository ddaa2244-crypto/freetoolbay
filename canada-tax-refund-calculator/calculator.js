/* FreeToolBay — Canada Federal Income Tax Refund Estimator (2027 and 2026 tax years)
 * 2027: CRA T4127 Payroll Deductions Formulas (124th edition, effective January 1, 2027) —
 *       indexing 2.6%: 14% / 20.5% / 26% / 29% / 33% with thresholds
 *       $60,044 / $120,088 / $186,157 / $265,203; Basic Personal Amount $16,879 (phased down to $15,214).
 * 2026: 14% / 20.5% / 26% / 29% / 33%, thresholds $58,523 / $117,045 / $181,440 / $258,482;
 *       BPA $16,452 down to $14,829.
 * Federal tax only. Provincial/territorial tax, CPP, EI and other credits are excluded.
 */
(function (root) {
  'use strict';

  var YEARS = {
    2026: {
      TAX_YEAR: 2026,
      BRACKETS: [
        { upTo: 58523, rate: 0.14 },
        { upTo: 117045, rate: 0.205 },
        { upTo: 181440, rate: 0.26 },
        { upTo: 258482, rate: 0.29 },
        { upTo: Infinity, rate: 0.33 }
      ],
      BPA_MAX: 16452,
      BPA_MIN: 14829,
      BPA_PHASE_START: 181440,
      BPA_PHASE_END: 258482,
      BPA_SUPPLEMENT: 1623,
      LOWEST_RATE: 0.14
    },
    2027: {
      TAX_YEAR: 2027,
      BRACKETS: [
        { upTo: 60044, rate: 0.14 },
        { upTo: 120088, rate: 0.205 },
        { upTo: 186157, rate: 0.26 },
        { upTo: 265203, rate: 0.29 },
        { upTo: Infinity, rate: 0.33 }
      ],
      BPA_MAX: 16879,
      BPA_MIN: 15214,
      BPA_PHASE_START: 186157,
      BPA_PHASE_END: 265203,
      BPA_SUPPLEMENT: 1665,
      LOWEST_RATE: 0.14
    }
  };
  var V = YEARS[2027];
  function setYear(y) { V = YEARS[y] || YEARS[2027]; return V; }

  function num(v) {
    if (v === null || v === undefined || v === '') return 0;
    var n = typeof v === 'number' ? v : Number(String(v).replace(/[^0-9.\-]/g, ''));
    return isFinite(n) ? n : 0;
  }
  function money(n) { return Math.round((n + Number.EPSILON) * 100) / 100; }
  function blank(v) { return v === null || v === undefined || String(v).trim() === ''; }

  function taxOnTaxable(taxable) {
    var tax = 0;
    var lower = 0;
    for (var i = 0; i < V.BRACKETS.length; i++) {
      var b = V.BRACKETS[i];
      var slice = Math.min(taxable, b.upTo) - lower;
      if (slice > 0) tax += slice * b.rate;
      if (taxable <= b.upTo) break;
      lower = b.upTo;
    }
    return tax;
  }

  function bpaFor(netIncome) {
    if (netIncome <= V.BPA_PHASE_START) return V.BPA_MAX;
    if (netIncome >= V.BPA_PHASE_END) return V.BPA_MIN;
    var raw = V.BPA_MAX - (netIncome - V.BPA_PHASE_START) * (V.BPA_SUPPLEMENT / (V.BPA_PHASE_END - V.BPA_PHASE_START));
    return Math.max(V.BPA_MIN, Math.round(raw * 100) / 100);
  }

  function federalTaxFor(netIncome) {
    var grossTax = taxOnTaxable(netIncome);
    var bpa = bpaFor(netIncome);
    var bpaCredit = bpa * V.LOWEST_RATE;
    return {
      grossTax: grossTax,
      bpa: bpa,
      bpaCredit: bpaCredit,
      federalTax: Math.max(0, grossTax - bpaCredit)
    };
  }

  function calc(input) {
    input = input || {};
    var gross = Math.max(0, num(input.gross));
    var rrspInput = Math.max(0, num(input.rrsp));
    var rrspUsed = Math.min(rrspInput, gross);
    var netIncome = Math.max(0, gross - rrspUsed);

    var r = federalTaxFor(netIncome);
    var withoutRrsp = federalTaxFor(gross);

    var taxPaidAuto = blank(input.taxPaid);
    var taxPaidUsed = taxPaidAuto ? r.federalTax : Math.max(0, num(input.taxPaid));
    var refund = taxPaidUsed - r.federalTax;

    return {
      gross: money(gross),
      rrspInput: money(rrspInput),
      rrspUsed: money(rrspUsed),
      netIncome: money(netIncome),
      taxableIncome: money(netIncome),
      grossFederalTax: money(r.grossTax),
      bpa: money(r.bpa),
      bpaCredit: money(r.bpaCredit),
      federalTax: money(r.federalTax),
      taxPaidUsed: money(taxPaidUsed),
      taxPaidAuto: taxPaidAuto,
      rrspSaving: money(withoutRrsp.federalTax - r.federalTax),
      refund: money(refund),
      afterTax: money(gross - r.federalTax),
      effectiveRate: gross > 0 ? (r.federalTax / gross) : 0,
      isRefund: refund > 0.004,
      isOwed: refund < -0.004,
      year: V.TAX_YEAR
    };
  }

  var api = { YEARS: YEARS, V: V, setYear: setYear, calc: calc, taxOnTaxable: taxOnTaxable, bpaFor: bpaFor };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.TaxCalc = api;
})(typeof window !== 'undefined' ? window : globalThis);
