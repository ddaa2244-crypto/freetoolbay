/*!
 * FreeToolBay - LLMs.txt + Robots.txt AI Crawler Generator - engine v1.0.0
 * Pure functions only: no DOM, no network, no storage. UMD: window.FTBLlmsRobots / module.exports.
 *
 * References (fetched 2026-12-31, HTTP 200 - see sources/url_http_check.json):
 *   - llmstxt.org v2.1  : H1 (only required part), blockquote summary, optional "Base URL:" line,
 *                         then zero or more H2 sections each followed by a markdown file list
 *                         of [name](url) links with optional ": notes".
 *   - RFC 9309          : robots.txt group matching, case-insensitive product tokens, merging of
 *                         repeated groups, longest-match, Allow wins ties, empty Disallow = allow all,
 *                         Sitemap is a non-group record.
 *   - OpenAI / Anthropic / Perplexity bot documentation: the nine product tokens and their roles.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) { module.exports = factory(); }
  if (root) { root.FTBLlmsRobots = factory(); }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var VERSION = '1.0.0';
  var MAX_LINKS = 40;
  var MAX_SUMMARY_CHARS = 600;

  /* The 9 bots covered, grouped by the 3 roles used on screen. */
  var BOTS = [
    { id: 'oai-searchbot', token: 'OAI-SearchBot', role: 'search', owner: 'OpenAI', note: 'Surfaces and cites sites in OpenAI search results. OpenAI recommends allowing it.' },
    { id: 'perplexitybot', token: 'PerplexityBot', role: 'search', owner: 'Perplexity', note: 'Surfaces and links sites in Perplexity search results (not used for foundation-model training, per Perplexity).' },
    { id: 'claude-searchbot', token: 'Claude-SearchBot', role: 'search', owner: 'Anthropic', note: 'Improves search result quality for Claude users.' },
    { id: 'chatgpt-user', token: 'ChatGPT-User', role: 'user', owner: 'OpenAI', note: 'Fetch initiated by a person in ChatGPT. OpenAI notes robots.txt rules may not apply to user-initiated actions.' },
    { id: 'gptbot', token: 'GPTBot', role: 'training', owner: 'OpenAI', note: 'Collects web content that may be used for OpenAI model training.' },
    { id: 'claudebot', token: 'ClaudeBot', role: 'training', owner: 'Anthropic', note: 'Collects web content that may contribute to Anthropic model training.' },
    { id: 'google-extended', token: 'Google-Extended', role: 'training', owner: 'Google', note: 'Controls whether content is used for Gemini and Vertex AI generative training.' },
    { id: 'ccbot', token: 'CCBot', role: 'training', owner: 'Common Crawl', note: 'Common Crawl open web archive used by many model builders.' },
    { id: 'applebot-extended', token: 'Applebot-Extended', role: 'training', owner: 'Apple', note: 'Controls whether content is used to train Apple foundation models.' }
  ];

  var ROLES = [
    { id: 'search', label: 'Search', desc: 'Crawlers that build AI search results and cite pages.' },
    { id: 'user', label: 'User-requested', desc: 'Fetches a person triggers from inside an AI assistant.' },
    { id: 'training', label: 'Training', desc: 'Crawlers that collect content for model training.' }
  ];

  /* Each preset maps every bot to 'allow' or 'disallow'. */
  var PRESETS = [
    { id: 'search-friendly', name: 'Search-Friendly, Block Training', recommended: true,
      desc: 'Let AI search cite your pages; block training crawlers.',
      policy: { 'oai-searchbot': 'allow', 'perplexitybot': 'allow', 'claude-searchbot': 'allow', 'chatgpt-user': 'allow',
                'gptbot': 'disallow', 'claudebot': 'disallow', 'google-extended': 'disallow', 'ccbot': 'disallow', 'applebot-extended': 'disallow' } },
    { id: 'allow-all', name: 'Allow All AI', recommended: false,
      desc: 'Allow every listed bot, search and training alike.',
      policy: { 'oai-searchbot': 'allow', 'perplexitybot': 'allow', 'claude-searchbot': 'allow', 'chatgpt-user': 'allow',
                'gptbot': 'allow', 'claudebot': 'allow', 'google-extended': 'allow', 'ccbot': 'allow', 'applebot-extended': 'allow' } },
    { id: 'block-all', name: 'Block All AI', recommended: false,
      desc: 'Disallow every listed bot (search, user-requested and training).',
      policy: { 'oai-searchbot': 'disallow', 'perplexitybot': 'disallow', 'claude-searchbot': 'disallow', 'chatgpt-user': 'disallow',
                'gptbot': 'disallow', 'claudebot': 'disallow', 'google-extended': 'disallow', 'ccbot': 'disallow', 'applebot-extended': 'disallow' } }
  ];

  function findBot(id) {
    for (var i = 0; i < BOTS.length; i++) { if (BOTS[i].id === id) return BOTS[i]; }
    return null;
  }

  function defaultPolicy() { return JSON.parse(JSON.stringify(PRESETS[0].policy)); }

  function policyFromPreset(id) {
    for (var i = 0; i < PRESETS.length; i++) {
      if (PRESETS[i].id === id) return JSON.parse(JSON.stringify(PRESETS[i].policy));
    }
    return defaultPolicy();
  }

  function presetOfPolicy(policy) {
    for (var i = 0; i < PRESETS.length; i++) {
      var p = PRESETS[i].policy, same = true;
      for (var k = 0; k < BOTS.length; k++) {
        var id = BOTS[k].id;
        if ((policy && policy[id]) !== p[id]) { same = false; break; }
      }
      if (same) return PRESETS[i].id;
    }
    return 'custom';
  }

  function defaultSite() {
    return {
      name: 'Brightloom',
      url: 'https://brightloom.example',
      summary: 'Brightloom turns client conversations into searchable knowledge: a hosted knowledge base, an API and a citation-ready help centre for B2B software teams.',
      baseUrl: 'https://brightloom.example',
      sections: [
        { title: 'Docs', links: [
          { title: 'Getting started', url: 'https://brightloom.example/docs/start', note: 'Install, import a dataset and publish the first knowledge base in about 10 minutes.' },
          { title: 'API reference', url: 'https://brightloom.example/docs/api', note: 'REST endpoints, authentication and rate limits.' },
          { title: 'Authentication', url: 'https://brightloom.example/docs/auth', note: 'API keys, OAuth scopes and rotating credentials.' }
        ] },
        { title: 'Product', links: [
          { title: 'Pricing', url: 'https://brightloom.example/pricing', note: 'Plans from $0 to $49 per seat per month, billed yearly.' },
          { title: 'Changelog', url: 'https://brightloom.example/changelog', note: 'Weekly product releases and breaking changes.' }
        ] },
        { title: 'Optional', links: [
          { title: 'About', url: 'https://brightloom.example/about', note: 'Team, company facts and contact details.' },
          { title: 'Contact', url: 'https://brightloom.example/contact', note: 'Sales and support contact form.' }
        ] }
      ]
    };
  }

  function defaultExtrasText() {
    return { sitemaps: 'https://brightloom.example/sitemap.xml', disallow: '/admin/\n/private/', allow: '', applyToAll: true };
  }

  /* ------------------------------ helpers ------------------------------ */

  function isBlank(s) { return s == null || String(s).trim() === ''; }

  function trimStr(s) { return String(s == null ? '' : s).trim(); }

  function isValidHttpUrl(u) {
    var s = trimStr(u);
    if (!/^https?:\/\/[^\s\/?#]+[^\s]*$/i.test(s)) return false;
    // Reject spaces and obviously malformed hosts
    if (/\s/.test(s)) return false;
    var host = s.replace(/^https?:\/\//i, '').split(/[\/?#]/)[0];
    if (!host || host.indexOf('.') === -1) return false;
    if (/^\.|\.\.|\.$/.test(host)) return false;
    return true;
  }

  function normalizeUrl(u) {
    var s = trimStr(u);
    if (!s) return '';
    if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) s = 'https://' + s;
    return s;
  }

  function originOf(u) {
    var s = normalizeUrl(u);
    var m = /^(https?:\/\/[^\/?#]+)/i.exec(s);
    return m ? m[1] : '';
  }

  function countLinks(site) {
    var n = 0, secs = (site && site.sections) || [];
    for (var i = 0; i < secs.length; i++) n += ((secs[i] && secs[i].links) || []).length;
    return n;
  }

  function countSections(site) {
    var secs = (site && site.sections) || [];
    var n = 0;
    for (var i = 0; i < secs.length; i++) {
      if (!isBlank(secs[i].title) && ((secs[i].links || []).length > 0)) n++;
    }
    return n;
  }

  function cleanLine(s) {
    /* keep llms.txt list items on one line */
    return trimStr(s).replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ');
  }

  /* --------------------------- site validation --------------------------- */

  function validateSite(site) {
    var errors = [], warnings = [];
    var s = site || {};
    if (isBlank(s.name)) errors.push({ field: 'name', code: 'E_NAME', message: 'Site name is required: it becomes the H1 of llms.txt.' });
    var url = trimStr(s.url);
    if (!url) errors.push({ field: 'url', code: 'E_URL', message: 'Site URL is required (for example https://example.com).' });
    else if (!isValidHttpUrl(url)) errors.push({ field: 'url', code: 'E_URL', message: 'Site URL must be an absolute http(s) URL.' });
    else if (/^http:\/\//i.test(url)) warnings.push({ field: 'url', code: 'W_HTTP', message: 'Site URL uses http:// - use https:// for the public site.' });

    if (isBlank(s.summary)) warnings.push({ field: 'summary', code: 'W_SUMMARY', message: 'A one-line summary is empty: llms.txt loses its blockquote summary.' });
    else if (trimStr(s.summary).length > MAX_SUMMARY_CHARS) warnings.push({ field: 'summary', code: 'W_SUMMARY_LONG', message: 'Summary is longer than ' + MAX_SUMMARY_CHARS + ' characters; keep it to one short paragraph.' });
    if (!isBlank(s.summary) && /[\r\n]/.test(String(s.summary))) {
      warnings.push({ field: 'summary', code: 'W_SUMMARY_LINES', message: 'Summary line breaks were collapsed into one line.' });
    }

    var base = trimStr(s.baseUrl);
    if (base && !isValidHttpUrl(base)) errors.push({ field: 'baseUrl', code: 'E_BASE', message: 'Base URL must be an absolute http(s) URL.' });

    var secs = s.sections || [];
    var total = countLinks(s);
    if (total > MAX_LINKS) errors.push({ field: 'links', code: 'E_MAX_LINKS', message: 'Too many links: ' + total + ' (maximum ' + MAX_LINKS + ').' });
    var seen = {};
    for (var i = 0; i < secs.length; i++) {
      var sec = secs[i] || {};
      var links = sec.links || [];
      if (isBlank(sec.title)) {
        if (links.length > 0) errors.push({ field: 'sections.' + i + '.title', code: 'E_SEC_TITLE', message: 'Section ' + (i + 1) + ' needs a title (it becomes an H2).' });
      }
      if (sec.title && links.length === 0) warnings.push({ field: 'sections.' + i, code: 'W_SEC_EMPTY', message: 'Section "' + cleanLine(sec.title) + '" has no links and will be omitted from llms.txt.' });
      for (var j = 0; j < links.length; j++) {
        var l = links[j] || {};
        if (isBlank(l.url)) errors.push({ field: 'link.' + i + '.' + j, code: 'E_LINK_URL', message: 'Link ' + (j + 1) + ' in "' + cleanLine(sec.title || ('Section ' + (i + 1))) + '" has no URL.' });
        else if (!isValidHttpUrl(l.url)) errors.push({ field: 'link.' + i + '.' + j, code: 'E_LINK_URL', message: 'Link URL "' + trimStr(l.url) + '" must be an absolute http(s) URL.' });
        else if (/^http:\/\//i.test(trimStr(l.url))) warnings.push({ field: 'link.' + i + '.' + j, code: 'W_LINK_HTTP', message: 'Link "' + (cleanLine(l.title) || trimStr(l.url)) + '" uses http://.' });
        if (isBlank(l.title)) warnings.push({ field: 'link.' + i + '.' + j, code: 'W_LINK_TITLE', message: 'Link ' + (j + 1) + ' in "' + cleanLine(sec.title || ('Section ' + (i + 1))) + '" has no title; the URL will be used as the link text.' });
        if (/[\[\]\r\n]/.test(trimStr(l.title))) errors.push({ field: 'link.' + i + '.' + j, code: 'E_LINK_TITLE', message: 'Link title cannot contain [ or ] or line breaks: "' + trimStr(l.title) + '".' });
        var key = trimStr(l.url).replace(/\/+$/, '').toLowerCase();
        if (key) {
          if (seen[key]) warnings.push({ field: 'link.' + i + '.' + j, code: 'W_DUP_LINK', message: 'Duplicate link URL: ' + trimStr(l.url) });
          seen[key] = true;
        }
      }
    }
    return { errors: errors, warnings: warnings, linkCount: total, maxLinks: MAX_LINKS, sectionCount: secs.length };
  }

  /* ------------------------- llms.txt generation ------------------------- */

  function linkLine(l) {
    var title = cleanLine(l.title) || trimStr(l.url);
    var url = trimStr(l.url);
    var note = cleanLine(l.note);
    return '- [' + title + '](' + url + ')' + (note ? ': ' + note : '');
  }

  function buildLlmsTxt(site) {
    var v = validateSite(site);
    if (v.errors.length) return '';
    var s = site;
    var out = [];
    out.push('# ' + cleanLine(s.name));
    out.push('');
    if (!isBlank(s.summary)) { out.push('> ' + cleanLine(s.summary)); out.push(''); }
    var base = trimStr(s.baseUrl) || originOf(s.url);
    if (base) { out.push('Base URL: ' + base); out.push(''); }
    var secs = s.sections || [];
    for (var i = 0; i < secs.length; i++) {
      var sec = secs[i], links = sec.links || [];
      if (isBlank(sec.title) || links.length === 0) continue;
      out.push('## ' + cleanLine(sec.title));
      out.push('');
      for (var j = 0; j < links.length; j++) out.push(linkLine(links[j]));
      out.push('');
    }
    return out.join('\n').replace(/\n+$/, '') + '\n';
  }

  function buildLlmsFullTxt(site) {
    var v = validateSite(site);
    if (v.errors.length) return '';
    var s = site;
    var out = [];
    out.push('# ' + cleanLine(s.name));
    out.push('');
    if (!isBlank(s.summary)) { out.push('> ' + cleanLine(s.summary)); out.push(''); }
    var base = trimStr(s.baseUrl) || originOf(s.url);
    if (base) { out.push('Base URL: ' + base); out.push(''); }
    out.push('<!-- llms-full.txt: expanded variant. Each link becomes a subsection with its URL and note.');
    out.push('     Paste the full page text under each heading if you want to ship complete content. -->');
    out.push('');
    var secs = s.sections || [];
    for (var i = 0; i < secs.length; i++) {
      var sec = secs[i], links = sec.links || [];
      if (isBlank(sec.title) || links.length === 0) continue;
      out.push('## ' + cleanLine(sec.title));
      out.push('');
      for (var j = 0; j < links.length; j++) {
        var l = links[j];
        out.push('### ' + (cleanLine(l.title) || trimStr(l.url)));
        out.push('URL: ' + trimStr(l.url));
        out.push('');
        if (!isBlank(l.note)) { out.push(cleanLine(l.note)); out.push(''); }
      }
    }
    return out.join('\n').replace(/\n+$/, '') + '\n';
  }

  function llmsLint(site) {
    var v = validateSite(site);
    var out = [];
    var i;
    for (i = 0; i < v.errors.length; i++) out.push({ level: 'error', code: v.errors[i].code, message: v.errors[i].message });
    for (i = 0; i < v.warnings.length; i++) out.push({ level: 'warning', code: v.warnings[i].code, message: v.warnings[i].message });
    var txt = buildLlmsTxt(site);
    if (txt) {
      if (!/^# \S/m.test(txt)) out.push({ level: 'error', code: 'E_H1', message: 'llms.txt has no H1.' });
      if (!/^> \S/m.test(txt)) out.push({ level: 'warning', code: 'W_NO_QUOTE', message: 'llms.txt has no blockquote summary.' });
      if (!/^## \S/m.test(txt)) out.push({ level: 'warning', code: 'W_NO_H2', message: 'llms.txt has no H2 sections.' });
      var links = txt.match(/^- \[[^\]]+\]\([^)]+\)/gm) || [];
      if (links.length === 0) out.push({ level: 'warning', code: 'W_NO_LINKS', message: 'llms.txt has no markdown link list items.' });
      if (links.length > MAX_LINKS) out.push({ level: 'error', code: 'E_MAX_LINKS', message: 'llms.txt has more than ' + MAX_LINKS + ' links.' });
    }
    return out;
  }

  /* ------------------------- robots extras + output ------------------------- */

  function toLines(v) {
    if (Array.isArray(v)) return v.map(trimStr).filter(function (x) { return x !== ''; });
    return String(v == null ? '' : v).split(/\r?\n/).map(trimStr).filter(function (x) { return x !== ''; });
  }

  function normalizeExtras(extras) {
    var e = extras || {};
    return { sitemaps: toLines(e.sitemaps), disallow: toLines(e.disallow), allow: toLines(e.allow), applyToAll: e.applyToAll !== false };
  }

  function pathError(p) {
    if (p === '') return { code: 'W_EMPTY_PATH', level: 'warning', message: 'Empty value: an empty Disallow/Allow matches nothing (RFC 9309: no rule = allowed).' };
    if (/^https?:\/\//i.test(p)) return { code: 'E_PATH_URL', level: 'error', message: 'Use a path such as /admin/, not a full URL (' + p + ').' };
    if (p.charAt(0) !== '/') return { code: 'E_PATH_SLASH', level: 'error', message: 'Path "' + p + '" must start with /.' };
    if (/\s/.test(p)) return { code: 'E_PATH_SPACE', level: 'error', message: 'Path "' + p + '" contains a space.' };
    return null;
  }

  function validateExtras(extras) {
    var e = normalizeExtras(extras);
    var errors = [], warnings = [], i, seen;
    seen = {};
    for (i = 0; i < e.disallow.length; i++) {
      var d = e.disallow[i];
      var pe = pathError(d);
      if (pe) { (pe.level === 'error' ? errors : warnings).push({ field: 'disallow', code: pe.code, message: pe.message }); }
      var k = 'd:' + d;
      if (seen[k]) warnings.push({ field: 'disallow', code: 'W_DUP_PATH', message: 'Duplicate Disallow path: ' + d });
      seen[k] = true;
    }
    for (i = 0; i < e.allow.length; i++) {
      var a = e.allow[i];
      var pa = pathError(a);
      if (pa) { (pa.level === 'error' ? errors : warnings).push({ field: 'allow', code: pa.code, message: pa.message }); }
      var ka = 'a:' + a;
      if (seen[ka]) warnings.push({ field: 'allow', code: 'W_DUP_PATH', message: 'Duplicate Allow path: ' + a });
      seen[ka] = true;
    }
    seen = {};
    for (i = 0; i < e.sitemaps.length; i++) {
      var sm = e.sitemaps[i];
      if (!isValidHttpUrl(sm)) errors.push({ field: 'sitemaps', code: 'E_SITEMAP', message: 'Sitemap "' + sm + '" must be an absolute http(s) URL.' });
      else if (/^http:\/\//i.test(sm)) warnings.push({ field: 'sitemaps', code: 'W_SITEMAP_HTTP', message: 'Sitemap "' + sm + '" uses http://.' });
      var ks = sm.toLowerCase();
      if (seen[ks]) warnings.push({ field: 'sitemaps', code: 'W_DUP_SITEMAP', message: 'Duplicate Sitemap: ' + sm });
      seen[ks] = true;
    }
    return { errors: errors, warnings: warnings, normalized: e };
  }

  function roleOfToken(bot) { return bot.role; }

  function buildRobotsTxt(site, policy, extras) {
    var v = validateSite(site);
    var ve = validateExtras(extras);
    if (v.errors.length || ve.errors.length) return '';
    var e = ve.normalized;
    var presets = presetOfPolicy(policy);
    var presetName = presets === 'custom' ? 'Custom' : (function () { for (var p = 0; p < PRESETS.length; p++) if (PRESETS[p].id === presets) return PRESETS[p].name; return 'Custom'; })();
    var out = [];
    out.push('# robots.txt - AI crawler policy');
    out.push('# Generated with FreeToolBay LLMs.txt + Robots.txt AI Crawler Generator (v' + VERSION + ', staging preview build)');
    out.push('# Policy preset: ' + presetName);
    out.push('# RFC 9309: product tokens are case-insensitive; the most specific matching group wins; Allow wins a tie.');
    out.push('# Roles in this file:');
    out.push('#   Search   : OAI-SearchBot, PerplexityBot, Claude-SearchBot');
    out.push('#   User     : ChatGPT-User (a person triggers the fetch; robots.txt may not apply)');
    out.push('#   Training : GPTBot, ClaudeBot, Google-Extended, CCBot, Applebot-Extended');
    out.push('');
    for (var i = 0; i < BOTS.length; i++) {
      var b = BOTS[i];
      var decision = (policy && policy[b.id]) === 'allow' ? 'allow' : 'disallow';
      out.push('# ' + b.token + ' - ' + capital(ROLE_BY_ID[b.role]) + ' (' + b.owner + ')');
      out.push('User-agent: ' + b.token);
      if (decision === 'allow') out.push('Allow: /'); else out.push('Disallow: /');
      if (e.applyToAll) {
        for (var j = 0; j < e.disallow.length; j++) out.push('Disallow: ' + e.disallow[j]);
        for (var k = 0; k < e.allow.length; k++) out.push('Allow: ' + e.allow[k]);
      }
      out.push('');
    }
    out.push('# All other crawlers: allowed, except the paths below');
    out.push('User-agent: *');
    out.push('Allow: /');
    for (var m = 0; m < e.disallow.length; m++) out.push('Disallow: ' + e.disallow[m]);
    for (var n = 0; n < e.allow.length; n++) out.push('Allow: ' + e.allow[n]);
    out.push('');
    for (var q = 0; q < e.sitemaps.length; q++) out.push('Sitemap: ' + e.sitemaps[q]);
    if (e.sitemaps.length) out.push('');
    return out.join('\n').replace(/\n+$/, '') + '\n';
  }

  var ROLE_BY_ID = {};
  for (var r = 0; r < ROLES.length; r++) ROLE_BY_ID[ROLES[r].id] = ROLES[r].id;
  function capital(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

  /* --------------------------- RFC 9309 text check --------------------------- */

  var KNOWN_DIRECTIVES = { 'user-agent': 1, 'allow': 1, 'disallow': 1, 'sitemap': 1, 'crawl-delay': 1, 'host': 1 };

  function checkRobotsText(text) {
    var errors = [], warnings = [], groups = [], sitemaps = [];
    var raw = String(text == null ? '' : text).replace(/^\uFEFF/, '');
    var lines = raw.split(/\r\n|\r|\n/);
    var cur = null;
    var agentGroups = {};
    for (var i = 0; i < lines.length; i++) {
      var lineNo = i + 1;
      var line = lines[i];
      var hash = line.indexOf('#');
      if (hash !== -1) line = line.slice(0, hash);
      line = line.trim();
      if (!line) continue;
      var colon = line.indexOf(':');
      if (colon === -1) { errors.push({ line: lineNo, code: 'E_SYNTAX', message: 'Line ' + lineNo + ': expected "Directive: value".' }); continue; }
      var dir = line.slice(0, colon).trim().toLowerCase();
      var val = line.slice(colon + 1).trim();
      if (!KNOWN_DIRECTIVES[dir]) {
        warnings.push({ line: lineNo, code: 'W_UNKNOWN_DIRECTIVE', message: 'Line ' + lineNo + ': unknown directive "' + dir + '" (ignored by RFC 9309 parsers).' });
        continue;
      }
      if (dir === 'user-agent') {
        if (val === '') { warnings.push({ line: lineNo, code: 'W_EMPTY_AGENT', message: 'Line ' + lineNo + ': User-agent value is empty.' }); continue; }
        if (cur === null || cur.rules.length > 0) { cur = { agents: [], rules: [], line: lineNo }; groups.push(cur); }
        cur.agents.push(val);
        var lk = val.toLowerCase();
        if (agentGroups[lk]) warnings.push({ line: lineNo, code: 'W_DUP_AGENT', message: 'Line ' + lineNo + ': duplicate group for "' + val + '" - RFC 9309 merges repeated groups for the same token.' });
        (agentGroups[lk] = agentGroups[lk] || []).push(lineNo);
        continue;
      }
      if (dir === 'sitemap') {
        if (!isValidHttpUrl(val)) errors.push({ line: lineNo, code: 'E_SITEMAP', message: 'Line ' + lineNo + ': Sitemap must be an absolute http(s) URL.' });
        else sitemaps.push(val);
        continue;
      }
      if (dir === 'allow' || dir === 'disallow') {
        if (cur === null) { errors.push({ line: lineNo, code: 'E_NO_GROUP', message: 'Line ' + lineNo + ': rule appears before the first User-agent line (ignored by crawlers).' }); continue; }
        if (dir === 'disallow' && val === '') {
          warnings.push({ line: lineNo, code: 'W_EMPTY_DISALLOW', message: 'Line ' + lineNo + ': empty Disallow means allow everything (RFC 9309 - no rule matches).' });
        } else if (dir === 'allow' && val === '') {
          warnings.push({ line: lineNo, code: 'W_EMPTY_ALLOW', message: 'Line ' + lineNo + ': empty Allow has no effect.' });
        } else {
          var pe = pathError(val);
          if (pe) { (pe.level === 'error' ? errors : warnings).push({ line: lineNo, code: pe.code, message: 'Line ' + lineNo + ': ' + pe.message }); }
        }
        cur.rules.push({ type: dir, path: val, line: lineNo });
        continue;
      }
      if (dir === 'crawl-delay') {
        if (!/^\d+(\.\d+)?$/.test(val)) errors.push({ line: lineNo, code: 'E_CRAWL_DELAY', message: 'Line ' + lineNo + ': Crawl-delay must be a number.' });
        else warnings.push({ line: lineNo, code: 'W_NONSTANDARD', message: 'Line ' + lineNo + ': Crawl-delay is not part of RFC 9309 (supported by some crawlers only).' });
        if (cur) cur.rules.push({ type: dir, path: val, line: lineNo });
        continue;
      }
      if (dir === 'host') {
        warnings.push({ line: lineNo, code: 'W_NONSTANDARD', message: 'Line ' + lineNo + ': Host is a Yandex extension, not part of RFC 9309.' });
        continue;
      }
    }
    var allow = 0, disallow = 0, agents = 0;
    for (var g = 0; g < groups.length; g++) {
      agents += groups[g].agents.length;
      if (groups[g].rules.length === 0) {
        warnings.push({ line: groups[g].line, code: 'W_EMPTY_GROUP', message: 'Line ' + groups[g].line + ': group "' + groups[g].agents.join(', ') + '" has no rules.' });
      }
      for (var r2 = 0; r2 < groups[g].rules.length; r2++) {
        if (groups[g].rules[r2].type === 'allow') allow++;
        if (groups[g].rules[r2].type === 'disallow') disallow++;
      }
    }
    return { ok: errors.length === 0, errors: errors, warnings: warnings, groups: groups, sitemaps: sitemaps,
             stats: { groups: groups.length, agents: agents, allow: allow, disallow: disallow, sitemaps: sitemaps.length } };
  }

  /* ------------------------------ summary ------------------------------ */

  function policySummary(policy) {
    var res = { allow: 0, disallow: 0, byRole: { search: { allow: 0, disallow: 0 }, user: { allow: 0, disallow: 0 }, training: { allow: 0, disallow: 0 } } };
    for (var i = 0; i < BOTS.length; i++) {
      var b = BOTS[i], d = (policy && policy[b.id]) === 'allow' ? 'allow' : 'disallow';
      res[d]++;
      res.byRole[b.role][d]++;
    }
    return res;
  }

  function summary(site, policy, extras) {
    return {
      links: countLinks(site), maxLinks: MAX_LINKS, sections: countSections(site),
      preset: presetOfPolicy(policy), policy: policySummary(policy),
      extras: normalizeExtras(extras)
    };
  }

  /* Published 2026-12-31 - every source returned HTTP 200 (sources/url_http_check.json). */
  var SOURCES = [
    { id: 'openai_bots', name: 'OpenAI - Overview of OpenAI crawlers', url: 'https://developers.openai.com/api/docs/bots', use: 'OAI-SearchBot, ChatGPT-User, GPTBot' },
    { id: 'anthropic_crawl', name: 'Anthropic - Crawlers and your site', url: 'https://support.claude.com/en/articles/8896518-does-anthropic-crawl-data-from-the-web-and-how-can-site-owners-block-the-crawler', use: 'ClaudeBot, Claude-SearchBot' },
    { id: 'perplexity_crawlers', name: 'Perplexity - Perplexity crawlers', url: 'https://docs.perplexity.ai/docs/resources/perplexity-crawlers', use: 'PerplexityBot' },
    { id: 'google_extended', name: 'Google Search Central - Crawlers overview', url: 'https://developers.google.com/search/docs/crawling-indexing/overview-google-crawlers', use: 'Google-Extended' },
    { id: 'ccbot_commoncrawl', name: 'Common Crawl - CCBot', url: 'https://commoncrawl.org/ccbot', use: 'CCBot' },
    { id: 'applebot_extended', name: 'Apple - Applebot and Applebot-Extended', url: 'https://support.apple.com/en-us/119829', use: 'Applebot-Extended' },
    { id: 'llmstxt', name: 'llmstxt.org - The /llms.txt file (v2.1)', url: 'https://llmstxt.org/', use: 'llms.txt structure' },
    { id: 'rfc9309_txt', name: 'RFC 9309 - Robots Exclusion Protocol', url: 'https://www.rfc-editor.org/rfc/rfc9309.txt', use: 'robots.txt syntax and matching' },
    { id: 'rfc9309_info', name: 'RFC Editor - RFC 9309', url: 'https://www.rfc-editor.org/info/rfc9309/', use: 'citation link' }
  ];

  return {
    VERSION: VERSION, MAX_LINKS: MAX_LINKS, MAX_SUMMARY_CHARS: MAX_SUMMARY_CHARS,
    BOTS: BOTS, ROLES: ROLES, PRESETS: PRESETS, SOURCES: SOURCES,
    findBot: findBot, defaultPolicy: defaultPolicy, policyFromPreset: policyFromPreset, presetOfPolicy: presetOfPolicy,
    defaultSite: defaultSite, defaultExtrasText: defaultExtrasText,
    isValidHttpUrl: isValidHttpUrl, normalizeUrl: normalizeUrl, originOf: originOf,
    countLinks: countLinks, countSections: countSections,
    validateSite: validateSite, validateExtras: validateExtras, normalizeExtras: normalizeExtras,
    buildLlmsTxt: buildLlmsTxt, buildLlmsFullTxt: buildLlmsFullTxt, llmsLint: llmsLint,
    buildRobotsTxt: buildRobotsTxt, checkRobotsText: checkRobotsText,
    policySummary: policySummary, summary: summary
  };
});
