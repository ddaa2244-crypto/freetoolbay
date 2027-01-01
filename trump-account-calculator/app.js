/* FreeToolBay - Trump Account ($1,000 + Growth) Calculator v2.0.0 - UI controller.
   Uses the pure engine (window.FTBTRUMP). No network requests, no inline styles, no HTML string injection. */
(function () {
  "use strict";

  var E = window.FTBTRUMP;
  if (!E) return;

  var STORAGE_KEY = "ftb_trump_account_v1";
  var ELIG_KEY = "ftb_trump_account_v1_elig";

  function $(id) { return document.getElementById(id); }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = String(text);
    return n;
  }

  function clear(node) { while (node.firstChild) node.removeChild(node.firstChild); }

  function pad2(n) { return (n < 10 ? "0" : "") + n; }

  function localTodayISO() {
    var d = new Date();
    return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
  }

  function fmtDateLong(iso) {
    var p = E.parseISODate(iso);
    if (!p) return iso;
    var months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    return months[p.m - 1] + " " + p.d + ", " + p.y;
  }

  function storageGet(key) {
    try {
      var raw = window.localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch (err) { return null; }
  }

  function storageSet(key, value) {
    try { window.localStorage.setItem(key, JSON.stringify(value)); } catch (err) { /* storage unavailable */ }
  }

  /* ============================================================== ELIGIBILITY */

  function runEligibility() {
    var birthDate = $("birth-date").value;
    var refDate = $("election-date").value || localTodayISO();
    var resultBox = $("elig-result");
    var checksBody = $("elig-checks-body");
    var metaBox = $("elig-meta");
    var regularBox = $("elig-regular");

    if (!E.isISODate(birthDate)) {
      resultBox.className = "elig-result";
      $("elig-badge").className = "verdict-badge muted";
      $("elig-badge").textContent = "WAITING";
      $("elig-headline").textContent = "Enter the child's date of birth";
      $("elig-sub").textContent = "The check uses the five tests in 26 CFR 301.6434-1(b)(1): birth window, citizenship, social security number, anticipated qualifying child status, and no earlier pilot election.";
      clear(checksBody); clear(metaBox); regularBox.className = "notice"; regularBox.textContent = "";
      return;
    }
    if (!E.isISODate(refDate)) {
      resultBox.className = "elig-result bad";
      $("elig-badge").className = "verdict-badge bad";
      $("elig-badge").textContent = "CHECK DATE";
      $("elig-headline").textContent = "Enter a valid election date";
      $("elig-sub").textContent = "The election date must be a calendar date in YYYY-MM-DD form.";
      return;
    }

    var res;
    try {
      res = E.checkPilotEligibility({
        birthDate: birthDate,
        usCitizen: $("chk-citizen").checked,
        ssnIssued: $("chk-ssn").checked,
        anticipatedQualifyingChild: $("chk-qualifying").checked,
        priorPilotElectionProcessed: $("chk-prior").checked,
        electionDate: refDate
      }, localTodayISO());
    } catch (err) {
      resultBox.className = "elig-result bad";
      $("elig-headline").textContent = "Could not run the check";
      $("elig-sub").textContent = String(err.message || err);
      return;
    }

    var cls = res.status === "ELIGIBLE" ? "ok" : (res.status === "DEADLINE_PASSED" ? "warn" : "bad");
    resultBox.className = "elig-result " + cls;
    $("elig-badge").className = "verdict-badge " + (cls === "ok" ? "" : cls);
    $("elig-badge").textContent = res.status === "ELIGIBLE" ? "ELIGIBLE" : (res.status === "DEADLINE_PASSED" ? "DEADLINE PASSED" : "NOT ELIGIBLE");
    $("elig-headline").textContent = res.headline;
    $("elig-sub").textContent = res.subline;

    // meta boxes
    clear(metaBox);
    var m1 = el("div", "meta-box");
    m1.appendChild(el("span", "mb-k", "Election deadline"));
    m1.appendChild(el("span", "mb-v", fmtDateLong(res.deadline)));
    m1.appendChild(el("span", "mb-s", "Dec 31 of the year the child attains age 17 (26 CFR 301.6434-1(d)(1)(ii))"));
    var m2 = el("div", "meta-box");
    m2.appendChild(el("span", "mb-k", "Growth period ends"));
    m2.appendChild(el("span", "mb-v", fmtDateLong(res.growthPeriodEnd)));
    m2.appendChild(el("span", "mb-s", "Traditional IRA rules begin Jan 1, " + (res.birthYear + 18)));
    var m3 = el("div", "meta-box");
    m3.appendChild(el("span", "mb-k", res.daysLeft < 0 ? "Past the deadline" : "Days left to elect"));
    m3.appendChild(el("span", "mb-v", res.daysLeft < 0 ? Math.abs(res.daysLeft).toLocaleString("en-US") + " days" : res.daysLeft.toLocaleString("en-US") + " days"));
    m3.appendChild(el("span", "mb-s", "Checked on " + res.referenceDate));
    metaBox.appendChild(m1); metaBox.appendChild(m2); metaBox.appendChild(m3);

    // checks table
    clear(checksBody);
    for (var i = 0; i < res.checks.length; i++) {
      var c = res.checks[i];
      var tr = el("tr");
      tr.appendChild(el("td", "", c.label));
      var tdRes = el("td", "");
      tdRes.appendChild(el("span", "status-chip " + (c.pass ? "ok" : "bad"), c.pass ? "PASS" : "FAIL"));
      tr.appendChild(tdRes);
      tr.appendChild(el("td", "", c.detail));
      checksBody.appendChild(tr);
    }

    // regular account note
    if (res.regularAccount.eligible) {
      regularBox.className = "notice ok";
      regularBox.textContent = "Regular Trump account (no $1,000 seed): " + res.regularAccount.detail;
    } else {
      regularBox.className = "notice warn";
      regularBox.textContent = "Regular Trump account: " + res.regularAccount.detail;
    }

    storageSet(ELIG_KEY, {
      birthDate: birthDate,
      usCitizen: $("chk-citizen").checked,
      ssnIssued: $("chk-ssn").checked,
      anticipatedQualifyingChild: $("chk-qualifying").checked,
      priorPilotElectionProcessed: $("chk-prior").checked
    });
  }

  function setEligibilityExample(kind) {
    var bd, citizen = true, ssn = true, qual = true, prior = false;
    if (kind === "eligible") { bd = "2026-06-15"; }
    else if (kind === "born2024") { bd = "2024-05-01"; }
    else if (kind === "born2029") { bd = "2029-02-10"; }
    else if (kind === "expired") { bd = "2025-03-20"; $("election-date").value = "2043-02-01"; }
    else { bd = "2026-06-15"; }
    $("birth-date").value = bd;
    $("chk-citizen").checked = citizen;
    $("chk-ssn").checked = ssn;
    $("chk-qualifying").checked = qual;
    $("chk-prior").checked = prior;
    if (kind !== "expired") $("election-date").value = localTodayISO();
    runEligibility();
  }

  /* =============================================================== CALCULATOR */

  var state = {
    birthYear: 2026,
    includeSeed: true,
    personal: 600,
    employer: 0,
    ratePct: 7,
    erPct: 0.05,
    inflationPct: 2.5,
    horizon: "18",
    customAge: 40,
    projectLimits: false
  };

  var lastProjection = null;
  var lastScenarios = null;

  function loadState() {
    var saved = storageGet(STORAGE_KEY);
    if (!saved || typeof saved !== "object") return;
    var keys = Object.keys(state);
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      if (saved[k] !== undefined && typeof saved[k] === typeof state[k]) state[k] = saved[k];
    }
    if ([2024, 2025, 2026, 2027, 2028, 2029].indexOf(Number(state.birthYear)) < 0) state.birthYear = 2026;
    if (["18", "25", "30", "59.5", "custom"].indexOf(String(state.horizon)) < 0) state.horizon = "18";
  }

  function saveState() { storageSet(STORAGE_KEY, state); }

  function syncControls() {
    $("birth-year").value = String(state.birthYear);
    $("chk-seed").checked = !!state.includeSeed;
    $("personal").value = String(state.personal);
    $("personal-range").value = String(state.personal);
    $("employer").value = String(state.employer);
    $("employer-range").value = String(state.employer);
    $("rate").value = String(state.ratePct);
    $("rate-range").value = String(state.ratePct);
    $("er").value = String(state.erPct);
    $("er-range").value = String(state.erPct);
    $("inflation").value = String(state.inflationPct);
    $("inflation-range").value = String(state.inflationPct);
    $("horizon").value = state.horizon;
    $("custom-age").value = String(state.customAge);
    $("chk-project-limits").checked = !!state.projectLimits;

    var isPilotBirth = state.birthYear >= 2025 && state.birthYear <= 2028;
    $("chk-seed").disabled = !isPilotBirth;
    if (!isPilotBirth) $("chk-seed").checked = false;
    $("custom-age-wrap").hidden = state.horizon !== "custom";
    updateRateButtons();
    updateFieldLabels();
  }

  function updateRateButtons() {
    var btns = document.querySelectorAll(".seg-btn[data-rate]");
    for (var i = 0; i < btns.length; i++) {
      var r = parseFloat(btns[i].getAttribute("data-rate"));
      btns[i].setAttribute("aria-pressed", Math.abs(r - state.ratePct) < 0.001 ? "true" : "false");
    }
  }

  function updateFieldLabels() {
    $("val-personal").textContent = E.formatUSD(state.personal) + " / yr";
    $("val-employer").textContent = E.formatUSD(state.employer) + " / yr";
    $("val-rate").textContent = Number(state.ratePct).toFixed(2).replace(/0$/, "").replace(/\.$/, "") + "%";
    $("val-er").textContent = Number(state.erPct).toFixed(2) + "%";
    $("val-inflation").textContent = Number(state.inflationPct).toFixed(1) + "%";
  }

  function clampState() {
    var limit = 5000, empLimit = 2500;
    state.personal = Math.max(0, Math.min(limit, Math.round(Number(state.personal) || 0)));
    state.employer = Math.max(0, Math.min(empLimit, Math.round(Number(state.employer) || 0)));
    if (state.personal + state.employer > limit) state.personal = limit - state.employer;
    state.ratePct = Math.max(0, Math.min(15, Number(state.ratePct) || 0));
    state.erPct = Math.max(0, Math.min(0.5, Number(state.erPct) || 0));
    state.inflationPct = Math.max(0, Math.min(5, Number(state.inflationPct) || 0));
    state.customAge = Math.max(18, Math.min(90, Math.round(Number(state.customAge) || 40)));
  }

  function setPersonal(v) {
    state.personal = Math.round(Number(v) || 0);
    if (state.personal + state.employer > 5000) state.employer = Math.max(0, 5000 - state.personal);
    clampState();
    syncControls();
    recalc();
  }

  function setEmployer(v) {
    state.employer = Math.round(Number(v) || 0);
    if (state.employer > 2500) state.employer = 2500;
    if (state.personal + state.employer > 5000) state.personal = Math.max(0, 5000 - state.employer);
    clampState();
    syncControls();
    recalc();
  }

  function horizonAge() {
    if (state.horizon === "custom") return state.customAge;
    return parseFloat(state.horizon);
  }

  function recalc() {
    clampState();
    updateFieldLabels();
    var errBox = $("calc-error");
    errBox.textContent = "";
    errBox.className = "msg";

    var seed = state.includeSeed ? 1000 : 0;
    var input = {
      birthYear: state.birthYear,
      seed: seed,
      annualPersonal: state.personal,
      annualEmployer: state.employer,
      annualReturn: state.ratePct / 100,
      expenseRatio: state.erPct / 100,
      inflation: state.inflationPct / 100,
      horizonAge: horizonAge(),
      projectLimits: state.projectLimits,
      indexContributions: state.projectLimits
    };

    var proj;
    try {
      proj = E.projectGrowth(input);
    } catch (err) {
      var msg = String(err.message || err);
      if (msg === "CONTRIBUTION_LIMIT_EXCEEDED") msg = "Family and employer contributions together exceed the annual limit for " + err.year + " (" + E.formatUSD(err.limit) + ").";
      else if (msg === "EMPLOYER_LIMIT_EXCEEDED") msg = "The employer contribution exceeds the section 128 limit for " + err.year + " (" + E.formatUSD(err.limit) + ").";
      else if (msg === "NO_GROWTH_YEARS") msg = "No contribution years remain for this birth year.";
      errBox.textContent = msg;
      return;
    }
    var scenarios = E.buildScenarios(input);
    lastProjection = proj;
    lastScenarios = scenarios;

    // summary tiles
    var s = proj.summary;
    $("res-end").textContent = E.formatUSD(s.endBalance);
    $("res-end-sub").textContent = "End of " + proj.endYear + " (age " + (proj.horizonAge === 59.5 ? "59.5+" : proj.horizonAge) + ")";
    $("res-real").textContent = E.formatUSD(s.endRealBalance);
    $("res-real-sub").textContent = "Deflated by " + state.inflationPct.toFixed(1) + "% a year to 2026 dollars";
    $("res-contrib").textContent = E.formatUSD(s.totalContributions);
    $("res-contrib-sub").textContent = "Seed " + E.formatUSD(s.totalSeed) + " + family " + E.formatUSD(s.totalPersonal) + " + employer " + E.formatUSD(s.totalEmployer) + " over " + proj.contribYears + " growth years";
    $("res-growth").textContent = E.formatUSD(s.totalGrowth);
    $("res-growth-sub").textContent = "Net of fees; " + E.formatPct(s.growthShare, 1) + " of the ending balance";
    $("res-fees").textContent = E.formatUSD(s.totalFees);
    $("res-fees-sub").textContent = "Expense ratio " + state.erPct.toFixed(2) + "% a year on the beginning balance";
    $("res-netrate").textContent = E.formatPct(proj.netRate, 2);
    $("res-netrate-sub").textContent = "After the expense ratio: " + (state.ratePct) + "% return minus fees";

    // limit note
    var note = $("calc-note");
    if (proj.contribYears === 0) {
      note.textContent = "No contribution years fall inside the growth period for this birth year.";
    } else if (state.projectLimits) {
      note.textContent = "Limits shown use your " + state.inflationPct.toFixed(1) + "% inflation assumption: the non-exempt annual limit is projected at " + E.formatUSD(proj.limitFirst) + " in " + proj.startYear + " and " + E.formatUSD(proj.limitLast) + " in " + proj.growthEndYear + "; the section 128 employer limit at " + E.formatUSD(proj.employerLimitFirst) + " in " + proj.startYear + ". Your family contribution rises with the projected limit each year (from " + E.formatUSD(proj.annualPersonal) + " in " + proj.startYear + " to " + E.formatUSD(proj.annualPersonalLast) + " in " + proj.growthEndYear + "). These are assumptions built on the statutory indexing formula (base year 2026, rounded down to the next $100); the IRS has not published the 2028 or later figures.";
    } else {
      note.textContent = "Limits used: $5,000 non-exempt annual limit and $2,500 section 128 employer limit in every growth year (the 2026\u20132027 statutory amounts, IRC 530A(c)(2) and 128(b)). Both are indexed after 2027 and rounded down to the next $100, but the 2028 figures have not been published, so the projection stays flat. Tick the box above to project them with your inflation assumption.";
    }

    if (state.erPct > 0.1) {
      $("er-warning").hidden = false;
      $("er-warning").textContent = "An expense ratio above 0.10% exceeds the statutory cap for eligible investments during the growth period (IRC 530A(b)(3)(A)(iii)). The projection still uses the rate you entered.";
    } else {
      $("er-warning").hidden = true;
    }

    renderMilestones(E.buildMilestones(proj));
    renderChart(proj);
    renderTable(proj);
    renderScenarios(scenarios, proj);
    renderPrint(proj, scenarios);
    saveState();
  }

  /* ---------------------------------------------------------------- render */

  function renderMilestones(ms) {
    var box = $("milestones");
    clear(box);
    for (var i = 0; i < ms.length; i++) {
      var it = el("div", "tl-item");
      it.appendChild(el("div", "tl-title", ms[i].title));
      it.appendChild(el("span", "tl-date", ms[i].date));
      it.appendChild(el("span", "tl-bal", ms[i].balance === null ? "\u2014" : E.formatUSD(ms[i].balance)));
      it.appendChild(el("span", "tl-detail", ms[i].detail));
      box.appendChild(it);
    }
  }

  function renderChart(proj) {
    var box = $("chart-bars");
    clear(box);
    var rows = proj.rows;
    var maxEnd = 0;
    for (var i = 0; i < rows.length; i++) if (rows[i].endBalance > maxEnd) maxEnd = rows[i].endBalance;
    if (maxEnd <= 0) maxEnd = 1;
    var msYears = {};
    msYears[proj.growthEndYear] = 1;
    msYears[proj.birthYear + 18] = 1;
    msYears[proj.endYear] = 1;
    for (var j = 0; j < rows.length; j++) {
      var r = rows[j];
      var row = el("div", "bar-row" + (msYears[r.year] ? " milestone" : ""));
      var lab = el("div", "bar-label");
      lab.appendChild(document.createTextNode(String(r.year)));
      lab.appendChild(el("span", "bl-age", " \u00b7 " + r.age));
      row.appendChild(lab);
      var track = el("div", "bar-track");
      track.setAttribute("aria-hidden", "true");
      addSeg(track, "seg-seed", r.cumSeed / maxEnd * 100);
      addSeg(track, "seg-personal", r.cumPersonal / maxEnd * 100);
      addSeg(track, "seg-employer", r.cumEmployer / maxEnd * 100);
      addSeg(track, "seg-growth", r.cumGrowth / maxEnd * 100);
      row.appendChild(track);
      row.appendChild(el("div", "bar-val", E.formatUSD(r.endBalance)));
      box.appendChild(row);
    }
    $("chart-caption").textContent = "Stacked bars show the ending balance of each calendar year from " + proj.startYear + " to " + proj.endYear + ": the $1,000 seed, family contributions, employer contributions and compound growth after fees, each as a share of the largest balance in the chart (" + E.formatUSD(maxEnd) + "). Years in bold include the end of the growth period (" + proj.growthEndYear + "), the first year of traditional IRA rules (" + (proj.birthYear + 18) + ") and the horizon (" + proj.endYear + ").";
  }

  function addSeg(track, cls, pct) {
    var seg = el("span", "bar-seg " + cls);
    seg.style.width = Math.max(0, pct).toFixed(3) + "%";
    track.appendChild(seg);
  }

  function renderTable(proj) {
    var body = $("year-table-body");
    clear(body);
    var rows = proj.rows;
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      var tr = el("tr");
      tr.setAttribute("data-year", String(r.year));
      tr.setAttribute("data-phase", r.phase);
      tr.appendChild(el("td", "", r.year));
      tr.appendChild(el("td", "num", r.age));
      tr.appendChild(el("td", "num m-hide", E.formatUSD(r.seed)));
      tr.appendChild(el("td", "num m-hide", E.formatUSD(r.personal)));
      tr.appendChild(el("td", "num m-hide", E.formatUSD(r.employer)));
      tr.appendChild(el("td", "num", E.formatUSD(r.growth)));
      tr.appendChild(el("td", "num m-hide", E.formatUSD(r.fees)));
      tr.appendChild(el("td", "num", E.formatUSD(r.endBalance)));
      tr.appendChild(el("td", "num", E.formatUSD(r.realEndBalance)));
      body.appendChild(tr);
    }
    $("table-caption").textContent = "All amounts are year-end balances in nominal dollars, except the last column, which restates the ending balance in 2026 dollars using " + proj.inflation.toFixed(3) + " inflation. Contribution amounts stop after " + proj.growthEndYear + " (end of the growth period).";
  }

  function renderScenarios(scenarios, proj) {
    var cards = $("scenario-cards");
    clear(cards);
    var bars = $("scenario-bars");
    clear(bars);
    var maxEnd = 0;
    for (var i = 0; i < scenarios.length; i++) if (scenarios[i].endBalance > maxEnd) maxEnd = scenarios[i].endBalance;
    if (maxEnd <= 0) maxEnd = 1;

    for (var j = 0; j < scenarios.length; j++) {
      var sc = scenarios[j];
      var card = el("div", "scn-card");
      card.setAttribute("data-scenario", sc.key);
      card.appendChild(el("div", "scn-name", sc.label));
      card.appendChild(el("div", "scn-note", sc.note));
      card.appendChild(el("span", "scn-end", E.formatUSD(sc.endBalance)));
      card.appendChild(el("span", "scn-real", E.formatUSD(sc.endRealBalance) + " in 2026 dollars"));
      var r1 = el("div", "scn-row");
      r1.appendChild(el("span", "", "Total contributed"));
      r1.appendChild(el("span", "", E.formatUSD(sc.totalContributions)));
      card.appendChild(r1);
      var r2 = el("div", "scn-row");
      r2.appendChild(el("span", "", "Investment growth"));
      r2.appendChild(el("span", "", E.formatUSD(sc.totalGrowth)));
      card.appendChild(r2);
      cards.appendChild(card);

      var row = el("div", "bar-row");
      row.appendChild(el("div", "bar-label", sc.short || sc.label));
      var track = el("div", "bar-track");
      track.setAttribute("aria-hidden", "true");
      var fill = el("span", "bar-fill");
      fill.style.width = Math.max(0, sc.endBalance / maxEnd * 100).toFixed(3) + "%";
      track.appendChild(fill);
      row.appendChild(track);
      row.appendChild(el("div", "bar-val", E.formatUSD(sc.endBalance)));
      bars.appendChild(row);
    }
    $("scenario-caption").textContent = "All four scenarios use the same assumptions as the calculator: birth year " + proj.birthYear + ", return " + (proj.annualReturn * 100).toFixed(2) + "%, expense ratio " + (proj.expenseRatio * 100).toFixed(2) + "%, inflation " + (proj.inflation * 100).toFixed(2) + "% and the same horizon (end of " + proj.endYear + "). Employer contributions are set to $0 in the comparison; they would count inside the same $5,000 annual limit.";
  }

  function renderPrint(proj, scenarios) {
    var box = $("print-summary");
    clear(box);
    box.appendChild(el("h1", "", "Trump Account ($1,000 + Growth) Calculator - summary"));
    box.appendChild(el("p", "ps-meta", "FreeToolBay estimate generated " + localTodayISO() + " from inputs entered in the browser. Basis: Federal Register T.D. 10062 (91 FR 87868, Dec 30, 2026) and IRS guidance; facts checked 2026-12-31."));
    box.appendChild(el("p", "ps-banner", "Not tax, legal, or financial advice \u2014 informational estimate based on Federal Register TD 10062 and IRS guidance."));

    var t1 = el("table");
    var r0 = el("tr");
    r0.appendChild(el("th", "", "Input"));
    r0.appendChild(el("th", "", "Value"));
    t1.appendChild(r0);
    var inp = [
      ["Birth year", String(proj.birthYear)],
      ["Government seed ($1,000 pilot contribution)", E.formatUSD(proj.seed)],
      ["Family contribution per growth year", E.formatUSD(proj.annualPersonal)],
      ["Section 128 employer contribution per growth year", E.formatUSD(proj.annualEmployer)],
      ["Assumed annual return", (proj.annualReturn * 100).toFixed(2) + "%"],
      ["Expense ratio (ER)", (proj.expenseRatio * 100).toFixed(2) + "%"],
      ["Inflation (for 2026 dollars)", (proj.inflation * 100).toFixed(2) + "%"],
      ["Horizon", proj.horizonAge === 59.5 ? "Age 59.5+ (end of " + proj.endYear + ")" : "Age " + proj.horizonAge + " (end of " + proj.endYear + ")"],
      ["Growth period", proj.startYear + " to Dec 31, " + proj.growthEndYear + " (" + proj.contribYears + " contribution years)"],
      ["Annual limit used", E.formatUSD(proj.limitFirst) + (proj.limitsIndexed ? " to " + E.formatUSD(proj.limitLast) + " (projected assumption)" : " (2026-2027 statutory amount; indexed after 2027)")]
    ];
    for (var i = 0; i < inp.length; i++) {
      var tr = el("tr");
      tr.appendChild(el("td", "", inp[i][0]));
      tr.appendChild(el("td", "", inp[i][1]));
      t1.appendChild(tr);
    }
    box.appendChild(el("h2", "", "Inputs"));
    box.appendChild(t1);

    var t2 = el("table");
    var h = el("tr");
    h.appendChild(el("th", "", "Result at the horizon"));
    h.appendChild(el("th", "num", "Nominal $"));
    h.appendChild(el("th", "num", "2026 $"));
    t2.appendChild(h);
    var s = proj.summary;
    var resRows = [
      ["Ending balance", E.formatUSD(s.endBalance), E.formatUSD(s.endRealBalance)],
      ["Total contributed (seed + family + employer)", E.formatUSD(s.totalContributions), "\u2014"],
      ["Investment growth after fees", E.formatUSD(s.totalGrowth), "\u2014"],
      ["Total fees paid", E.formatUSD(s.totalFees), "\u2014"],
      ["Net annual return after fees", E.formatPct(proj.netRate, 2), "\u2014"]
    ];
    for (var k = 0; k < resRows.length; k++) {
      var tr2 = el("tr");
      tr2.appendChild(el("td", "", resRows[k][0]));
      tr2.appendChild(el("td", "num", resRows[k][1]));
      tr2.appendChild(el("td", "num", resRows[k][2]));
      t2.appendChild(tr2);
    }
    box.appendChild(el("h2", "", "Results"));
    box.appendChild(t2);

    var t3 = el("table");
    var h3 = el("tr");
    h3.appendChild(el("th", "", "Scenario"));
    h3.appendChild(el("th", "num", "Annual"));
    h3.appendChild(el("th", "num", "Total contributed"));
    h3.appendChild(el("th", "num", "Ending balance"));
    t3.appendChild(h3);
    for (var m = 0; m < scenarios.length; m++) {
      var tr3 = el("tr");
      tr3.appendChild(el("td", "", scenarios[m].label));
      tr3.appendChild(el("td", "num", E.formatUSD(scenarios[m].annual)));
      tr3.appendChild(el("td", "num", E.formatUSD(scenarios[m].totalContributions)));
      tr3.appendChild(el("td", "num", E.formatUSD(scenarios[m].endBalance)));
      t3.appendChild(tr3);
    }
    box.appendChild(el("h2", "", "Scenario comparison"));
    box.appendChild(t3);

    box.appendChild(el("h2", "", "Key rules used"));
    var ul = el("ul");
    var facts = [
      "$1,000 pilot contribution (IRC 6434; 26 CFR 301.6434-1): child born 2025-2028, U.S. citizen, SSN, anticipated qualifying child under IRC 152(c), no prior processed pilot election. Election deadline: Dec 31 of the calendar year the child attains age 17. T.D. 10062 is effective March 1, 2027 and applies on or after January 1, 2026.",
      "Annual limit: $5,000 of non-exempt contributions per calendar year during the growth period (2026-2027; indexed after 2027, rounded down to $100). The $1,000 pilot contribution, qualified general contributions and qualified rollovers are exempt.",
      "Employer contributions under IRC 128: excluded from income up to $2,500 per employee per year (indexed after 2027) and counted inside the $5,000 limit.",
      "Growth period: from account establishment to December 31 of the year the child attains age 17. Invested only in eligible investments (index fund/ETF tracking the S&P 500 or another qualifying broad U.S. equity index, no leverage, annual fees no more than 0.10%).",
      "No distributions during the growth period except rollovers, an ABLE rollover at age 17, excess contributions and death. After the growth period, traditional IRA rules generally apply, including the 10% additional tax before age 59.5 unless an exception applies."
    ];
    for (var f = 0; f < facts.length; f++) ul.appendChild(el("li", "", facts[f]));
    box.appendChild(ul);

    box.appendChild(el("p", "ps-foot", "Sources: T.D. 10062, 91 FR 87868 (Dec 30, 2026); T.D. 10056, 91 FR 61705 (Sep 30, 2026); IRC 530A, 6434, 128; IRS, Instructions for Form 4547 (12/2025). This estimate is not tax, legal, or financial advice; verify with the IRS and a qualified adviser before acting."));
  }

  /* ------------------------------------------------------------- downloads */

  function downloadText(filename, text, mime) {
    var blob = new Blob([text], { type: mime });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.className = "no-print";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(function () { URL.revokeObjectURL(url); }, 3000);
    $("dl-status").textContent = "Saved " + filename + " (" + text.length.toLocaleString("en-US") + " characters).";
  }

  function exportProjectionCSV() {
    if (!lastProjection) return;
    downloadText("trump-account-projection-" + lastProjection.endYear + ".csv", E.toCSV(lastProjection), "text/csv;charset=utf-8");
  }

  function exportScenariosCSV() {
    if (!lastScenarios) return;
    downloadText("trump-account-scenarios.csv", E.scenariosToCSV(lastScenarios), "text/csv;charset=utf-8");
  }

  /* ----------------------------------------------------------------- events */

  function bindEvents() {
    $("birth-date").addEventListener("change", runEligibility);
    $("election-date").addEventListener("change", runEligibility);
    $("chk-citizen").addEventListener("change", runEligibility);
    $("chk-ssn").addEventListener("change", runEligibility);
    $("chk-qualifying").addEventListener("change", runEligibility);
    $("chk-prior").addEventListener("change", runEligibility);
    $("btn-check").addEventListener("click", runEligibility);
    $("ex-eligible").addEventListener("click", function () { setEligibilityExample("eligible"); });
    $("ex-born2024").addEventListener("click", function () { setEligibilityExample("born2024"); });
    $("ex-born2029").addEventListener("click", function () { setEligibilityExample("born2029"); });
    $("ex-expired").addEventListener("click", function () { setEligibilityExample("expired"); });

    $("birth-year").addEventListener("change", function () {
      state.birthYear = parseInt($("birth-year").value, 10) || 2026;
      if (state.birthYear < 2025 || state.birthYear > 2028) state.includeSeed = false;
      syncControls();
      recalc();
    });
    $("chk-seed").addEventListener("change", function () {
      state.includeSeed = $("chk-seed").checked;
      recalc();
    });
    $("personal").addEventListener("input", function () { setPersonal($("personal").value); });
    $("personal-range").addEventListener("input", function () { setPersonal($("personal-range").value); });
    $("employer").addEventListener("input", function () { setEmployer($("employer").value); });
    $("employer-range").addEventListener("input", function () { setEmployer($("employer-range").value); });

    var rateBtns = document.querySelectorAll(".seg-btn[data-rate]");
    for (var i = 0; i < rateBtns.length; i++) {
      rateBtns[i].addEventListener("click", function () {
        state.ratePct = parseFloat(this.getAttribute("data-rate"));
        syncControls();
        recalc();
      });
    }
    $("rate").addEventListener("input", function () { state.ratePct = Math.max(0, Math.min(15, Number($("rate").value) || 0)); syncControls(); recalc(); });
    $("rate-range").addEventListener("input", function () { state.ratePct = Number($("rate-range").value); syncControls(); recalc(); });

    $("er").addEventListener("input", function () { state.erPct = Math.max(0, Math.min(0.5, Number($("er").value) || 0)); syncControls(); recalc(); });
    $("er-range").addEventListener("input", function () { state.erPct = Number($("er-range").value); syncControls(); recalc(); });

    $("inflation").addEventListener("input", function () { state.inflationPct = Math.max(0, Math.min(5, Number($("inflation").value) || 0)); syncControls(); recalc(); });
    $("inflation-range").addEventListener("input", function () { state.inflationPct = Number($("inflation-range").value); syncControls(); recalc(); });

    $("horizon").addEventListener("change", function () {
      state.horizon = $("horizon").value;
      syncControls();
      recalc();
    });
    $("custom-age").addEventListener("input", function () {
      state.customAge = Math.max(18, Math.min(90, Math.round(Number($("custom-age").value) || 40)));
      recalc();
    });
    $("chk-project-limits").addEventListener("change", function () {
      state.projectLimits = $("chk-project-limits").checked;
      recalc();
    });

    $("btn-reset").addEventListener("click", function () {
      state = { birthYear: 2026, includeSeed: true, personal: 600, employer: 0, ratePct: 7, erPct: 0.05, inflationPct: 2.5, horizon: "18", customAge: 40, projectLimits: false };
      syncControls();
      recalc();
    });

    $("btn-csv-projection").addEventListener("click", exportProjectionCSV);
    $("btn-csv-scenarios").addEventListener("click", exportScenariosCSV);
    $("btn-print").addEventListener("click", function () { window.print(); });
  }

  /* ------------------------------------------------------------------- init */

  function init() {
    loadState();
    // eligibility defaults
    var savedElig = storageGet(ELIG_KEY);
    if (savedElig && E.isISODate(savedElig.birthDate)) {
      $("birth-date").value = savedElig.birthDate;
      $("chk-citizen").checked = !!savedElig.usCitizen;
      $("chk-ssn").checked = !!savedElig.ssnIssued;
      $("chk-qualifying").checked = !!savedElig.anticipatedQualifyingChild;
      $("chk-prior").checked = !!savedElig.priorPilotElectionProcessed;
    } else {
      $("birth-date").value = "2026-06-15";
      $("chk-citizen").checked = true;
      $("chk-ssn").checked = true;
      $("chk-qualifying").checked = true;
      $("chk-prior").checked = false;
    }
    $("election-date").value = localTodayISO();

    syncControls();
    bindEvents();
    runEligibility();
    recalc();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
