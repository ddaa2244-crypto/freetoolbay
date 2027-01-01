/*!
 * Trump Account ($1,000 + Growth) Calculator - pure calculation engine v2.0.0
 * FreeToolBay. No DOM, no storage, no network. Runs in browsers and in Node.
 *
 * Fact basis (verified 2026-12-31):
 *   - T.D. 10062, Trump Accounts Contribution Pilot Program, 91 FR 87868 (Dec 30, 2026),
 *     26 CFR 301.6434-1, RIN 1545-BS00. Effective March 1, 2027; applies on or after Jan 1, 2026.
 *   - T.D. 10056, 91 FR 61705 (Sep 30, 2026), 26 CFR 1.530A-1T and 1.530A-7T (temporary).
 *   - IRC sections 530A (Trump accounts), 6434 (pilot program), 128 (employer contributions).
 *   - IRS, Instructions for Form 4547 (12/2025).
 *
 * This is an informational estimator, not tax, legal or financial advice.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.FTBTRUMP = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var VERSION = "2.0.0";
  var BASIS_DATE = "2026-12-31";

  var CONST = {
    SEED_AMOUNT: 1000,
    ANNUAL_LIMIT: 5000,
    EMPLOYER_LIMIT: 2500,
    LIMIT_FIRST_INDEX_YEAR: 2028,
    LIMIT_BASE_YEAR: 2026,
    LIMIT_ROUND_TO: 100,
    PILOT_FIRST_BIRTH_DATE: "2025-01-01",
    PILOT_LAST_BIRTH_DATE: "2028-12-31",
    PILOT_LAST_BIRTH_YEAR: 2028,
    FIRST_CONTRIBUTION_DATE: "2026-07-04",
    GROWTH_END_AGE: 17,
    IRA_START_AGE: 18,
    EARLY_DISTRIBUTION_AGE: 59.5,
    PENALTY_FREE_END_AGE: 60,
    ELIGIBLE_INVESTMENT_MAX_ER: 0.001,
    RMD_APPLICABLE_AGE_BORN_AFTER_1959: 75,
    FIRST_PROJECTION_YEAR: 2026
  };

  var DEADLINES_BY_BIRTH_YEAR = {
    2025: "2042-12-31",
    2026: "2043-12-31",
    2027: "2044-12-31",
    2028: "2045-12-31"
  };

  var RATE_PRESETS = [
    { key: "conservative", label: "Conservative", rate: 0.05 },
    { key: "base", label: "Base", rate: 0.07 },
    { key: "growth", label: "Growth", rate: 0.10 }
  ];

  /* ---------------------------------------------------------------- dates */

  function isLeapYear(y) {
    return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  }

  function daysInMonth(y, m) {
    var d = [31, isLeapYear(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    return d[m - 1];
  }

  /** Strict ISO calendar date (YYYY-MM-DD) -> {y,m,d} or null. */
  function parseISODate(s) {
    if (typeof s !== "string") return null;
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s.trim());
    if (!m) return null;
    var y = +m[1], mo = +m[2], d = +m[3];
    if (mo < 1 || mo > 12 || d < 1 || d > daysInMonth(y, mo)) return null;
    return { y: y, m: mo, d: d };
  }

  function isISODate(s) {
    return parseISODate(s) !== null;
  }

  /** Whole days from a to b (b - a); both ISO dates. */
  function daysBetween(a, b) {
    var pa = parseISODate(a), pb = parseISODate(b);
    if (!pa || !pb) return null;
    var ua = Date.UTC(pa.y, pa.m - 1, pa.d);
    var ub = Date.UTC(pb.y, pb.m - 1, pb.d);
    return Math.round((ub - ua) / 86400000);
  }

  function pad2(n) { return (n < 10 ? "0" : "") + n; }

  function isoDate(y, m, d) { return y + "-" + pad2(m) + "-" + pad2(d); }

  /** Last day of the calendar year in which the child attains age 17 (26 CFR 301.6434-1(d)(1)(ii)). */
  function pilotDeadlineForBirthDate(birthDate) {
    var p = parseISODate(birthDate);
    if (!p) return null;
    return isoDate(p.y + CONST.GROWTH_END_AGE, 12, 31);
  }

  /** First day of the calendar year in which the child attains age 18 (traditional IRA rules begin). */
  function iraStartForBirthYear(birthYear) {
    return isoDate(birthYear + CONST.IRA_START_AGE, 1, 1);
  }

  /** Last day of the growth period: Dec 31 of the calendar year the child attains age 17. */
  function growthEndForBirthYear(birthYear) {
    return isoDate(birthYear + CONST.GROWTH_END_AGE, 12, 31);
  }

  /* ------------------------------------------------------------ eligibility */

  /**
   * Check the $1,000 pilot program contribution tests in 26 CFR 301.6434-1(b)(1) and (d)(1).
   *
   * input: {
   *   birthDate: "YYYY-MM-DD",
   *   usCitizen: boolean,
   *   ssnIssued: boolean,
   *   anticipatedQualifyingChild: boolean,
   *   priorPilotElectionProcessed: boolean,
   *   electionDate: "YYYY-MM-DD" (optional; defaults to todayISO)
   * }
   * todayISO: "YYYY-MM-DD" (reference date when electionDate is omitted)
   */
  function checkPilotEligibility(input, todayISO) {
    input = input || {};
    var ref = input.electionDate || todayISO || BASIS_DATE;
    if (!isISODate(ref)) throw new Error("INVALID_DATE: reference date");
    var birthDate = typeof input.birthDate === "string" ? input.birthDate.trim() : "";
    var pb = parseISODate(birthDate);
    if (!pb) throw new Error("INVALID_DATE: birthDate");

    var birthYear = pb.y;
    var deadline = pilotDeadlineForBirthDate(birthDate);
    var inWindow = birthDate >= CONST.PILOT_FIRST_BIRTH_DATE && birthDate <= CONST.PILOT_LAST_BIRTH_DATE;

    var checks = [];

    checks.push({
      key: "birthWindow",
      label: "Born after December 31, 2024 and before January 1, 2029",
      pass: inWindow,
      detail: inWindow
        ? "Born " + birthDate + " (birth year " + birthYear + ", inside the 2025-2028 window)."
        : "Born " + birthDate + ". The pilot window is January 1, 2025 through December 31, 2028 (IRC 6434(c)(1))."
    });

    checks.push({
      key: "citizen",
      label: "United States citizen",
      pass: !!input.usCitizen,
      detail: input.usCitizen
        ? "Citizenship confirmed for this check."
        : "IRC 6434(c)(3) requires the eligible child to be a United States citizen."
    });

    checks.push({
      key: "ssn",
      label: "Social security number issued",
      pass: !!input.ssnIssued,
      detail: input.ssnIssued
        ? "The election must include the child's social security number (26 CFR 301.6434-1(e)(2))."
        : "An election without the child's social security number will not be processed (IRC 6434(e); 26 CFR 301.6434-1(e)(2))."
    });

    checks.push({
      key: "qualifyingChild",
      label: "Anticipated qualifying child of the person making the election (IRC 152(c))",
      pass: !!input.anticipatedQualifyingChild,
      detail: input.anticipatedQualifyingChild
        ? "The person making the election anticipates the child will be their qualifying child for the tax year of the election (26 CFR 301.6434-1(b)(1)(i))."
        : "Only an individual who anticipates the child will be their qualifying child under IRC 152(c) for the election year may make the pilot program election (26 CFR 301.6434-1(b)(1)(i), (b)(3))."
    });

    checks.push({
      key: "noPriorElection",
      label: "No prior pilot program election processed for this child",
      pass: !input.priorPilotElectionProcessed,
      detail: input.priorPilotElectionProcessed
        ? "Only the first pilot program election processed by the IRS results in the $1,000 contribution; later elections are not processed (26 CFR 301.6434-1(d)(2))."
        : "No earlier pilot program election has been processed for this child."
    });

    var beforeBirth = ref < birthDate;
    var afterDeadline = ref > deadline;
    var windowPass = !beforeBirth && !afterDeadline;
    var windowDetail;
    if (beforeBirth) {
      windowDetail = "An election cannot be made before the child is born (26 CFR 301.6434-1(d)(1)(i)).";
    } else if (afterDeadline) {
      windowDetail = "The election deadline was " + deadline + " (December 31 of the calendar year in which the child attains age 17). Late-election relief under section 9100 is not available (26 CFR 301.6434-1(d)(3)).";
    } else {
      windowDetail = "Checked on " + ref + ". The election window runs from " + birthDate + " through " + deadline + " (December 31 of the calendar year in which the child attains age 17).";
    }
    checks.push({
      key: "electionWindow",
      label: "Election made within the election period",
      pass: windowPass,
      detail: windowDetail
    });

    var firstFivePass = checks[0].pass && checks[1].pass && checks[2].pass && checks[3].pass && checks[4].pass;
    var status;
    if (firstFivePass && windowPass) status = "ELIGIBLE";
    else if (firstFivePass && afterDeadline) status = "DEADLINE_PASSED";
    else status = "NOT_ELIGIBLE";

    var failedKeys = [];
    for (var i = 0; i < checks.length; i++) if (!checks[i].pass) failedKeys.push(checks[i].key);

    var regular = checkRegularAccountEligibility({
      birthDate: birthDate,
      ssnIssued: !!input.ssnIssued
    }, pb.y > CONST.FIRST_PROJECTION_YEAR ? pb.y : CONST.FIRST_PROJECTION_YEAR);

    var headline, subline;
    if (status === "ELIGIBLE") {
      headline = "Eligible for the $1,000 pilot contribution";
      subline = "All five tests in 26 CFR 301.6434-1(b)(1) are met and the election date is on or before " + deadline + ". The election still has to be made: submit Form 4547 (or use the electronic election the IRS provides) and include the child's social security number.";
    } else if (status === "DEADLINE_PASSED") {
      headline = "Eligible child, but the election deadline has passed";
      subline = "The child meets the five eligibility tests, but " + ref + " is after the " + deadline + " deadline (December 31 of the calendar year the child attains age 17). Section 9100 relief is not available.";
    } else {
      var reasons = [];
      if (!checks[0].pass) reasons.push("birth date outside 2025-2028");
      if (!checks[1].pass) reasons.push("not a U.S. citizen");
      if (!checks[2].pass) reasons.push("no social security number");
      if (!checks[3].pass) reasons.push("not an anticipated qualifying child of the electing individual");
      if (!checks[4].pass) reasons.push("a prior pilot election was already processed");
      if (beforeBirth) reasons.push("election date is before birth");
      headline = "Not eligible for the $1,000 pilot contribution";
      subline = "Failed test" + (reasons.length === 1 ? "" : "s") + ": " + reasons.join("; ") + ". Check the regular Trump account rules below.";
    }

    var daysLeft = daysBetween(ref, deadline);

    return {
      status: status,
      eligibleForSeed: status === "ELIGIBLE",
      headline: headline,
      subline: subline,
      birthDate: birthDate,
      birthYear: birthYear,
      referenceDate: ref,
      deadline: deadline,
      growthPeriodEnd: deadline,
      iraRulesStart: isoDate(birthYear + CONST.IRA_START_AGE, 1, 1),
      daysLeft: daysLeft,
      checks: checks,
      failedKeys: failedKeys,
      regularAccount: regular
    };
  }

  /**
   * Regular Trump account eligibility under IRC 530A(b)(2) for an election made in electionYear:
   *   (A) has not attained age 18 before the close of that calendar year
   *       (for 2026: born on or after January 1, 2009);
   *   (B) social security number issued before the election date.
   */
  function checkRegularAccountEligibility(input, electionYear) {
    input = input || {};
    var pb = parseISODate(input.birthDate);
    if (!pb) throw new Error("INVALID_DATE: birthDate");
    var year = electionYear || CONST.FIRST_PROJECTION_YEAR;
    var youngestCutoff = isoDate(year - CONST.GROWTH_END_AGE, 1, 1); // Jan 1 of (year - 17): for 2026, 2009-01-01
    var latestBirth = isoDate(year, 12, 31);
    var ageOk = input.birthDate >= youngestCutoff;
    var bornOk = input.birthDate <= latestBirth;
    var ssnOk = !!input.ssnIssued;
    var eligible = ageOk && bornOk && ssnOk;
    var detail;
    if (eligible) {
      detail = "Under age 18 at the end of " + year + " (born on or after " + youngestCutoff + ") with a social security number: a regular Trump account may be available even without the $1,000 pilot contribution.";
    } else if (!bornOk) {
      detail = "Not yet born in " + year + " (born " + input.birthDate + "), so no election can be made in " + year + ".";
    } else if (!ageOk) {
      detail = "Turns 18 on or before December 31, " + year + " (the cutoff for a " + year + " election is birth on or after " + youngestCutoff + "), so a new Trump account election is not available in " + year + ".";
    } else {
      detail = "A social security number issued before the election is required for any Trump account (IRC 530A(b)(2)(B)).";
    }
    return {
      eligible: eligible,
      electionYear: year,
      cutoffBirthDate: youngestCutoff,
      detail: detail
    };
  }

  /* ------------------------------------------------------------- limits */

  /**
   * Annual limit on non-exempt contributions (IRC 530A(c)(2)).
   * $5,000 for 2026 and 2027. For years after 2027 the statute indexes the amount;
   * the actual 2028 figure has not been published, so the flat $5,000 is used unless
   * opts.projectLimits is true, in which case the user's inflation assumption projects
   * the increase and rounds it down to the next lowest $100 (an assumption, not an official figure).
   */
  function getAnnualLimit(year, opts) {
    opts = opts || {};
    if (typeof year !== "number" || !isFinite(year) || Math.floor(year) !== year) throw new Error("INVALID_YEAR");
    if (year < CONST.LIMIT_BASE_YEAR) return CONST.ANNUAL_LIMIT;
    if (year <= CONST.LIMIT_FIRST_INDEX_YEAR - 1) return CONST.ANNUAL_LIMIT;
    if (!opts.projectLimits) return CONST.ANNUAL_LIMIT;
    var infl = clampNumber(opts.inflation, 0, 0.2, 0.025);
    var factor = Math.pow(1 + infl, year - (CONST.LIMIT_FIRST_INDEX_YEAR - 1));
    return roundLimit(CONST.ANNUAL_LIMIT, factor);
  }

  /** Section 128 employer contribution limit (excluded from employee income). */
  function getEmployerLimit(year, opts) {
    opts = opts || {};
    if (typeof year !== "number" || !isFinite(year) || Math.floor(year) !== year) throw new Error("INVALID_YEAR");
    if (year <= CONST.LIMIT_FIRST_INDEX_YEAR - 1) return CONST.EMPLOYER_LIMIT;
    if (!opts.projectLimits) return CONST.EMPLOYER_LIMIT;
    var infl = clampNumber(opts.inflation, 0, 0.2, 0.025);
    var factor = Math.pow(1 + infl, year - (CONST.LIMIT_FIRST_INDEX_YEAR - 1));
    return roundLimit(CONST.EMPLOYER_LIMIT, factor);
  }

  function roundLimit(base, factor) {
    var increase = base * (factor - 1);
    var roundedIncrease = Math.floor(increase / CONST.LIMIT_ROUND_TO) * CONST.LIMIT_ROUND_TO;
    return base + Math.max(0, roundedIncrease);
  }

  function clampNumber(v, lo, hi, dflt) {
    var n = typeof v === "number" ? v : parseFloat(v);
    if (!isFinite(n)) return dflt;
    return Math.min(hi, Math.max(lo, n));
  }

  /* ---------------------------------------------------------- projection */

  function netAnnualRate(annualReturn, expenseRatio) {
    // (1 + r) x (1 - ER) - 1, written as r - ER - r x ER so that ER = 0 returns r exactly.
    return annualReturn - expenseRatio - annualReturn * expenseRatio;
  }

  /** Map a horizon age to the last calendar year of the projection. */
  function horizonEndYear(birthYear, horizonAge) {
    if (horizonAge === CONST.EARLY_DISTRIBUTION_AGE) return birthYear + CONST.PENALTY_FREE_END_AGE; // age 59.5 -> end of year they turn 60
    if (typeof horizonAge !== "number" || !isFinite(horizonAge) || horizonAge < 18) throw new Error("INVALID_HORIZON_AGE");
    return birthYear + Math.round(horizonAge);
  }

  /**
   * Project the account year by year.
   *
   * Model (documented on the page, section 6):
   *   - The projection starts in max(2026, birthYear) and runs through the year the child attains horizonAge.
   *   - Contributions are allowed through the last day of the growth period: Dec 31 of (birthYear + 17).
   *   - Seed and contributions are placed at the end of each calendar year (no growth in that year).
   *   - Growth = beginning balance x netRate, where netRate = (1 + return) x (1 - ER) - 1.
   *   - Real dollars deflate by (1 + inflation)^(year - 2026).
   */
  function projectGrowth(input) {
    input = input || {};
    var birthYear = Math.floor(Number(input.birthYear));
    if (!isFinite(birthYear) || birthYear < 2000 || birthYear > 2100) throw new Error("INVALID_BIRTH_YEAR");

    var seed = clampNumber(input.seed, 0, CONST.SEED_AMOUNT, 0);
    var personal = clampNumber(input.annualPersonal, 0, 1e7, 0);
    var employer = clampNumber(input.annualEmployer, 0, 1e7, 0);
    var annualReturn = clampNumber(input.annualReturn, -0.5, 0.5, 0.07);
    var expenseRatio = clampNumber(input.expenseRatio, 0, 0.1, 0);
    var inflation = clampNumber(input.inflation, 0, 0.2, 0.025);
    var horizonAge = input.horizonAge === undefined ? 18 : Number(input.horizonAge);
    if (!isFinite(horizonAge)) throw new Error("INVALID_HORIZON_AGE");
    var projectLimits = !!input.projectLimits;
    var indexContributions = !!input.indexContributions && projectLimits;

    var startYear = Math.max(CONST.FIRST_PROJECTION_YEAR, birthYear);
    var growthEndYear = birthYear + CONST.GROWTH_END_AGE;
    var endYear = horizonEndYear(birthYear, horizonAge);
    if (endYear < startYear) throw new Error("INVALID_HORIZON_AGE");

    var limitOpts = { projectLimits: projectLimits, inflation: inflation };

    // Effective check: at the first contribution year the entered amounts must fit the limit in force.
    if (growthEndYear >= startYear) {
      var limStart = getAnnualLimit(startYear, limitOpts);
      var empLimStart = getEmployerLimit(startYear, limitOpts);
      if (employer > empLimStart + 1e-9) {
        var eErr = new Error("EMPLOYER_LIMIT_EXCEEDED");
        eErr.year = startYear;
        eErr.limit = empLimStart;
        throw eErr;
      }
      if (personal + employer > limStart + 1e-9) {
        var cErr = new Error("CONTRIBUTION_LIMIT_EXCEEDED");
        cErr.year = startYear;
        cErr.limit = limStart;
        throw cErr;
      }
    } else if (personal > 0 || employer > 0 || seed > 0) {
      throw new Error("NO_GROWTH_YEARS");
    }

    var netRate = netAnnualRate(annualReturn, expenseRatio);
    var rows = [];
    var balance = 0;
    var cumSeed = 0, cumPersonal = 0, cumEmployer = 0, cumGrowth = 0, cumFees = 0;
    var lastPersonal = personal, lastEmployer = employer;

    for (var y = startYear; y <= endYear; y++) {
      var inGrowth = y <= growthEndYear;
      var begin = balance;
      var seedY = (y === startYear) ? seed : 0;
      var personalY = personal;
      var employerY = employer;
      if (inGrowth && indexContributions && y > startYear) {
        personalY = personal * getAnnualLimit(y, limitOpts) / getAnnualLimit(startYear, limitOpts);
        employerY = employer * getEmployerLimit(y, limitOpts) / getEmployerLimit(startYear, limitOpts);
      }
      if (!inGrowth) { personalY = 0; employerY = 0; }
      if (inGrowth) { lastPersonal = personalY; lastEmployer = employerY; }
      var grossGrowth = begin * annualReturn;
      var netGrowth = begin * netRate;
      var fees = grossGrowth - netGrowth;
      var end = begin + seedY + personalY + employerY + netGrowth;

      cumSeed += seedY;
      cumPersonal += personalY;
      cumEmployer += employerY;
      cumGrowth += netGrowth;
      cumFees += fees;

      var realEnd = end / Math.pow(1 + inflation, y - CONST.FIRST_PROJECTION_YEAR);

      rows.push({
        year: y,
        age: y - birthYear,
        phase: inGrowth ? "growth" : "ira",
        beginBalance: begin,
        seed: seedY,
        personal: personalY,
        employer: employerY,
        contributions: seedY + personalY + employerY,
        grossGrowth: grossGrowth,
        growth: netGrowth,
        fees: fees,
        endBalance: end,
        realEndBalance: realEnd,
        cumSeed: cumSeed,
        cumPersonal: cumPersonal,
        cumEmployer: cumEmployer,
        cumGrowth: cumGrowth,
        cumFees: cumFees
      });

      balance = end;
    }

    var last = rows[rows.length - 1];
    var totalContributions = cumSeed + cumPersonal + cumEmployer;
    var totalGrowth = cumGrowth;
    var contribYears = growthEndYear >= startYear ? growthEndYear - startYear + 1 : 0;

    // Limits in force over the contribution window
    var limitFirst = growthEndYear >= startYear ? getAnnualLimit(startYear, limitOpts) : null;
    var limitLast = growthEndYear >= startYear ? getAnnualLimit(growthEndYear, limitOpts) : null;
    var employerLimitFirst = growthEndYear >= startYear ? getEmployerLimit(startYear, limitOpts) : null;
    var limitsIndexed = false;
    if (projectLimits && growthEndYear >= CONST.LIMIT_FIRST_INDEX_YEAR) limitsIndexed = true;

    return {
      birthYear: birthYear,
      startYear: startYear,
      growthEndYear: growthEndYear,
      endYear: endYear,
      horizonAge: horizonAge,
      contribYears: contribYears,
      seed: seed,
      annualPersonal: personal,
      annualEmployer: employer,
      annualPersonalLast: lastPersonal,
      annualEmployerLast: lastEmployer,
      indexContributions: indexContributions,
      annualReturn: annualReturn,
      expenseRatio: expenseRatio,
      inflation: inflation,
      projectLimits: projectLimits,
      limitsIndexed: limitsIndexed,
      netRate: netRate,
      limitFirst: limitFirst,
      limitLast: limitLast,
      employerLimitFirst: employerLimitFirst,
      rows: rows,
      summary: {
        endBalance: last.endBalance,
        endRealBalance: last.realEndBalance,
        totalSeed: cumSeed,
        totalPersonal: cumPersonal,
        totalEmployer: cumEmployer,
        totalContributions: totalContributions,
        totalGrowth: totalGrowth,
        totalFees: cumFees,
        growthShare: last.endBalance > 0 ? totalGrowth / last.endBalance : 0,
        contributionsShare: last.endBalance > 0 ? totalContributions / last.endBalance : 0,
        multiple: totalContributions > 0 ? last.endBalance / totalContributions : 0
      }
    };
  }

  /** Four scenario comparison (same assumptions, different contribution levels). */
  function buildScenarios(input) {
    input = input || {};
    var birthYear = Math.floor(Number(input.birthYear));
    var startYear = Math.max(CONST.FIRST_PROJECTION_YEAR, birthYear);
    var limitOpts = { projectLimits: !!input.projectLimits, inflation: input.inflation };
    var firstLimit = getAnnualLimit(startYear, limitOpts);
    var seed = clampNumber(input.seed, 0, CONST.SEED_AMOUNT, 0);

    var defs = [
      { key: "seed_only", label: seed > 0 ? "Seed only" : "No contributions", short: "Seed", note: seed > 0 ? "$1,000 seed, no further contributions" : "$0 every year", personal: 0 },
      { key: "monthly_50", label: "Seed + $50/month", short: "$50/mo", note: "$600 per year from family", personal: 600 },
      { key: "monthly_100", label: "Seed + $100/month", short: "$100/mo", note: "$1,200 per year from family", personal: 1200 },
      { key: "max_limit", label: "Seed + max annual limit", short: "$5k/yr", note: "$" + firstLimit.toLocaleString("en-US") + " per year from family", personal: firstLimit }
    ];

    var out = [];
    for (var i = 0; i < defs.length; i++) {
      var d = defs[i];
      var p = projectGrowth({
        birthYear: birthYear,
        seed: seed,
        annualPersonal: d.personal,
        annualEmployer: 0,
        annualReturn: input.annualReturn,
        expenseRatio: input.expenseRatio,
        inflation: input.inflation,
        horizonAge: input.horizonAge,
        projectLimits: !!input.projectLimits,
        indexContributions: !!input.projectLimits
      });
      out.push({
        key: d.key,
        label: d.label,
        short: d.short,
        note: d.note,
        monthly: d.personal / 12,
        annual: d.personal,
        totalContributions: p.summary.totalContributions,
        endBalance: p.summary.endBalance,
        endRealBalance: p.summary.endRealBalance,
        totalGrowth: p.summary.totalGrowth,
        totalFees: p.summary.totalFees,
        endYear: p.endYear,
        growthEndYear: p.growthEndYear
      });
    }
    return out;
  }

  /** Milestone timeline rows for the chart: start, growth-period end, IRA rules start, horizon. */
  function buildMilestones(projection) {
    var rows = projection.rows;
    var byYear = {};
    for (var i = 0; i < rows.length; i++) byYear[rows[i].year] = rows[i];
    var growthRow = byYear[projection.growthEndYear] || null;
    var iraStartYear = projection.birthYear + CONST.IRA_START_AGE;
    var iraRow = byYear[iraStartYear] || null;
    var out = [
      {
        key: "start",
        title: "First funding year",
        date: String(projection.startYear),
        detail: "Contributions cannot be made before July 4, 2026 (IRC 530A(b)(1)(C)(i)(I)).",
        balance: rows[0].endBalance
      },
      {
        key: "growthEnd",
        title: "Growth period ends",
        date: "Dec 31, " + projection.growthEndYear,
        detail: "Last day contributions and eligible-investment rules apply (child attains age 17 in " + projection.growthEndYear + ").",
        balance: growthRow ? growthRow.endBalance : null
      },
      {
        key: "iraStart",
        title: "Traditional IRA rules begin",
        date: "Jan 1, " + iraStartYear,
        detail: "From the first day of the calendar year the child attains age 18 (child turns 18 in " + iraStartYear + ").",
        balance: iraRow ? iraRow.beginBalance : null
      },
      {
        key: "horizon",
        title: "Your horizon",
        date: "End of " + projection.endYear,
        detail: projection.horizonAge === CONST.EARLY_DISTRIBUTION_AGE
          ? "Age 59\u00bd: the 10% additional tax on early IRA distributions generally stops applying (used here as the end of the year the child turns 60)."
          : "End of the calendar year in which the child attains age " + projection.horizonAge + ".",
        balance: rows[rows.length - 1].endBalance
      }
    ];
    return out;
  }

  /* -------------------------------------------------------------- export */

  function csvNumber(v) {
    return (Math.round(v * 100) / 100).toFixed(2);
  }

  function toCSV(projection) {
    var lines = ["Year,Age,Phase,Starting balance,Government seed,Family contribution,Employer contribution,Investment growth,Fees,Ending balance,Ending balance in 2026 dollars"];
    for (var i = 0; i < projection.rows.length; i++) {
      var r = projection.rows[i];
      lines.push([
        r.year, r.age, r.phase === "growth" ? "growth period" : "traditional IRA rules",
        csvNumber(r.beginBalance), csvNumber(r.seed), csvNumber(r.personal), csvNumber(r.employer),
        csvNumber(r.growth), csvNumber(r.fees), csvNumber(r.endBalance), csvNumber(r.realEndBalance)
      ].join(","));
    }
    return lines.join("\n") + "\n";
  }

  function scenariosToCSV(scenarios) {
    var lines = ["Scenario,Monthly contribution,Annual contribution,Total contributed,Ending balance,Ending balance in 2026 dollars,Investment growth,Fees"];
    for (var i = 0; i < scenarios.length; i++) {
      var s = scenarios[i];
      lines.push([
        '"' + String(s.label).replace(/"/g, '""') + '"',
        csvNumber(s.monthly), csvNumber(s.annual), csvNumber(s.totalContributions),
        csvNumber(s.endBalance), csvNumber(s.endRealBalance), csvNumber(s.totalGrowth), csvNumber(s.totalFees)
      ].join(","));
    }
    return lines.join("\n") + "\n";
  }

  /* ----------------------------------------------------------- formatting */

  function formatUSD(v, decimals) {
    if (typeof v !== "number" || !isFinite(v)) return "\u2014";
    var neg = v < 0;
    var abs = Math.abs(v);
    var fixed = abs.toFixed(decimals === undefined ? 0 : decimals);
    var parts = fixed.split(".");
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    return (neg ? "-$" : "$") + parts.join(".");
  }

  function formatPct(v, decimals) {
    if (typeof v !== "number" || !isFinite(v)) return "\u2014";
    return (v * 100).toFixed(decimals === undefined ? 2 : decimals) + "%";
  }

  /* --------------------------------------------------------------- facts */

  function getFacts() {
    return {
      version: VERSION,
      basisDate: BASIS_DATE,
      constants: CONST,
      deadlinesByBirthYear: DEADLINES_BY_BIRTH_YEAR,
      ratePresets: RATE_PRESETS
    };
  }

  return {
    VERSION: VERSION,
    BASIS_DATE: BASIS_DATE,
    CONSTANTS: CONST,
    DEADLINES_BY_BIRTH_YEAR: DEADLINES_BY_BIRTH_YEAR,
    RATE_PRESETS: RATE_PRESETS,
    parseISODate: parseISODate,
    isISODate: isISODate,
    daysBetween: daysBetween,
    pilotDeadlineForBirthDate: pilotDeadlineForBirthDate,
    growthEndForBirthYear: growthEndForBirthYear,
    iraStartForBirthYear: iraStartForBirthYear,
    checkPilotEligibility: checkPilotEligibility,
    checkRegularAccountEligibility: checkRegularAccountEligibility,
    getAnnualLimit: getAnnualLimit,
    getEmployerLimit: getEmployerLimit,
    netAnnualRate: netAnnualRate,
    horizonEndYear: horizonEndYear,
    projectGrowth: projectGrowth,
    buildScenarios: buildScenarios,
    buildMilestones: buildMilestones,
    toCSV: toCSV,
    scenariosToCSV: scenariosToCSV,
    formatUSD: formatUSD,
    formatPct: formatPct,
    getFacts: getFacts
  };
});
