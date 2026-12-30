/* ============================================================================
 * FreeToolBay — shared calculation engine (B2B leak calculators)
 *   - SaaS Renewal Waste Calculator
 *   - Failed-Payment Recovery Calculator
 *
 * Pure functions only: no DOM, no storage, no network, no globals other than
 * the single exported namespace FTBLEAK. Runs identically in a browser, in a
 * test harness (window.FTBLEAK) or in any JS runtime that provides `this`.
 *
 * All figures are estimates for general information — not legal, tax or
 * financial advice. See the disclaimers on each page.
 * ========================================================================== */
(function (root) {
  'use strict';

  var CURRENCIES = {
    USD: { code: 'USD', symbol: '$', label: 'US dollar ($)' },
    EUR: { code: 'EUR', symbol: '\u20AC', label: 'Euro (\u20AC)' },
    GBP: { code: 'GBP', symbol: '\u00A3', label: 'British pound (\u00A3)' }
  };

  var DAYS_PER_MONTH = 365.25 / 12; // 30.4375
  var DAYS_PER_YEAR = 365.25;
  var DEFAULT_TODAY = '2026-12-30';
  var MONTH_ABBR = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  // ---------------------------------------------------------------- numbers
  function parseNumber(value) {
    if (value === null || value === undefined || typeof value === 'boolean') { return 0; }
    if (typeof value === 'number') { return isFinite(value) ? value : 0; }
    var s = String(value).trim().replace(/\u2212/g, '-').replace(/[^0-9.\-]/g, '');
    if (s === '' || s === '-' || s === '.' || s === '-.') { return 0; }
    var neg = s.charAt(0) === '-';
    s = s.replace(/-/g, '');
    var parts = s.split('.');
    if (parts.length > 2) { s = parts[0] + '.' + parts.slice(1).join(''); }
    var n = parseFloat(s);
    if (!isFinite(n)) { return 0; }
    return neg ? -n : n;
  }

  function parseNonNegative(value) {
    var n = parseNumber(value);
    return n > 0 ? n : 0;
  }

  function clampRange(value, min, max, fallback) {
    var n = parseNumber(value);
    if (!isFinite(n)) { return fallback; }
    if (n < min) { return min; }
    if (n > max) { return max; }
    return n;
  }

  /* Half-up rounding to cents, tolerant of binary floating point noise. */
  function round2(n) {
    if (!isFinite(n)) { return 0; }
    var sign = n < 0 ? -1 : 1;
    return sign * Math.floor(Math.abs(n) * 100 + 0.5 + 1e-9) / 100;
  }

  /* Half-up rounding to an integer, for positive quantities (matches Python
     floor(x + 0.5) used in the mirror). */
  function roundIntHalfUp(n) {
    if (!isFinite(n)) { return 0; }
    return Math.floor(n + 0.5);
  }

  // ---------------------------------------------------------------- formatting
  function groupThousands(str) {
    var parts = str.split('.');
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return parts.join('.');
  }

  function formatMoney(amount, currency) {
    var cur = CURRENCIES[currency] || CURRENCIES.USD;
    var v = round2(parseNumber(amount));
    var neg = v < 0;
    var abs = Math.abs(v);
    var hasCents = Math.abs(abs - Math.round(abs)) > 0.004;
    var s = hasCents ? groupThousands(abs.toFixed(2)) : groupThousands(String(Math.round(abs)));
    return (neg ? '\u2212' : '') + cur.symbol + s;
  }

  function formatSignedMoney(amount, currency) {
    var v = round2(parseNumber(amount));
    if (v > 0) { return '+' + formatMoney(v, currency); }
    if (v < 0) { return '\u2212' + formatMoney(Math.abs(v), currency); }
    return formatMoney(0, currency);
  }

  function formatNumber(amount, digits) {
    var d = digits === undefined ? 2 : digits;
    var v = parseNumber(amount);
    return groupThousands(v.toFixed(d));
  }

  // ---------------------------------------------------------------- dates (UTC, pure)
  function pad2(n) { return n < 10 ? '0' + n : String(n); }

  function dateStrToDays(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s));
    if (!m) { return null; }
    var y = parseInt(m[1], 10), mo = parseInt(m[2], 10), d = parseInt(m[3], 10);
    if (mo < 1 || mo > 12 || d < 1 || d > 31) { return null; }
    var ms = Date.UTC(y, mo - 1, d);
    var dt = new Date(ms);
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) { return null; }
    return Math.round(ms / 86400000);
  }

  function daysToDateStr(days) {
    var dt = new Date(days * 86400000);
    return dt.getUTCFullYear() + '-' + pad2(dt.getUTCMonth() + 1) + '-' + pad2(dt.getUTCDate());
  }

  function addDays(dateStr, n) {
    var base = dateStrToDays(dateStr);
    if (base === null) { return ''; }
    return daysToDateStr(base + Math.round(n));
  }

  function normalizeToday(v) {
    return dateStrToDays(v) === null ? DEFAULT_TODAY : String(v);
  }

  /* '2027-01-14' -> 'Jan 14, 2027' */
  function formatDate(dateStr) {
    var days = dateStrToDays(dateStr);
    if (days === null) { return ''; }
    var dt = new Date(days * 86400000);
    return MONTH_ABBR[dt.getUTCMonth()] + ' ' + dt.getUTCDate() + ', ' + dt.getUTCFullYear();
  }

  // ============================================================ TOOL 1
  // SaaS Renewal Waste Calculator
  // ============================================================
  var SAAS_CATEGORIES = {
    crm:           { key: 'crm',           label: 'CRM / sales' },
    collaboration: { key: 'collaboration', label: 'Team chat / collaboration' },
    design:        { key: 'design',        label: 'Design' },
    project:       { key: 'project',       label: 'Project management' },
    analytics:     { key: 'analytics',     label: 'Analytics / BI' },
    ai:            { key: 'ai',            label: 'AI coding / docs' },
    storage:       { key: 'storage',       label: 'Cloud storage' },
    other:         { key: 'other',         label: 'Other / custom' }
  };

  var SAAS_LIMITS = {
    seatPrice: [0, 100000],
    purchasedSeats: [1, 100000],
    activeSeats: [0, 100000],
    upliftPct: [0, 20],
    daysToRenewal: [0, 365],
    noticeDays: [0, 180],
    feePct: [0, 10],
    maxTools: 24
  };

  var SAAS_STATUS_LABELS = {
    closed: 'Notice window closed',
    urgent: 'Urgent — due in 7 days',
    soon: 'Soon — due within 30 days',
    later: 'Later'
  };

  var SAAS_DRIVER_LABELS = {
    duplicate: 'Duplicate — consolidate',
    unused: 'Unused seats — reclaim',
    uplift: 'Uplift — renegotiate',
    none: 'No leak found — review at renewal'
  };

  function normalizeTool(t) {
    t = t || {};
    var rawLabel = (t.label === undefined || t.label === null) ? '' : String(t.label).trim();
    var category = SAAS_CATEGORIES[t.category] ? t.category : 'other';
    var billingPeriod = t.billingPeriod === 'annual' ? 'annual' : 'monthly';
    var seatPrice = parseNonNegative(t.seatPrice);
    var purchasedSeats = Math.min(SAAS_LIMITS.purchasedSeats[1],
      Math.max(SAAS_LIMITS.purchasedSeats[0], roundIntHalfUp(clampRange(t.purchasedSeats, 0, SAAS_LIMITS.purchasedSeats[1] + 5000, 1))));
    var activeRaw = roundIntHalfUp(clampRange(t.activeSeats, 0, SAAS_LIMITS.activeSeats[1] + 5000, 0));
    var activeSeats = Math.min(purchasedSeats, Math.max(0, activeRaw));
    var upliftPct = clampRange(t.upliftPct, SAAS_LIMITS.upliftPct[0], SAAS_LIMITS.upliftPct[1], 0);
    var daysToRenewal = roundIntHalfUp(clampRange(t.daysToRenewal, SAAS_LIMITS.daysToRenewal[0], SAAS_LIMITS.daysToRenewal[1], 0));
    var noticeDays = roundIntHalfUp(clampRange(t.noticeDays, SAAS_LIMITS.noticeDays[0], SAAS_LIMITS.noticeDays[1], 30));
    return {
      label: rawLabel === '' ? 'Untitled tool' : rawLabel,
      category: category,
      billingPeriod: billingPeriod,
      seatPrice: seatPrice,
      purchasedSeats: purchasedSeats,
      activeSeats: activeSeats,
      upliftPct: upliftPct,
      daysToRenewal: daysToRenewal,
      noticeDays: noticeDays,
      duplicate: !!t.duplicate
    };
  }

  /* SaaS renewal waste model (all published on the page):
       perSeatAnnual    = seatPrice x 12 (monthly) or seatPrice (annual)
       annualCost       = perSeatAnnual x purchasedSeats        (current bill, before fee)
       activeCost       = perSeatAnnual x activeSeats
       unusedSeats      = purchasedSeats - activeSeats
       unusedWaste      = perSeatAnnual x unusedSeats
       feeFactor        = feeOn ? 1 + feePct/100 : 1
       loadedAnnualCost = annualCost x feeFactor
       loadedUnusedWaste= unusedWaste x feeFactor
       upliftRisk       = annualCost x upliftPct/100   (extra annual cost at next renewal)
       loadedUpliftRisk = upliftRisk x feeFactor
       duplicateSaving  = duplicate ? activeCost x feeFactor : 0
                          (tick the tool you would DROP; its active seats move to the kept tool)
       exposureAnnual   = loadedUnusedWaste + loadedUpliftRisk + duplicateSaving
       deadlineDays     = daysToRenewal - noticeDays   (negative = notice window closed)
       status           = closed (<0) · urgent (0-7) · soon (8-30) · later (>30)
       nextTermCost     = one more billing term at the uplifted price, incl. fee
                          (annual: annualCost x (1+u) x feeFactor; monthly: seatPrice x seats x (1+u) x feeFactor)
       onePlus          = 1 + upliftPct/100
       threeYearWaste   = exposureAnnual x (1 + onePlus + onePlus^2)
  */
  function computeSaasRenewalWaste(input) {
    input = input || {};
    var currency = CURRENCIES[input.currency] ? input.currency : 'USD';
    var today = normalizeToday(input.today);
    var feeOn = !!input.feeOn;
    var feePct = feeOn ? clampRange(input.feePct, SAAS_LIMITS.feePct[0], SAAS_LIMITS.feePct[1], 0) : 0;
    var feeFactor = 1 + feePct / 100;
    var toolsIn = Array.isArray(input.tools) ? input.tools : [];
    var tools = [];
    var sumAnnualCost = 0, sumLoaded = 0, sumUnused = 0, sumUplift = 0, sumDup = 0;
    var sumW1 = 0, sumW2 = 0, sumW3 = 0, sumPurchased = 0, sumActive = 0, sumUnusedSeats = 0;
    var sumMissedExposure = 0;
    var closedCount = 0, urgentCount = 0, soonCount = 0;

    for (var i = 0; i < toolsIn.length && i < SAAS_LIMITS.maxTools; i++) {
      var n = normalizeTool(toolsIn[i]);
      var perSeatAnnual = n.billingPeriod === 'annual' ? n.seatPrice : n.seatPrice * 12;
      var annualCost = round2(perSeatAnnual * n.purchasedSeats);
      var activeCost = round2(perSeatAnnual * n.activeSeats);
      var unusedSeats = n.purchasedSeats - n.activeSeats;
      var unusedWaste = round2(perSeatAnnual * unusedSeats);
      var feeCost = round2(annualCost * feePct / 100);
      var loadedAnnualCost = round2(annualCost * feeFactor);
      var loadedUnusedWaste = round2(unusedWaste * feeFactor);
      var activeCostLoaded = round2(loadedAnnualCost - loadedUnusedWaste);
      var upliftRisk = round2(annualCost * n.upliftPct / 100);
      var loadedUpliftRisk = round2(upliftRisk * feeFactor);
      var duplicateSaving = n.duplicate ? round2(activeCost * feeFactor) : 0;
      var exposureAnnual = round2(loadedUnusedWaste + loadedUpliftRisk + duplicateSaving);
      var utilizationPct = annualCost > 0 ? round2(activeCost / annualCost * 100) : 0;

      var deadlineDays = n.daysToRenewal - n.noticeDays;
      var noticeDeadlineDate = addDays(today, deadlineDays);
      var renewalDate = addDays(today, n.daysToRenewal);
      var status = 'later';
      if (deadlineDays < 0) { status = 'closed'; }
      else if (deadlineDays <= 7) { status = 'urgent'; }
      else if (deadlineDays <= 30) { status = 'soon'; }
      if (status === 'closed') { closedCount++; }
      else if (status === 'urgent') { urgentCount++; }
      else if (status === 'soon') { soonCount++; }

      var onePlus = 1 + n.upliftPct / 100;
      var termCost = n.billingPeriod === 'annual' ? annualCost : round2(n.seatPrice * n.purchasedSeats);
      var nextTermCost = round2(termCost * onePlus * feeFactor);
      var atRiskNextTerm = status === 'closed' ? nextTermCost : 0;

      var w1 = exposureAnnual;
      var w2 = round2(w1 * onePlus);
      var w3 = round2(w1 * onePlus * onePlus);
      var threeYearWaste = round2(w1 + w2 + w3);

      var driver = 'none';
      var driverAmt = 0;
      if (duplicateSaving > driverAmt) { driver = 'duplicate'; driverAmt = duplicateSaving; }
      if (loadedUnusedWaste > driverAmt + 1e-9) { driver = 'unused'; driverAmt = loadedUnusedWaste; }
      if (loadedUpliftRisk > driverAmt + 1e-9) { driver = 'uplift'; driverAmt = loadedUpliftRisk; }

      var chartTotal = round2(loadedAnnualCost + loadedUpliftRisk);
      var segments = [];
      if (activeCostLoaded > 0) {
        segments.push({ key: 'active', label: 'Active seats', amount: activeCostLoaded, sharePct: chartTotal > 0 ? round2(activeCostLoaded / chartTotal * 100) : 0 });
      }
      if (loadedUnusedWaste > 0) {
        segments.push({ key: 'unused', label: 'Unused seats', amount: loadedUnusedWaste, sharePct: chartTotal > 0 ? round2(loadedUnusedWaste / chartTotal * 100) : 0 });
      }
      if (loadedUpliftRisk > 0) {
        segments.push({ key: 'uplift', label: 'Uplift risk at renewal', amount: loadedUpliftRisk, sharePct: chartTotal > 0 ? round2(loadedUpliftRisk / chartTotal * 100) : 0 });
      }

      var item = {
        idx: i,
        label: n.label,
        category: n.category,
        categoryLabel: SAAS_CATEGORIES[n.category].label,
        billingPeriod: n.billingPeriod,
        seatPrice: round2(n.seatPrice),
        purchasedSeats: n.purchasedSeats,
        activeSeats: n.activeSeats,
        unusedSeats: unusedSeats,
        upliftPct: n.upliftPct,
        daysToRenewal: n.daysToRenewal,
        noticeDays: n.noticeDays,
        duplicate: n.duplicate,
        perSeatAnnual: round2(perSeatAnnual),
        annualCost: annualCost,
        activeCost: activeCost,
        activeCostLoaded: activeCostLoaded,
        unusedWaste: unusedWaste,
        feeCost: feeCost,
        loadedAnnualCost: loadedAnnualCost,
        loadedUnusedWaste: loadedUnusedWaste,
        upliftRisk: upliftRisk,
        loadedUpliftRisk: loadedUpliftRisk,
        duplicateSaving: duplicateSaving,
        exposureAnnual: exposureAnnual,
        utilizationPct: utilizationPct,
        deadlineDays: deadlineDays,
        noticeDeadlineDate: noticeDeadlineDate,
        renewalDate: renewalDate,
        status: status,
        statusLabel: SAAS_STATUS_LABELS[status],
        nextTermCost: nextTermCost,
        atRiskNextTerm: atRiskNextTerm,
        threeYearWaste: threeYearWaste,
        driver: driver,
        driverLabel: SAAS_DRIVER_LABELS[driver],
        chartTotal: chartTotal,
        segments: segments,
        deadlineKey: 'dl|' + n.label + '|' + noticeDeadlineDate + '|' + renewalDate
      };
      tools.push(item);

      sumAnnualCost += annualCost;
      sumLoaded += loadedAnnualCost;
      sumUnused += loadedUnusedWaste;
      sumUplift += loadedUpliftRisk;
      sumDup += duplicateSaving;
      sumW1 += w1;
      sumW2 += w2;
      sumW3 += w3;
      sumPurchased += n.purchasedSeats;
      sumActive += n.activeSeats;
      sumUnusedSeats += unusedSeats;
      sumMissedExposure += atRiskNextTerm;
    }

    var totalAnnualCost = round2(sumAnnualCost);
    var totalAnnualSpend = round2(sumLoaded);
    var totalFeeCost = round2(totalAnnualSpend - totalAnnualCost);
    var totalUnusedWaste = round2(sumUnused);
    var totalUpliftRisk = round2(sumUplift);
    var totalDuplicateSaving = round2(sumDup);
    var totalExposure = round2(totalUnusedWaste + totalUpliftRisk + totalDuplicateSaving);
    var totalRecoverable = round2(totalUnusedWaste + totalDuplicateSaving);
    var totalActiveCostLoaded = round2(totalAnnualSpend - totalUnusedWaste);
    var year1Waste = round2(sumW1);
    var year2Waste = round2(sumW2);
    var year3Waste = round2(sumW3);
    var threeYearWaste = round2(year1Waste + year2Waste + year3Waste);
    var missedNoticeExposure = round2(sumMissedExposure);

    var overallUtilizationPct = sumPurchased > 0 ? round2(sumActive / sumPurchased * 100) : 0;
    var unusedWastePct = totalAnnualSpend > 0 ? round2(totalUnusedWaste / totalAnnualSpend * 100) : 0;
    var upliftRiskPct = totalAnnualSpend > 0 ? round2(totalUpliftRisk / totalAnnualSpend * 100) : 0;
    var duplicateSavingPct = totalAnnualSpend > 0 ? round2(totalDuplicateSaving / totalAnnualSpend * 100) : 0;
    var exposurePct = totalAnnualSpend > 0 ? round2(totalExposure / totalAnnualSpend * 100) : 0;

    // ranking: exposureAnnual desc, then label asc, then original index
    var ranking = tools.slice().sort(function (a, b) {
      if (b.exposureAnnual !== a.exposureAnnual) { return b.exposureAnnual - a.exposureAnnual; }
      if (a.label < b.label) { return -1; }
      if (a.label > b.label) { return 1; }
      return a.idx - b.idx;
    });
    for (var r = 0; r < ranking.length; r++) { ranking[r].rank = r + 1; }

    // deadlines: soonest notice deadline first, then label, then index
    var deadlines = tools.slice().sort(function (a, b) {
      if (a.deadlineDays !== b.deadlineDays) { return a.deadlineDays - b.deadlineDays; }
      if (a.label < b.label) { return -1; }
      if (a.label > b.label) { return 1; }
      return a.idx - b.idx;
    });

    return {
      currency: currency,
      today: today,
      feeOn: feeOn,
      feePct: feePct,
      tools: tools,
      toolCount: tools.length,
      totalAnnualCost: totalAnnualCost,
      totalAnnualSpend: totalAnnualSpend,
      totalFeeCost: totalFeeCost,
      totalActiveCostLoaded: totalActiveCostLoaded,
      totalUnusedWaste: totalUnusedWaste,
      totalUpliftRisk: totalUpliftRisk,
      totalDuplicateSaving: totalDuplicateSaving,
      totalExposure: totalExposure,
      totalRecoverable: totalRecoverable,
      year1Waste: year1Waste,
      year2Waste: year2Waste,
      year3Waste: year3Waste,
      threeYearWaste: threeYearWaste,
      missedNoticeExposure: missedNoticeExposure,
      purchasedSeatsTotal: sumPurchased,
      activeSeatsTotal: sumActive,
      unusedSeatsTotal: sumUnusedSeats,
      overallUtilizationPct: overallUtilizationPct,
      unusedWastePct: unusedWastePct,
      upliftRiskPct: upliftRiskPct,
      duplicateSavingPct: duplicateSavingPct,
      exposurePct: exposurePct,
      closedCount: closedCount,
      urgentCount: urgentCount,
      soonCount: soonCount,
      ranking: ranking,
      deadlines: deadlines,
      anyCost: totalAnnualSpend > 0
    };
  }

  var CSV_COLUMNS_SAAS = [
    'tool', 'category', 'billing_period', 'seat_price', 'purchased_seats', 'active_seats', 'unused_seats',
    'uplift_pct', 'days_to_renewal', 'notice_days', 'duplicate', 'per_seat_annual', 'annual_cost',
    'loaded_annual_cost', 'unused_waste', 'uplift_risk', 'duplicate_saving', 'fee_cost', 'utilization_pct',
    'notice_deadline_date', 'notice_deadline_days', 'status', 'three_year_waste'
  ];

  function toCsvSaasRenewalWaste(r) {
    var lines = [CSV_COLUMNS_SAAS.join(',')];
    if (!r) { return lines.join('\r\n') + '\r\n'; }
    for (var i = 0; i < r.tools.length; i++) {
      var t = r.tools[i];
      lines.push([
        t.label, t.categoryLabel, t.billingPeriod, t.seatPrice, t.purchasedSeats, t.activeSeats, t.unusedSeats,
        t.upliftPct, t.daysToRenewal, t.noticeDays, t.duplicate ? 'yes' : 'no', t.perSeatAnnual, t.annualCost,
        t.loadedAnnualCost, t.loadedUnusedWaste, t.loadedUpliftRisk, t.duplicateSaving, t.feeCost, t.utilizationPct,
        t.noticeDeadlineDate, t.deadlineDays, t.status, t.threeYearWaste
      ].map(csvCell).join(','));
    }
    lines.push([
      'TOTAL', '', '', '', r.purchasedSeatsTotal, r.activeSeatsTotal, r.unusedSeatsTotal,
      '', '', '', '', '', r.totalAnnualCost,
      r.totalAnnualSpend, r.totalUnusedWaste, r.totalUpliftRisk, r.totalDuplicateSaving, r.totalFeeCost, r.overallUtilizationPct,
      '', '', '', r.threeYearWaste
    ].map(csvCell).join(','));
    return lines.join('\r\n') + '\r\n';
  }

  // ============================================================ TOOL 2
  // Failed-Payment Recovery Calculator
  // ============================================================
  var RECOVERY_LIMITS = {
    mrr: [0, 100000000],
    failureRatePct: [0.5, 15],
    baselineRecoveryPct: [0, 90],
    improvedRecoveryPct: [0, 95],
    ltvMonths: [1, 120],
    monthlyChurnPct: [0.1, 50],
    toolCostMonthly: [0, 100000],
    feePct: [0, 10]
  };

  var DUNNING_STEPS = [
    { key: 'd0', day: 0, title: 'Day 0 — Tell the customer right away',
      desc: 'Send a failed-payment email and show an in-app banner with a one-click update-card link. Restore the usual reminder cadence: a soft decline (insufficient funds, temporary hold) is often fixed within days.' },
    { key: 'd3', day: 3, title: 'Day 3 — First retry + friendly reminder',
      desc: 'Retry the charge on your processor schedule (Stripe Smart Retries decides the best time automatically) and send a short reminder with the amount, card last 4 and a direct update link.' },
    { key: 'd7', day: 7, title: 'Day 7 — Second retry + value reminder + another way to pay',
      desc: 'Retry again, remind the customer what they get for the subscription, and offer a second payment method or bank transfer. Send a card-update request for hard declines (expired, lost or stolen card).' },
    { key: 'd14', day: 14, title: 'Day 14 — Final notice + pause / downgrade offer + human outreach',
      desc: 'Send the final notice before any cancellation, offer a pause or downgrade instead of a full loss, and have a person reach out for high-value accounts. Update the card on file via the card account updater where the network supports it.' }
  ];

  /* Failed-payment recovery model (all published on the page):
       monthlyFailedAmount  = MRR x failureRatePct/100
       baselineRecovered    = monthlyFailedAmount x baselineRecoveryPct/100
       currentLossMonthly   = monthlyFailedAmount x (100 - baselineRecoveryPct)/100
       currentLossAnnual    = currentLossMonthly x 12
       incrementalPct       = max(0, improvedRecoveryPct - baselineRecoveryPct)
       incrementalGross     = monthlyFailedAmount x incrementalPct/100
       recoveryFee          = incrementalGross x feePct/100
       benefitBeforeCost    = incrementalGross - recoveryFee
       netRecoveredMonthly  = benefitBeforeCost - toolCostMonthly
       roiMultiple          = toolCostMonthly > 0 ? benefitBeforeCost / toolCostMonthly : 0
       roiPct               = toolCostMonthly > 0 ? netRecoveredMonthly / toolCostMonthly x 100 : 0
       paybackMonths        = toolCostMonthly > 0 && benefitBeforeCost > 0 ? toolCostMonthly / benefitBeforeCost : 0
       ltvMonths            = months mode ? ltvMonths : 100 / monthlyChurnPct (clamped 1..120)
       ltvLossMonthly       = currentLossMonthly x ltvMonths
       ltvLoss12mo          = ltvLossMonthly x 12
       ltvRecoveredMonthly  = incrementalGross x ltvMonths
       series[m]            = { baselineCum: baselineRecovered x m, improvedCum: improvedRecovered x m, gapCum }
  */
  function computeFailedPaymentRecovery(input) {
    input = input || {};
    var currency = CURRENCIES[input.currency] ? input.currency : 'USD';
    var mrr = parseNonNegative(input.mrr);
    var failureRatePct = clampRange(input.failureRatePct, RECOVERY_LIMITS.failureRatePct[0], RECOVERY_LIMITS.failureRatePct[1], 4);
    var baselineRecoveryPct = clampRange(input.baselineRecoveryPct, RECOVERY_LIMITS.baselineRecoveryPct[0], RECOVERY_LIMITS.baselineRecoveryPct[1], 0);
    var improvedInput = clampRange(input.improvedRecoveryPct, RECOVERY_LIMITS.improvedRecoveryPct[0], RECOVERY_LIMITS.improvedRecoveryPct[1], 0);
    var ltvMode = input.ltvMode === 'churn' ? 'churn' : 'months';
    var ltvMonths;
    if (ltvMode === 'churn') {
      var churn = clampRange(input.monthlyChurnPct, RECOVERY_LIMITS.monthlyChurnPct[0], RECOVERY_LIMITS.monthlyChurnPct[1], 2);
      ltvMonths = round2(100 / churn);
      if (ltvMonths < RECOVERY_LIMITS.ltvMonths[0]) { ltvMonths = RECOVERY_LIMITS.ltvMonths[0]; }
      if (ltvMonths > RECOVERY_LIMITS.ltvMonths[1]) { ltvMonths = RECOVERY_LIMITS.ltvMonths[1]; }
      ltvMonths = round2(ltvMonths);
    } else {
      ltvMonths = clampRange(input.ltvMonths, RECOVERY_LIMITS.ltvMonths[0], RECOVERY_LIMITS.ltvMonths[1], 24);
    }
    var toolCostMonthly = clampRange(input.toolCostMonthly, RECOVERY_LIMITS.toolCostMonthly[0], RECOVERY_LIMITS.toolCostMonthly[1], 0);
    var feePct = clampRange(input.feePct, RECOVERY_LIMITS.feePct[0], RECOVERY_LIMITS.feePct[1], 0);

    var monthlyFailedAmount = round2(mrr * failureRatePct / 100);
    var baselineRecoveredMonthly = round2(monthlyFailedAmount * baselineRecoveryPct / 100);
    var currentLossMonthly = round2(monthlyFailedAmount * (100 - baselineRecoveryPct) / 100);
    var currentLossAnnual = round2(currentLossMonthly * 12);

    var incrementalPct = round2(Math.max(0, improvedInput - baselineRecoveryPct));
    var improvedRecoveryPct = round2(baselineRecoveryPct + incrementalPct);
    var scenarioBelowBaseline = improvedInput < baselineRecoveryPct;
    var incrementalRecoveredMonthlyGross = round2(monthlyFailedAmount * incrementalPct / 100);
    var incrementalRecoveredAnnualGross = round2(incrementalRecoveredMonthlyGross * 12);
    var improvedRecoveredMonthlyGross = round2(monthlyFailedAmount * improvedRecoveryPct / 100);
    var improvedLossMonthly = round2(monthlyFailedAmount * (100 - improvedRecoveryPct) / 100);
    var improvedLossAnnual = round2(improvedLossMonthly * 12);

    var recoveryFeeMonthly = round2(incrementalRecoveredMonthlyGross * feePct / 100);
    var benefitBeforeCost = round2(incrementalRecoveredMonthlyGross - recoveryFeeMonthly);
    var netRecoveredMonthly = round2(benefitBeforeCost - toolCostMonthly);
    var netRecoveredAnnual = round2(netRecoveredMonthly * 12);
    var roiMultiple = toolCostMonthly > 0 ? round2(benefitBeforeCost / toolCostMonthly) : 0;
    var roiPct = toolCostMonthly > 0 ? round2(netRecoveredMonthly / toolCostMonthly * 100) : 0;
    var paybackMonths = (toolCostMonthly > 0 && benefitBeforeCost > 0) ? round2(toolCostMonthly / benefitBeforeCost) : 0;

    var ltvLossMonthly = round2(currentLossMonthly * ltvMonths);
    var ltvLoss12mo = round2(ltvLossMonthly * 12);
    var ltvRecoveredMonthly = round2(incrementalRecoveredMonthlyGross * ltvMonths);

    var series = [];
    for (var m = 1; m <= 12; m++) {
      var baselineCum = round2(baselineRecoveredMonthly * m);
      var improvedCum = round2(improvedRecoveredMonthlyGross * m);
      series.push({ month: m, baselineCum: baselineCum, improvedCum: improvedCum, gapCum: round2(improvedCum - baselineCum) });
    }

    return {
      currency: currency,
      mrr: round2(mrr),
      failureRatePct: failureRatePct,
      monthlyFailedAmount: monthlyFailedAmount,
      baselineRecoveryPct: baselineRecoveryPct,
      baselineRecoveredMonthly: baselineRecoveredMonthly,
      currentLossMonthly: currentLossMonthly,
      currentLossAnnual: currentLossAnnual,
      improvedInputPct: improvedInput,
      improvedRecoveryPct: improvedRecoveryPct,
      incrementalPct: incrementalPct,
      scenarioBelowBaseline: scenarioBelowBaseline,
      incrementalRecoveredMonthlyGross: incrementalRecoveredMonthlyGross,
      incrementalRecoveredAnnualGross: incrementalRecoveredAnnualGross,
      improvedRecoveredMonthlyGross: improvedRecoveredMonthlyGross,
      improvedLossMonthly: improvedLossMonthly,
      improvedLossAnnual: improvedLossAnnual,
      recoveryFeeMonthly: recoveryFeeMonthly,
      feePct: feePct,
      toolCostMonthly: toolCostMonthly,
      benefitBeforeCost: benefitBeforeCost,
      netRecoveredMonthly: netRecoveredMonthly,
      netRecoveredAnnual: netRecoveredAnnual,
      roiMultiple: roiMultiple,
      roiPct: roiPct,
      paybackMonths: paybackMonths,
      ltvMode: ltvMode,
      ltvMonths: round2(ltvMonths),
      ltvLossMonthly: ltvLossMonthly,
      ltvLoss12mo: ltvLoss12mo,
      ltvRecoveredMonthly: ltvRecoveredMonthly,
      series: series,
      anyCost: mrr > 0
    };
  }

  var CSV_COLUMNS_RECOVERY = [
    'currency', 'mrr', 'failure_rate_pct', 'monthly_failed_amount', 'baseline_recovery_pct',
    'baseline_recovered_monthly', 'current_loss_monthly', 'current_loss_annual', 'improved_recovery_pct',
    'incremental_recovery_pct', 'incremental_recovered_monthly_gross', 'recovery_fee_monthly',
    'tool_cost_monthly', 'net_recovered_monthly', 'net_recovered_annual', 'ltv_months', 'ltv_loss_monthly',
    'ltv_loss_12mo', 'roi_multiple', 'roi_pct', 'improved_loss_monthly', 'improved_loss_annual',
    'baseline_cum_12m', 'improved_cum_12m', 'gap_cum_12m'
  ];

  function toCsvFailedPaymentRecovery(r) {
    var lines = [CSV_COLUMNS_RECOVERY.join(',')];
    if (!r) { return lines.join('\r\n') + '\r\n'; }
    var m12 = r.series.length ? r.series[r.series.length - 1] : { baselineCum: 0, improvedCum: 0, gapCum: 0 };
    lines.push([
      r.currency, r.mrr, r.failureRatePct, r.monthlyFailedAmount, r.baselineRecoveryPct,
      r.baselineRecoveredMonthly, r.currentLossMonthly, r.currentLossAnnual, r.improvedRecoveryPct,
      r.incrementalPct, r.incrementalRecoveredMonthlyGross, r.recoveryFeeMonthly,
      r.toolCostMonthly, r.netRecoveredMonthly, r.netRecoveredAnnual, r.ltvMonths, r.ltvLossMonthly,
      r.ltvLoss12mo, r.roiMultiple, r.roiPct, r.improvedLossMonthly, r.improvedLossAnnual,
      m12.baselineCum, m12.improvedCum, m12.gapCum
    ].map(csvCell).join(','));
    return lines.join('\r\n') + '\r\n';
  }

  // ---------------------------------------------------------------- CSV
  function csvCell(value) {
    var s = (value === null || value === undefined) ? '' : String(value);
    if (/[",\r\n]/.test(s)) {
      return '"' + s.replace(/"/g, '""') + '"';
    }
    return s;
  }

  // ---------------------------------------------------------------- exports
  root.FTBLEAK = {
    CURRENCIES: CURRENCIES,
    DAYS_PER_MONTH: DAYS_PER_MONTH,
    DAYS_PER_YEAR: DAYS_PER_YEAR,
    DEFAULT_TODAY: DEFAULT_TODAY,
    SAAS_CATEGORIES: SAAS_CATEGORIES,
    SAAS_LIMITS: SAAS_LIMITS,
    SAAS_STATUS_LABELS: SAAS_STATUS_LABELS,
    SAAS_DRIVER_LABELS: SAAS_DRIVER_LABELS,
    RECOVERY_LIMITS: RECOVERY_LIMITS,
    DUNNING_STEPS: DUNNING_STEPS,
    parseNumber: parseNumber,
    parseNonNegative: parseNonNegative,
    clampRange: clampRange,
    round2: round2,
    roundIntHalfUp: roundIntHalfUp,
    formatMoney: formatMoney,
    formatSignedMoney: formatSignedMoney,
    formatNumber: formatNumber,
    dateStrToDays: dateStrToDays,
    daysToDateStr: daysToDateStr,
    addDays: addDays,
    normalizeToday: normalizeToday,
    formatDate: formatDate,
    normalizeTool: normalizeTool,
    computeSaasRenewalWaste: computeSaasRenewalWaste,
    computeFailedPaymentRecovery: computeFailedPaymentRecovery,
    csvCell: csvCell,
    toCsvSaasRenewalWaste: toCsvSaasRenewalWaste,
    toCsvFailedPaymentRecovery: toCsvFailedPaymentRecovery,
    CSV_COLUMNS_SAAS: CSV_COLUMNS_SAAS,
    CSV_COLUMNS_RECOVERY: CSV_COLUMNS_RECOVERY
  };
})(typeof window !== 'undefined' ? window : this);
