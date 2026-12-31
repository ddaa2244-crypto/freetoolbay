/*!
 * AI Citation Readiness Checker - pure analysis engine (v1.0.0)
 * FreeToolBay free tool. Client-side only: no DOM, no network, no storage.
 * UMD: Node (module.exports) and browser (window.FTBCitationChecker).
 *
 * Scoring model: 8 checks, weights sum to 100.
 *   1 robots.txt AI bots ........ 16
 *   2 /llms.txt + /llms-full ... 14
 *   3 JSON-LD structured data ... 14
 *   4 server-rendered h1 + words  12
 *   5 citable price / number facts 12
 *   6 question-form Q&A >= 3 ...... 12
 *   7 hreflang annotations ........ 10
 *   8 comparison / alternative links 10
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.FTBCitationChecker = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var VERSION = '1.0.0';

  var WEIGHTS = {
    robots: 16,
    llms: 14,
    jsonld: 14,
    render: 12,
    facts: 12,
    qa: 12,
    hreflang: 10,
    links: 10
  };

  var ITEM_ORDER = ['robots', 'llms', 'jsonld', 'render', 'facts', 'qa', 'hreflang', 'links'];

  var ITEM_TITLES = {
    robots: 'robots.txt - AI search and training crawler rules',
    llms: '/llms.txt and /llms-full.txt presence and quality',
    jsonld: 'JSON-LD structured data (Organization, SoftwareApplication/Product, FAQPage)',
    render: 'Server-rendered <h1> and visible words in raw HTML (>= 65)',
    facts: 'Citable price and number facts (>= 1)',
    qa: 'Question-form Q&A headings (>= 3)',
    hreflang: 'hreflang language annotations',
    links: 'Comparison / alternatives page links (>= 1)'
  };

  /* The six crawlers this v1 audits. Weights add up to 16. */
  var BOTS = [
    { name: 'OAI-SearchBot', owner: 'OpenAI', role: 'search', weight: 4,
      purpose: 'Surfaces and links sites in ChatGPT search results (citation index).',
      robotsNote: 'Governed by robots.txt. OpenAI recommends allowing it to appear in search results.',
      source: 'https://platform.openai.com/docs/bots' },
    { name: 'ChatGPT-User', owner: 'OpenAI', role: 'user', weight: 2,
      purpose: 'Fetches a page when a ChatGPT user asks about it or opens a link.',
      robotsNote: 'User-triggered: OpenAI states robots.txt rules may not apply. An explicit Disallow still signals a block.',
      source: 'https://platform.openai.com/docs/bots' },
    { name: 'GPTBot', owner: 'OpenAI', role: 'training', weight: 1.5,
      purpose: 'Crawls public pages for model training.',
      robotsNote: 'Governed by robots.txt. Blocking it is a valid policy and does not remove search eligibility.',
      source: 'https://platform.openai.com/docs/bots' },
    { name: 'Claude-SearchBot', owner: 'Anthropic', role: 'search', weight: 3.5,
      purpose: 'Navigates the web to improve search result quality for Claude users.',
      robotsNote: 'Honours robots.txt. A group naming Claude-SearchBot overrides the * group.',
      source: 'https://support.claude.com/en/articles/8896518' },
    { name: 'ClaudeBot', owner: 'Anthropic', role: 'training', weight: 1.5,
      purpose: 'Collects web content that may be used for model training.',
      robotsNote: 'Honours robots.txt. Blocking it is a valid policy and does not affect Claude-SearchBot.',
      source: 'https://support.claude.com/en/articles/8896518' },
    { name: 'PerplexityBot', owner: 'Perplexity', role: 'search', weight: 3.5,
      purpose: 'Surfaces and links sites in Perplexity search results (not used for foundation-model training).',
      robotsNote: 'Perplexity recommends allowing it in robots.txt to appear in search results.',
      source: 'https://docs.perplexity.ai/guides/bots' }
  ];

  var GRADE_BANDS = [
    { key: 'ready', label: 'Ready', min: 85, max: 100,
      summary: 'AI answer engines can find, read and quote this page. Keep the rules and content fresh.' },
    { key: 'needs-fixes', label: 'Needs Fixes', min: 60, max: 84,
      summary: 'The basics are in place. Work through the High and Medium items to become reliably citable.' },
    { key: 'at-risk', label: 'At Risk', min: 35, max: 59,
      summary: 'Several structural gaps stop AI engines from quoting this page. Start with the High priority fixes.' },
    { key: 'blocked', label: 'Blocked', min: 0, max: 34,
      summary: 'Crawlers are blocked or the page has almost nothing machine-readable. Fix the High items first.' }
  ];

  var BOT_PRIORITY_RANK = { search: 0, user: 1, training: 2 };

  /* ------------------------------------------------------------------ */
  /* Small helpers                                                        */
  /* ------------------------------------------------------------------ */

  function round1(n) { return Math.round(n * 10) / 10; }
  function roundHalf(n) { return Math.round(n * 2) / 2; }

  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  var NAMED_ENTITIES = {
    amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '-', mdash: '-',
    hellip: '...', copy: '(c)', reg: '(R)', trade: '(TM)', rsquo: "'", lsquo: "'",
    rdquo: '"', ldquo: '"', middot: '-', bull: '-', deg: ' deg', euro: 'EUR', pound: 'GBP',
    yen: 'JPY', times: 'x', laquo: '"', raquo: '"', sect: 'S', para: 'P'
  };

  function decodeEntities(s) {
    return String(s == null ? '' : s).replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, function (m, body) {
      if (body.charAt(0) === '#') {
        var code = body.charAt(1) === 'x' || body.charAt(1) === 'X'
          ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
        if (!isFinite(code) || code <= 0 || code > 0x10ffff) return m;
        try { return String.fromCodePoint(code); } catch (e) { return m; }
      }
      var lo = body.toLowerCase();
      return Object.prototype.hasOwnProperty.call(NAMED_ENTITIES, lo) ? NAMED_ENTITIES[lo] : m;
    });
  }

  function collapse(s) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); }

  function stripTags(s) { return decodeEntities(String(s == null ? '' : s).replace(/<[^>]*>/g, ' ')); }

  /* ------------------------------------------------------------------ */
  /* URL                                                                  */
  /* ------------------------------------------------------------------ */

  function normalizeUrl(input) {
    var raw = String(input == null ? '' : input).trim();
    if (!raw) return { ok: false, error: 'Enter a page URL such as https://example.com' };
    if (/\s/.test(raw)) return { ok: false, error: 'A URL cannot contain spaces' };
    var s = raw;
    if (!/^https?:\/\//i.test(s)) {
      if (/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) return { ok: false, error: 'Only http:// and https:// URLs are supported' };
      s = 'https://' + s;
    }
    var u;
    try { u = new URL(s); } catch (e) { return { ok: false, error: 'That does not look like a valid URL' }; }
    if (!u.hostname) return { ok: false, error: 'Missing host name' };
    if (u.hostname !== 'localhost' && u.hostname.indexOf('.') < 0) {
      return { ok: false, error: 'Enter a full domain, for example example.com' };
    }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return { ok: false, error: 'Only http:// and https:// URLs are supported' };
    var host = u.hostname.toLowerCase();
    var pathname = u.pathname || '/';
    var href = u.origin + pathname + (u.search || '') + (u.hash || '');
    return {
      ok: true,
      url: href,
      origin: u.origin,
      host: host,
      hostNoWww: host.replace(/^www\./, ''),
      domain: host.replace(/^www\./, ''),
      protocol: u.protocol,
      path: pathname + (u.search || ''),
      isHttps: u.protocol === 'https:'
    };
  }

  /* ------------------------------------------------------------------ */
  /* robots.txt (RFC 9309)                                                */
  /* ------------------------------------------------------------------ */

  function agentToken(a) {
    var t = String(a == null ? '' : a).trim();
    var slash = t.indexOf('/');
    if (slash > 0) t = t.slice(0, slash);
    return t.trim().toLowerCase();
  }

  function parseRobots(text) {
    var src = String(text == null ? '' : text);
    if (src.charCodeAt(0) === 0xfeff) src = src.slice(1);
    var lines = src.split(/\r\n|\r|\n/);
    var groups = [];
    var sitemaps = [];
    var errors = [];
    var notes = [];
    var cur = null;
    var seenRules = false;
    var totalRules = 0;
    var bytes = src.length;

    for (var i = 0; i < lines.length; i++) {
      var lineNo = i + 1;
      var line = lines[i];
      var hash = line.indexOf('#');
      if (hash >= 0) line = line.slice(0, hash);
      line = line.trim();
      if (!line) continue;
      var colon = line.indexOf(':');
      if (colon < 0) { errors.push('Line ' + lineNo + ': missing ":" - ignored'); continue; }
      var key = line.slice(0, colon).trim().toLowerCase().replace(/\s+/g, '-');
      var value = line.slice(colon + 1).trim();

      if (key === 'user-agent' || key === 'useragent' || key === 'user-agent:') {
        if (!value) { errors.push('Line ' + lineNo + ': empty User-agent - ignored'); continue; }
        if (cur === null || seenRules) {
          cur = { agents: [], rules: [], crawlDelay: null, startsLine: lineNo };
          groups.push(cur);
          seenRules = false;
        }
        cur.agents.push(value);
      } else if (key === 'allow' || key === 'disallow') {
        if (cur === null) { errors.push('Line ' + lineNo + ': ' + key + ' before any User-agent - ignored (RFC 9309 2.2.2)'); continue; }
        seenRules = true;
        if (value === '') {
          /* An empty Disallow means: allow everything for this group. Keep a marker for the report. */
          cur.rules.push({ type: key, path: '', empty: true, line: lineNo });
          continue;
        }
        cur.rules.push({ type: key, path: value, empty: false, line: lineNo });
        totalRules++;
      } else if (key === 'crawl-delay') {
        if (cur !== null) cur.crawlDelay = value;
        notes.push('Line ' + lineNo + ': Crawl-delay is a non-standard extension (Anthropic supports it).');
      } else if (key === 'sitemap') {
        if (value) sitemaps.push(value);
      } else {
        notes.push('Line ' + lineNo + ': unknown directive "' + key + '" ignored (does not end the group).');
      }
    }

    var groupList = groups.map(function (g) {
      return {
        agents: g.agents.slice(),
        rules: g.rules.slice(),
        crawlDelay: g.crawlDelay,
        startsLine: g.startsLine
      };
    });

    return {
      text: src,
      groups: groupList,
      sitemaps: sitemaps,
      errors: errors,
      notes: notes,
      totalRules: totalRules,
      bytes: bytes,
      groupCount: groupList.length,
      isEmpty: src.trim() === ''
    };
  }

  function normalizePercent(s) {
    return String(s == null ? '' : s).replace(/%([0-9a-fA-F]{2})/g, function (m, h) {
      var code = parseInt(h, 16);
      var ch = String.fromCharCode(code);
      if (/[A-Za-z0-9\-._~]/.test(ch)) return ch;
      return '%' + h.toUpperCase();
    });
  }

  function escapeRegexChar(c) { return c.replace(/[.+?^${}()|[\]\\]/g, '\\$&'); }

  function ruleMatches(path, pattern) {
    var p = String(pattern == null ? '' : pattern).trim();
    if (p === '') return false;
    var target = normalizePercent(path || '/');
    if (p.charAt(0) !== '/' && p.charAt(0) !== '*') p = '/' + p;
    var anchorEnd = false;
    if (p.slice(-1) === '$') { anchorEnd = true; p = p.slice(0, -1); }
    var norm = normalizePercent(p);
    var parts = norm.split('*').map(escapeRegexChar);
    var re;
    try { re = new RegExp('^' + parts.join('.*') + (anchorEnd ? '$' : '')); }
    catch (e) { return false; }
    return re.test(target);
  }

  function patternLength(pattern) {
    var p = String(pattern == null ? '' : pattern).trim();
    if (p.slice(-1) === '$') p = p.slice(0, -1);
    return p.length;
  }

  /* Chooses the group(s) for a bot: exact product-token matches win over "*"; all matching groups merge. */
  function selectGroups(parsed, botName) {
    var want = agentToken(botName);
    var exact = [];
    var wild = [];
    var groups = (parsed && parsed.groups) || [];
    for (var i = 0; i < groups.length; i++) {
      var g = groups[i];
      var isExact = false;
      var isWild = false;
      for (var j = 0; j < g.agents.length; j++) {
        var tok = agentToken(g.agents[j]);
        if (tok === '*') isWild = true;
        else if (tok === want) isExact = true;
      }
      if (isExact) exact.push(g);
      else if (isWild) wild.push(g);
    }
    if (exact.length) return { matched: 'exact', groups: exact, agent: botName };
    if (wild.length) return { matched: 'wildcard', groups: wild, agent: '*' };
    return { matched: 'none', groups: [], agent: null };
  }

  function evaluateBot(parsed, botName, path) {
    var target = path || '/';
    var sel = selectGroups(parsed, botName);
    var out = {
      bot: botName,
      path: target,
      allowed: true,
      matched: sel.matched,
      groupAgent: sel.agent,
      rule: null,
      rulesConsidered: 0,
      declared: sel.matched !== 'none'
    };
    if (!sel.groups.length) return out;
    var rules = [];
    for (var i = 0; i < sel.groups.length; i++) {
      var gr = sel.groups[i].rules;
      for (var j = 0; j < gr.length; j++) rules.push(gr[j]);
    }
    out.rulesConsidered = rules.length;
    if (target.toLowerCase() === '/robots.txt') { out.implicitlyAllowed = true; return out; }
    var best = null;
    for (var k = 0; k < rules.length; k++) {
      var r = rules[k];
      if (r.empty) continue;
      if (!ruleMatches(target, r.path)) continue;
      var len = patternLength(r.path);
      if (!best || len > best.len || (len === best.len && r.type === 'allow' && best.rule.type !== 'allow')) {
        best = { rule: r, len: len };
      }
    }
    if (best) {
      out.rule = { type: best.rule.type, path: best.rule.path, line: best.rule.line };
      out.allowed = best.rule.type === 'allow';
    }
    return out;
  }

  /* ------------------------------------------------------------------ */
  /* HTML helpers                                                         */
  /* ------------------------------------------------------------------ */

  function stripNoise(html) {
    return String(html == null ? '' : html)
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, ' ')
      .replace(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi, ' ')
      .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript\s*>/gi, ' ')
      .replace(/<template\b[^>]*>[\s\S]*?<\/template\s*>/gi, ' ')
      .replace(/<svg\b[^>]*>[\s\S]*?<\/svg\s*>/gi, ' ');
  }

  function visibleText(html) {
    return collapse(stripTags(stripNoise(html)));
  }

  function countWords(text) {
    var s = String(text == null ? '' : text);
    var latin = s.match(/[A-Za-z0-9\u00C0-\u024F\u0400-\u04FF]+(?:['\u2019-][A-Za-z0-9\u00C0-\u024F\u0400-\u04FF]+)*/g);
    var cjk = s.match(/[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af]/g);
    return (latin ? latin.length : 0) + (cjk ? cjk.length : 0);
  }

  function extractTitle(html) {
    var m = /<title\b[^>]*>([\s\S]*?)<\/title\s*>/i.exec(html || '');
    return m ? collapse(decodeEntities(stripTags(m[1]))) : '';
  }

  function extractMetaDescription(html) {
    var tags = (html || '').match(/<meta\b[^>]*>/gi) || [];
    for (var i = 0; i < tags.length; i++) {
      var t = tags[i];
      if (/name\s*=\s*["']?description["']?/i.test(t)) {
        var c = /content\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(t);
        if (c) return collapse(decodeEntities(c[1] != null ? c[1] : c[2]));
      }
    }
    return '';
  }

  function extractH1(html) {
    var m = /<h1\b[^>]*>([\s\S]*?)<\/h1\s*>/i.exec(stripNoise(html || ''));
    if (!m) return '';
    return collapse(decodeEntities(stripTags(m[1])));
  }

  function extractHeadings(html) {
    var out = [];
    var re = /<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1\s*>/gi;
    var m;
    var src = stripNoise(html || '');
    while ((m = re.exec(src))) {
      out.push({ level: parseInt(m[1], 10), text: collapse(decodeEntities(stripTags(m[2]))) });
    }
    return out;
  }

  function extractTagTexts(html, tag) {
    var out = [];
    var re = new RegExp('<' + tag + '\\b[^>]*>([\\s\\S]*?)<\\/' + tag + '\\s*>', 'gi');
    var m;
    var src = stripNoise(html || '');
    while ((m = re.exec(src))) {
      out.push(collapse(decodeEntities(stripTags(m[1]))));
    }
    return out;
  }

  function parseAttributes(tag) {
    var attrs = {};
    var re = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g;
    var m;
    while ((m = re.exec(tag))) {
      var key = m[1].toLowerCase();
      var val = m[2] != null ? m[2] : (m[3] != null ? m[3] : m[4]);
      if (!Object.prototype.hasOwnProperty.call(attrs, key)) attrs[key] = decodeEntities(val);
    }
    return attrs;
  }

  function isQuestionText(t) {
    var s = collapse(t);
    if (!s) return false;
    return /\?\s*$/.test(s) && s.replace(/\?/g, '').trim().length > 1;
  }

  function normKey(s) {
    return collapse(s).toLowerCase().replace(/\s*\?\s*$/, '').replace(/[\s\u00a0]+/g, ' ');
  }

  /* ------------------------------------------------------------------ */
  /* JSON-LD                                                              */
  /* ------------------------------------------------------------------ */

  function stripJsonNoise(raw) {
    var s = String(raw == null ? '' : raw).trim();
    s = s.replace(/^<!--/, '').replace(/-->$/, '').trim();
    s = s.replace(/^\/\*\s*<!\[CDATA\[\s*\*\//, '').replace(/\/\*\s*\]\]>\s*\*\//, '').trim();
    s = s.replace(/^<!\[CDATA\[/, '').replace(/\]\]>$/, '').trim();
    return s;
  }

  function collectTypes(node, types, typeNodes, depth) {
    if (node == null || depth > 12) return;
    if (Array.isArray(node)) {
      for (var i = 0; i < node.length; i++) collectTypes(node[i], types, typeNodes, depth + 1);
      return;
    }
    if (typeof node !== 'object') return;
    if (node['@type'] != null) {
      var t = node['@type'];
      var list = Array.isArray(t) ? t : [t];
      for (var j = 0; j < list.length; j++) {
        var name = String(list[j]).replace(/^https?:\/\/schema\.org\//i, '').replace(/^schema:/i, '');
        if (types.indexOf(name) < 0) types.push(name);
        typeNodes.push({ type: name, node: node });
      }
    }
    var keys = Object.keys(node);
    for (var k = 0; k < keys.length; k++) {
      if (keys[k] === '@type') continue;
      collectTypes(node[keys[k]], types, typeNodes, depth + 1);
    }
  }

  function collectQuestions(node, out, depth) {
    if (node == null || depth > 12) return;
    if (Array.isArray(node)) {
      for (var i = 0; i < node.length; i++) collectQuestions(node[i], out, depth + 1);
      return;
    }
    if (typeof node !== 'object') return;
    var t = node['@type'];
    var tl = Array.isArray(t) ? t.map(String) : [String(t || '')];
    var isQ = tl.some(function (x) { return x.replace(/^https?:\/\/schema\.org\//i, '') === 'Question'; });
    if (isQ && typeof node.name === 'string' && node.name.trim()) out.push(collapse(node.name));
    var keys = Object.keys(node);
    for (var k = 0; k < keys.length; k++) collectQuestions(node[keys[k]], out, depth + 1);
  }

  function extractJsonLd(html) {
    var blocks = [];
    var re = /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi;
    var m;
    while ((m = re.exec(html || ''))) {
      var attrs = parseAttributes(m[1] || '');
      var type = String(attrs.type || '').toLowerCase().split(';')[0].trim();
      if (type !== 'application/ld+json') continue;
      blocks.push({ raw: m[2], attrs: attrs });
    }
    var types = [];
    var typeNodes = [];
    var questions = [];
    var errors = [];
    var parsedBlocks = [];
    for (var i = 0; i < blocks.length; i++) {
      var clean = stripJsonNoise(blocks[i].raw);
      if (!clean) { errors.push({ block: i + 1, message: 'Empty JSON-LD script block' }); continue; }
      var obj;
      try { obj = JSON.parse(clean); }
      catch (e) {
        errors.push({ block: i + 1, message: String(e && e.message ? e.message : e), snippet: collapse(clean).slice(0, 120) });
        continue;
      }
      parsedBlocks.push(obj);
      collectTypes(obj, types, typeNodes, 0);
      collectQuestions(obj, questions, 0);
    }
    var faqNodes = typeNodes.filter(function (n) { return n.type === 'FAQPage'; });
    return {
      blockCount: blocks.length,
      validBlocks: parsedBlocks.length,
      errors: errors,
      types: types,
      nodes: parsedBlocks,
      faqPageCount: faqNodes.length,
      questions: questions
    };
  }

  /* ------------------------------------------------------------------ */
  /* hreflang                                                             */
  /* ------------------------------------------------------------------ */

  var HREFLANG_RE = /^(x-default|[a-z]{2,3}(-[a-z]{4})?(-(?:[a-z]{2}|\d{3}))?)$/;

  function extractHreflang(html, pageUrl) {
    var links = [];
    var tagRe = /<link\b[^>]*>/gi;
    var m;
    while ((m = tagRe.exec(html || ''))) {
      var tag = m[0];
      var attrs = parseAttributes(tag);
      var rel = String(attrs.rel || '').toLowerCase().split(/\s+/);
      if (rel.indexOf('alternate') < 0) continue;
      if (attrs.hreflang == null) continue;
      links.push({
        hreflang: collapse(attrs.hreflang),
        href: attrs.href == null ? '' : String(attrs.href).trim(),
        hasHref: attrs.href != null
      });
    }
    var codes = [];
    var invalid = [];
    var relativeHrefs = [];
    var seenCode = {};
    var dupCodes = [];
    var dupPairs = {};
    var pageNorm = '';
    if (pageUrl) {
      var u = normalizeUrl(pageUrl);
      if (u.ok) pageNorm = normUrlForCompare(u.url);
    }
    var selfRef = false;
    for (var i = 0; i < links.length; i++) {
      var l = links[i];
      var code = l.hreflang.toLowerCase();
      if (!HREFLANG_RE.test(code)) invalid.push(l.hreflang);
      if (seenCode[code]) { if (dupCodes.indexOf(code) < 0) dupCodes.push(code); }
      seenCode[code] = true;
      if (l.hasHref && !/^https?:\/\//i.test(l.href)) relativeHrefs.push(l.href);
      var pairKey = code + '|' + l.href;
      if (dupPairs[pairKey]) { if (dupCodes.indexOf(code) < 0) dupCodes.push(code); }
      dupPairs[pairKey] = true;
      if (pageNorm && l.href && normUrlForCompare(resolveHref(l.href, pageUrl)) === pageNorm) selfRef = true;
    }
    var distinct = [];
    for (var j = 0; j < links.length; j++) {
      var c = links[j].hreflang.toLowerCase();
      if (distinct.indexOf(c) < 0) distinct.push(c);
    }
    var hasXDefault = distinct.indexOf('x-default') >= 0;
    var langCodes = distinct.filter(function (c) { return c !== 'x-default'; });
    return {
      links: links,
      codes: distinct,
      langCodes: langCodes,
      hasXDefault: hasXDefault,
      invalid: invalid,
      duplicates: dupCodes,
      relativeHrefs: relativeHrefs,
      selfReferencing: pageNorm ? selfRef : null,
      pageUrlChecked: pageNorm || null
    };
  }

  function resolveHref(href, base) {
    try { return new URL(href, base).href; } catch (e) { return href; }
  }

  function normUrlForCompare(u) {
    try {
      var x = new URL(u);
      var p = x.pathname.replace(/\/+$/, '') || '/';
      return (x.hostname.toLowerCase().replace(/^www\./, '')) + p;
    } catch (e) { return String(u || ''); }
  }

  /* ------------------------------------------------------------------ */
  /* Links (comparison / alternatives)                                    */
  /* ------------------------------------------------------------------ */

  var LINK_PATTERNS = [
    { key: 'vs', re: /(?:^|[^a-z0-9])(vs\.?|versus)(?:[^a-z0-9]|$)/i, label: 'vs / versus' },
    { key: 'compare', re: /compar(?:e|ed|ing|ison|isons)/i, label: 'compare / comparison' },
    { key: 'alternative', re: /alternatives?/i, label: 'alternative / alternatives' },
    { key: 'pricing-comparison', re: /pricing[-_ ]comparison/i, label: 'pricing-comparison' }
  ];

  function extractAnchors(html) {
    var out = [];
    var re = /<a\b[^>]*>([\s\S]*?)<\/a\s*>/gi;
    var m;
    while ((m = re.exec(html || ''))) {
      var open = /<a\b[^>]*>/i.exec(m[0]);
      var attrs = parseAttributes(open ? open[0] : '');
      if (!attrs.href) continue;
      var href = String(attrs.href).trim();
      if (!href || /^(javascript:|mailto:|tel:|#)/i.test(href)) continue;
      out.push({ href: href, text: collapse(decodeEntities(stripTags(m[1]))) });
    }
    return out;
  }

  function extractComparisonLinks(html) {
    var anchors = extractAnchors(html);
    var matches = [];
    for (var i = 0; i < anchors.length; i++) {
      var a = anchors[i];
      var hay = (a.href + ' ' + a.text).toLowerCase();
      var hit = [];
      for (var j = 0; j < LINK_PATTERNS.length; j++) {
        if (LINK_PATTERNS[j].re.test(hay)) hit.push(LINK_PATTERNS[j].key);
      }
      if (hit.length) matches.push({ href: a.href, text: a.text, matched: hit });
    }
    var uniq = [];
    var seen = {};
    for (var k = 0; k < matches.length; k++) {
      var key = matches[k].href + '|' + matches[k].text;
      if (seen[key]) continue;
      seen[key] = true;
      uniq.push(matches[k]);
    }
    return { total: uniq.length, matches: uniq, anchorCount: anchors.length };
  }

  /* ------------------------------------------------------------------ */
  /* Facts (prices, percentages, numeric units)                           */
  /* ------------------------------------------------------------------ */

  var FACT_PATTERNS = {
    price: [
      /(?:[$\u20ac\u00a3\u00a5\u20a9]\s?\d[\d,.]*(?:\s?(?:k|m|bn))?)/g,
      /\b(?:USD|EUR|GBP|JPY|KRW|CAD|AUD|CHF|INR)\s?\d[\d,.]*/g,
      /\b\d[\d,.]*\s?(?:USD|EUR|GBP|JPY|KRW|CAD|AUD|CHF|INR)\b/g
    ],
    percent: [
      /\b\d{1,3}(?:\.\d+)?\s?%/g
    ],
    unit: [
      /\b\d[\d,.]*\s?(?:GB|TB|MB|KB|ms|seconds?|secs?|minutes?|mins?|hours?|hrs?|days?|weeks?|months?|years?|users?|customers?|countries|languages?|integrations?|seats?|stars?|reviews?|ratings?)\b/gi,
      /\b\d+(?:\.\d+)?\s?\/\s?\d+(?:\.\d+)?\b/g,
      /\b\d+(?:\.\d+)?\s?x\b/gi
    ]
  };

  function findFacts(text) {
    var s = String(text == null ? '' : text);
    var out = { price: [], percent: [], unit: [] };
    var keys = ['price', 'percent', 'unit'];
    for (var k = 0; k < keys.length; k++) {
      var key = keys[k];
      var found = [];
      var seen = {};
      for (var p = 0; p < FACT_PATTERNS[key].length; p++) {
        var re = new RegExp(FACT_PATTERNS[key][p].source, FACT_PATTERNS[key][p].flags);
        var m;
        while ((m = re.exec(s))) {
          var hit = collapse(m[0]);
          var norm = hit.toLowerCase();
          if (!hit || seen[norm]) continue;
          seen[norm] = true;
          var start = Math.max(0, m.index - 55);
          var end = Math.min(s.length, m.index + m[0].length + 55);
          var snippet = (start > 0 ? '...' : '') + collapse(s.slice(start, end)) + (end < s.length ? '...' : '');
          found.push({ match: hit, snippet: snippet });
          if (found.length >= 12) break;
        }
      }
      out[key] = found;
    }
    return out;
  }

  /* ------------------------------------------------------------------ */
  /* Question extraction                                                  */
  /* ------------------------------------------------------------------ */

  function extractQuestions(html, jsonldQuestions) {
    var items = [];
    var seen = {};
    function add(text, source) {
      var t = collapse(text);
      if (!isQuestionText(t)) return;
      var key = normKey(t);
      if (!key || seen[key]) return;
      seen[key] = true;
      items.push({ text: t, source: source });
    }
    var headings = extractHeadings(html);
    for (var i = 0; i < headings.length; i++) {
      if (headings[i].level >= 2 && headings[i].level <= 4) add(headings[i].text, 'h' + headings[i].level);
    }
    var summaries = extractTagTexts(html, 'summary');
    for (var j = 0; j < summaries.length; j++) add(summaries[j], 'summary');
    var dts = extractTagTexts(html, 'dt');
    for (var k = 0; k < dts.length; k++) add(dts[k], 'dt');
    var ldq = jsonldQuestions || [];
    for (var q = 0; q < ldq.length; q++) add(ldq[q], 'json-ld');
    return items;
  }

  /* ------------------------------------------------------------------ */
  /* Item: robots                                                         */
  /* ------------------------------------------------------------------ */

  function buildRobotsItem(robotsText) {
    var parsed = parseRobots(robotsText);
    var absent = parsed.isEmpty;
    var results = [];
    var earned = 0;

    for (var i = 0; i < BOTS.length; i++) {
      var b = BOTS[i];
      var ev = evaluateBot(parsed, b.name, '/');
      var verdict;
      var points;
      if (ev.allowed) {
        verdict = ev.matched === 'none' ? 'allowed-default' : (ev.rule && ev.rule.type === 'allow' ? 'allowed-explicit' : 'allowed');
        points = b.weight;
      } else if (b.role === 'training' && ev.matched === 'exact') {
        verdict = 'blocked-deliberate';
        points = b.weight;
      } else if (b.role === 'training') {
        verdict = 'blocked-wildcard';
        points = 0;
      } else {
        verdict = 'blocked';
        points = 0;
      }
      earned += points;
      results.push({
        name: b.name, owner: b.owner, role: b.role, weight: b.weight,
        allowed: ev.allowed, matched: ev.matched, groupAgent: ev.groupAgent,
        rule: ev.rule, verdict: verdict, points: roundHalf(points)
      });
    }

    var cap = null;
    var score = earned;
    if (absent || parsed.groups.length === 0) {
      cap = 14;
      if (score > cap) score = cap;
    }
    score = round1(score);

    var blockedCitation = results.filter(function (r) {
      return (r.role === 'search' || r.role === 'user') && !r.allowed;
    });
    var allowedCount = results.filter(function (r) { return r.allowed; }).length;
    var summary;
    if (absent) {
      summary = 'No robots.txt supplied. Every crawler is allowed by default, but nothing is declared for AI bots.';
    } else if (parsed.groups.length === 0) {
      summary = 'robots.txt has no parseable User-agent group. Crawlers treat it as open; declare explicit AI bot rules.';
    } else if (blockedCitation.length === 0) {
      summary = 'All AI search and user-fetch crawlers are allowed (' + allowedCount + ' of 6 bots allowed on /).';
    } else {
      summary = blockedCitation.length + ' of the citation crawlers are blocked from / (' +
        blockedCitation.map(function (r) { return r.name; }).join(', ') + ').';
    }

    var rows = results.map(function (r) {
      var state = (r.role === 'training' ? (r.verdict === 'blocked-wildcard' ? 'bad' : 'ok')
        : (r.allowed ? 'ok' : 'bad'));
      var label;
      if (r.allowed) label = r.rule && r.rule.type === 'allow' ? 'Allowed (Allow rule)' : (r.matched === 'none' ? 'Allowed (no rule)' : 'Allowed (no matching Disallow)');
      else if (r.verdict === 'blocked-deliberate') label = 'Blocked (explicit policy)';
      else if (r.verdict === 'blocked-wildcard') label = 'Blocked via * fallback';
      else label = 'Blocked';
      var note;
      if (r.rule) note = (r.rule.type === 'allow' ? 'Allow: ' : 'Disallow: ') + r.rule.path + ' (line ' + r.rule.line + ', group ' + (r.groupAgent === '*' ? '*' : r.groupAgent) + ')';
      else if (r.matched === 'none') note = 'no group matches and no * group';
      else note = 'group ' + (r.groupAgent === '*' ? '*' : r.groupAgent) + ' has no matching rule';
      return {
        label: r.name + ' (' + r.owner + ', ' + r.role + ')',
        value: label,
        state: state,
        points: r.points + ' / ' + r.weight,
        note: note
      };
    });

    var details = [];
    details.push('robots.txt bytes: ' + parsed.bytes + ' | groups: ' + parsed.groupCount + ' | rules: ' + parsed.totalRules + ' | sitemaps: ' + parsed.sitemaps.length);
    for (var e = 0; e < parsed.errors.length; e++) details.push('Parse note: ' + parsed.errors[e]);
    if (cap != null) details.push('Score capped at 14/16 because ' + (absent ? 'no robots.txt was supplied' : 'no User-agent group could be parsed') + '.');
    details.push('Evaluation path: / (site root). bots search weights: search 4/3.5/3.5, user 2, training 1.5/1.5.');

    return {
      id: 'robots', num: 1, title: ITEM_TITLES.robots, weight: WEIGHTS.robots,
      score: score, status: statusFor(score, WEIGHTS.robots), summary: summary,
      rows: rows, details: details, bots: results, parsed: {
        groups: parsed.groupCount, rules: parsed.totalRules, sitemaps: parsed.sitemaps.length,
        errors: parsed.errors, bytes: parsed.bytes, isEmpty: absent
      }
    };
  }

  function statusFor(score, weight) {
    if (score >= weight - 0.001) return 'pass';
    if (score <= 0.001) return 'fail';
    return 'partial';
  }

  /* ------------------------------------------------------------------ */
  /* Item: llms.txt                                                       */
  /* ------------------------------------------------------------------ */

  function analyzeLlms(text) {
    var src = String(text == null ? '' : text);
    if (src.charCodeAt(0) === 0xfeff) src = src.slice(1);
    var lines = src.split(/\r\n|\r|\n/);
    var firstContent = '';
    var hasH1 = false;
    var h1Text = '';
    var hasBlockquote = false;
    var blockquoteText = '';
    var hasBaseUrl = false;
    var h2 = [];
    var h3 = [];
    var links = [];
    var linkRe = /\[([^\]]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
    var inFence = false;
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];
      if (/^\s*```/.test(line)) { inFence = !inFence; continue; }
      if (inFence) continue;
      var t = line.trim();
      if (!t) continue;
      if (!firstContent) firstContent = t;
      if (/^#\s+\S/.test(t)) { hasH1 = true; if (!h1Text) h1Text = t.replace(/^#\s+/, '').trim(); }
      else if (/^##\s+\S/.test(t)) h2.push(t.replace(/^##\s+/, '').trim());
      else if (/^###\s+\S/.test(t)) h3.push(t.replace(/^###\s+/, '').trim());
      else if (/^>\s?/.test(t)) { hasBlockquote = true; if (!blockquoteText) blockquoteText = t.replace(/^>\s?/, '').trim(); }
      else if (/^base url\s*:/i.test(t)) hasBaseUrl = true;
      var m;
      while ((m = linkRe.exec(t))) {
        var href = m[2].trim();
        if (/^https?:\/\//i.test(href) || /^\.?\//.test(href) || /\.\w{2,5}$/.test(href)) {
          links.push({ text: collapse(m[1]), href: href, line: i + 1 });
        }
      }
    }
    var h2WithLinks = 0;
    if (h2.length) {
      /* count H2 sections that contain at least one list link before the next H2 */
      var current = null;
      var counts = {};
      var inF2 = false;
      for (var j = 0; j < lines.length; j++) {
        var l = lines[j];
        if (/^\s*```/.test(l)) { inF2 = !inF2; continue; }
        if (inF2) continue;
        var tt = l.trim();
        if (/^##\s+\S/.test(tt)) { current = tt; counts[current] = 0; continue; }
        if (current && /^\s*[-*+]\s+/.test(l) && /\[[^\]]+\]\([^)]+\)/.test(l)) counts[current]++;
      }
      for (var key in counts) if (counts[key] > 0) h2WithLinks++;
    }
    return {
      bytes: src.length,
      present: src.trim().length > 0,
      hasH1: hasH1, h1Text: h1Text,
      hasBlockquote: hasBlockquote, blockquoteText: blockquoteText,
      hasBaseUrl: hasBaseUrl,
      h2Count: h2.length, h3Count: h3.length, sections: h2,
      h2WithLinks: h2WithLinks,
      linkCount: links.length, links: links.slice(0, 40)
    };
  }

  function buildLlmsItem(llmsText, llmsFullText) {
    var a = analyzeLlms(llmsText);
    var fullPresent = String(llmsFullText == null ? '' : llmsFullText).trim().length > 0;
    var pts = 0;
    var rows = [];
    var maxPresent = 4, maxH1 = 2, maxQuote = 1.5, maxLinks = 2, maxSections = 1.5, maxFull = 3;
    if (a.present) {
      pts += maxPresent;
      rows.push({ label: '/llms.txt present', value: 'Found (' + a.bytes + ' chars)', state: 'ok', points: maxPresent + ' / ' + maxPresent, note: 'Markdown file at the site root' });
      if (a.hasH1) { pts += maxH1; rows.push({ label: 'H1 title', value: a.h1Text, state: 'ok', points: maxH1 + ' / ' + maxH1, note: 'Required section of the proposal' }); }
      else rows.push({ label: 'H1 title', value: 'Missing', state: 'bad', points: '0 / ' + maxH1, note: 'The H1 is the only required section' });
      if (a.hasBlockquote) { pts += maxQuote; rows.push({ label: 'Blockquote summary (> ...)', value: a.blockquoteText.slice(0, 110), state: 'ok', points: maxQuote + ' / ' + maxQuote, note: 'Short summary agents quote first' }); }
      else rows.push({ label: 'Blockquote summary (> ...)', value: 'Missing', state: 'warn', points: '0 / ' + maxQuote, note: 'Add a "> one paragraph" summary under the H1' });
      if (a.linkCount >= 3) { pts += maxLinks; rows.push({ label: 'Markdown link list (>= 3)', value: a.linkCount + ' links', state: 'ok', points: maxLinks + ' / ' + maxLinks, note: '' }); }
      else { rows.push({ label: 'Markdown link list (>= 3)', value: a.linkCount + ' link(s)', state: a.linkCount > 0 ? 'warn' : 'bad', points: '0 / ' + maxLinks, note: 'List the key pages as [title](url) bullets' }); }
      if (a.h2Count >= 1 && a.h2WithLinks >= 1) { pts += maxSections; rows.push({ label: 'H2 sections with file lists', value: a.h2Count + ' H2, ' + a.h2WithLinks + ' with links', state: 'ok', points: maxSections + ' / ' + maxSections, note: a.sections.slice(0, 4).join(' | ') }); }
      else rows.push({ label: 'H2 sections with file lists', value: a.h2Count ? a.h2Count + ' H2 without link list' : 'No H2 sections', state: 'warn', points: '0 / ' + maxSections, note: 'Group links under H2 headings such as "## Docs"' });
      if (fullPresent) { pts += maxFull; rows.push({ label: '/llms-full.txt present', value: 'Found (' + String(llmsFullText).length + ' chars)', state: 'ok', points: maxFull + ' / ' + maxFull, note: 'Full-text variant for single-fetch context' }); }
      else rows.push({ label: '/llms-full.txt present', value: 'Not provided', state: 'warn', points: '0 / ' + maxFull, note: 'Optional, but lets agents fetch everything in one request' });
    } else {
      rows.push({ label: '/llms.txt present', value: 'Missing', state: 'bad', points: '0 / ' + maxPresent, note: 'No llms.txt supplied' });
      rows.push({ label: '/llms-full.txt present', value: fullPresent ? 'Found, but llms.txt is missing' : 'Missing', state: 'bad', points: '0 / ' + maxFull, note: 'llms-full.txt only helps next to an llms.txt' });
    }
    var score = round1(pts);
    var summary = !a.present ? 'No /llms.txt found. Create one with an H1, a blockquote summary and a link list.'
      : 'llms.txt present (' + a.linkCount + ' links, ' + a.h2Count + ' H2 sections); /llms-full.txt ' + (fullPresent ? 'present' : 'absent') + '.';
    return {
      id: 'llms', num: 2, title: ITEM_TITLES.llms, weight: WEIGHTS.llms,
      score: score, status: statusFor(score, WEIGHTS.llms), summary: summary,
      rows: rows,
      details: ['Weights: present 4, H1 2, blockquote 1.5, links>=3 2, H2 sections 1.5, llms-full.txt 3.'],
      llms: a, llmsFullPresent: fullPresent
    };
  }

  /* ------------------------------------------------------------------ */
  /* Item: JSON-LD                                                        */
  /* ------------------------------------------------------------------ */

  function typeMatch(types, names) {
    for (var i = 0; i < types.length; i++) {
      if (names.indexOf(types[i]) >= 0) return types[i];
    }
    return null;
  }

  function buildJsonLdItem(html) {
    var j = extractJsonLd(html);
    var rows = [];
    var pts = 0;
    var hasValid = j.validBlocks > 0;
    var parsePts = 0;
    if (hasValid && j.errors.length === 0) parsePts = 2;
    else if (hasValid) parsePts = 1;
    pts += parsePts;
    if (j.blockCount === 0) {
      rows.push({ label: 'application/ld+json blocks', value: 'None found', state: 'bad', points: '0 / 2', note: 'No JSON-LD script block in the raw HTML' });
    } else {
      rows.push({ label: 'application/ld+json blocks', value: j.blockCount + ' block(s), ' + j.validBlocks + ' valid, ' + j.errors.length + ' parse error(s)', state: j.errors.length ? (hasValid ? 'warn' : 'bad') : 'ok', points: parsePts + ' / 2', note: j.errors.length ? ('Block ' + j.errors[0].block + ': ' + j.errors[0].message) : 'All blocks parse as JSON' });
    }
    var org = typeMatch(j.types, ['Organization']);
    if (org) { pts += 4; rows.push({ label: 'Organization', value: 'Found', state: 'ok', points: '4 / 4', note: 'Names the publisher so engines can attribute the quote' }); }
    else rows.push({ label: 'Organization', value: 'Missing', state: 'warn', points: '0 / 4', note: 'Add @type Organization with name and url' });

    var app = typeMatch(j.types, ['SoftwareApplication', 'WebApplication', 'MobileApplication', 'Product']);
    if (app) { pts += 4; rows.push({ label: 'SoftwareApplication or Product', value: 'Found: ' + app, state: 'ok', points: '4 / 4', note: 'Describes the offer, price and category' }); }
    else rows.push({ label: 'SoftwareApplication or Product', value: 'Missing', state: 'warn', points: '0 / 4', note: 'Add SoftwareApplication (SaaS) or Product (physical / digital goods)' });

    var faq = typeMatch(j.types, ['FAQPage']);
    if (faq) { pts += 4; rows.push({ label: 'FAQPage', value: 'Found' + (j.questions.length ? ' (' + j.questions.length + ' Question)' : ''), state: 'ok', points: '4 / 4', note: j.questions.length ? j.questions.slice(0, 3).join(' | ') : 'Add Question/Answer items inside mainEntity' }); }
    else rows.push({ label: 'FAQPage', value: 'Missing', state: 'warn', points: '0 / 4', note: 'Mirror the visible Q&A section in FAQPage JSON-LD' });

    var score = round1(pts);
    var summary;
    if (j.blockCount === 0) summary = 'No JSON-LD blocks found. Add Organization, ' + 'SoftwareApplication/Product and FAQPage.';
    else summary = j.blockCount + ' block(s), types: ' + (j.types.length ? j.types.join(', ') : 'none') + (j.errors.length ? '; ' + j.errors.length + ' parse error(s)' : '') + '.';
    return {
      id: 'jsonld', num: 3, title: ITEM_TITLES.jsonld, weight: WEIGHTS.jsonld,
      score: score, status: statusFor(score, WEIGHTS.jsonld), summary: summary,
      rows: rows,
      details: ['Weights: parseable 2, Organization 4, SoftwareApplication/Product 4, FAQPage 4. @graph and multiple script blocks are all supported.'],
      jsonld: {
        blockCount: j.blockCount, validBlocks: j.validBlocks, errors: j.errors,
        types: j.types, questions: j.questions
      }
    };
  }

  /* ------------------------------------------------------------------ */
  /* Item: server-rendered h1 + words                                     */
  /* ------------------------------------------------------------------ */

  function buildRenderItem(html) {
    var text = visibleText(html);
    var words = countWords(text);
    var h1 = extractH1(html);
    var pts = 0;
    var rows = [];
    if (h1) { pts += 6; rows.push({ label: 'Server-rendered <h1>', value: h1.slice(0, 110), state: 'ok', points: '6 / 6', note: 'Found in the raw HTML response' }); }
    else rows.push({ label: 'Server-rendered <h1>', value: 'Missing', state: 'bad', points: '0 / 6', note: 'No <h1> in raw HTML - check that the heading is not injected only by JavaScript' });
    var wordPts = words >= 65 ? 6 : (words >= 30 ? 3 : 0);
    pts += wordPts;
    rows.push({ label: 'Visible words in raw HTML (scripts/styles removed)', value: words + ' words', state: words >= 65 ? 'ok' : (words >= 30 ? 'warn' : 'bad'), points: wordPts + ' / 6', note: words >= 65 ? 'Enough text for a snippet' : (words >= 30 ? 'Thin page: add server-rendered copy (>= 65 words)' : 'SPA / empty shell: the HTML has almost no text before JavaScript runs') });
    var score = round1(pts);
    var summary = (h1 ? 'H1 present' : 'No server-rendered H1') + '; ' + words + ' visible words in raw HTML (' + (words >= 65 ? 'enough' : (words >= 30 ? 'thin' : 'empty shell')) + ').';
    return {
      id: 'render', num: 4, title: ITEM_TITLES.render, weight: WEIGHTS.render,
      score: score, status: statusFor(score, WEIGHTS.render), summary: summary,
      rows: rows,
      details: ['Weights: H1 6, word count 6 (>=65 full, 30-64 half, <30 zero). Script, style, noscript, template, svg and comment blocks are removed first.'],
      render: { h1: h1, words: words }
    };
  }

  /* ------------------------------------------------------------------ */
  /* Item: citable facts                                                  */
  /* ------------------------------------------------------------------ */

  function buildFactsItem(html) {
    var text = visibleText(html);
    var f = findFacts(text);
    var pts = 0;
    var rows = [];
    if (f.price.length) { pts += 6; rows.push({ label: 'Currency / price', value: f.price.length + ' found', state: 'ok', points: '6 / 6', note: f.price.slice(0, 3).map(function (x) { return x.match; }).join(' | ') }); }
    else rows.push({ label: 'Currency / price', value: 'None', state: 'bad', points: '0 / 6', note: 'State a concrete price or cost, e.g. "$29/month"' });
    if (f.percent.length) { pts += 3; rows.push({ label: 'Percentage', value: f.percent.length + ' found', state: 'ok', points: '3 / 3', note: f.percent.slice(0, 3).map(function (x) { return x.match; }).join(' | ') }); }
    else rows.push({ label: 'Percentage', value: 'None', state: 'warn', points: '0 / 3', note: 'Add a measured percentage such as "42% less admin time"' });
    if (f.unit.length) { pts += 3; rows.push({ label: 'Numeric unit fact', value: f.unit.length + ' found', state: 'ok', points: '3 / 3', note: f.unit.slice(0, 3).map(function (x) { return x.match; }).join(' | ') }); }
    else rows.push({ label: 'Numeric unit fact', value: 'None', state: 'warn', points: '0 / 3', note: 'Add a countable fact such as "30-day trial", "4.9/5 rating" or "24/7 support"' });

    var snippets = [];
    var all = [].concat(f.price, f.percent, f.unit);
    for (var i = 0; i < all.length && snippets.length < 5; i++) snippets.push(all[i].snippet);

    var score = round1(pts);
    var summary = 'Found ' + f.price.length + ' price, ' + f.percent.length + ' percentage and ' + f.unit.length + ' numeric-unit facts in the visible text.';
    return {
      id: 'facts', num: 5, title: ITEM_TITLES.facts, weight: WEIGHTS.facts,
      score: score, status: statusFor(score, WEIGHTS.facts), summary: summary,
      rows: rows,
      details: ['Weights: price 6, percentage 3, numeric unit 3. Matched against visible text with scripts and styles removed.'],
      facts: { price: f.price.slice(0, 8), percent: f.percent.slice(0, 8), unit: f.unit.slice(0, 8), snippets: snippets }
    };
  }

  /* ------------------------------------------------------------------ */
  /* Item: question Q&A                                                   */
  /* ------------------------------------------------------------------ */

  function buildQaItem(html, jsonldQuestions) {
    var qs = extractQuestions(html, jsonldQuestions);
    var count = qs.length;
    var pts = count >= 3 ? 12 : (count === 2 ? 8 : (count === 1 ? 4 : 0));
    var bySource = {};
    for (var i = 0; i < qs.length; i++) bySource[qs[i].source] = (bySource[qs[i].source] || 0) + 1;
    var srcText = Object.keys(bySource).map(function (k) { return k + ': ' + bySource[k]; }).join(', ');
    var rows = [];
    rows.push({ label: 'Question-form headings / summary / dt / JSON-LD Question', value: count + ' unique question(s)' + (srcText ? ' (' + srcText + ')' : ''), state: count >= 3 ? 'ok' : (count > 0 ? 'warn' : 'bad'), points: pts + ' / 12', note: 'A heading (h2-h4), <summary> or <dt> ending with "?" counts' });
    var score = round1(pts);
    var summary = count + ' question-form Q&A item(s) found' + (count < 3 ? '; aim for at least 3 phrased the way users prompt.' : '.');
    return {
      id: 'qa', num: 6, title: ITEM_TITLES.qa, weight: WEIGHTS.qa,
      score: score, status: statusFor(score, WEIGHTS.qa), summary: summary,
      rows: rows,
      details: ['Weights: >=3 -> 12, 2 -> 8, 1 -> 4, 0 -> 0. Duplicate questions are merged case-insensitively.'],
      questions: qs.slice(0, 20)
    };
  }

  /* ------------------------------------------------------------------ */
  /* Item: hreflang                                                       */
  /* ------------------------------------------------------------------ */

  function buildHreflangItem(html, url) {
    var h = extractHreflang(html, url);
    var n = h.links.length;
    var pts = 0;
    var rows = [];
    var presence = n >= 2 ? 4 : (n === 1 ? 2 : 0);
    pts += presence;
    rows.push({ label: 'hreflang link annotations', value: n + ' link(s)', state: n >= 2 ? 'ok' : (n === 1 ? 'warn' : 'bad'), points: presence + ' / 4', note: n ? h.links.slice(0, 4).map(function (l) { return l.hreflang + ' -> ' + l.href; }).join(' | ') : 'No <link rel="alternate" hreflang="..."> tags found' });

    var distinctPts = h.langCodes.length >= 2 ? 2 : 0;
    pts += distinctPts;
    rows.push({ label: 'Two or more distinct language / region codes', value: h.langCodes.length ? h.langCodes.join(', ') : 'None', state: distinctPts ? 'ok' : (n ? 'warn' : 'bad'), points: distinctPts + ' / 2', note: distinctPts ? '' : 'List every language version (e.g. en, en-GB, de)' });

    var xdPts = h.hasXDefault ? 2 : 0;
    pts += xdPts;
    rows.push({ label: 'x-default fallback', value: h.hasXDefault ? 'Present' : 'Missing', state: h.hasXDefault ? 'ok' : (n ? 'warn' : 'bad'), points: xdPts + ' / 2', note: h.hasXDefault ? '' : 'x-default is the fallback for unmatched languages' });

    var cleanPts = 0;
    var cleanNote = '';
    if (n === 0) { cleanNote = 'No annotations to validate'; }
    else if (h.invalid.length === 0 && h.duplicates.length === 0 && h.relativeHrefs.length === 0) { cleanPts = 2; cleanNote = 'Codes valid, no duplicates, all hrefs absolute'; }
    else {
      var problems = [];
      if (h.invalid.length) problems.push('invalid codes: ' + h.invalid.join(', '));
      if (h.duplicates.length) problems.push('duplicate codes: ' + h.duplicates.join(', '));
      if (h.relativeHrefs.length) problems.push('relative hrefs: ' + h.relativeHrefs.slice(0, 3).join(', '));
      cleanNote = problems.join('; ');
    }
    pts += cleanPts;
    rows.push({ label: 'Valid codes, no duplicates, absolute URLs', value: cleanPts ? 'Clean' : (n ? 'Issues found' : 'n/a'), state: cleanPts ? 'ok' : (n ? 'warn' : 'bad'), points: cleanPts + ' / 2', note: cleanNote });

    if (n > 0 && h.selfReferencing === false) {
      rows.push({ label: 'Self-referencing link for this URL', value: 'Not found', state: 'warn', points: '-', note: 'Google asks each language version to list itself as well as the other versions' });
    } else if (n > 0 && h.selfReferencing === true) {
      rows.push({ label: 'Self-referencing link for this URL', value: 'Present', state: 'ok', points: '-', note: '' });
    }

    var score = round1(pts);
    var summary = n === 0 ? 'No hreflang annotations found.' : (n + ' hreflang link(s), codes: ' + h.codes.join(', ') + (h.hasXDefault ? ', x-default present' : ', x-default missing') + '.');
    return {
      id: 'hreflang', num: 7, title: ITEM_TITLES.hreflang, weight: WEIGHTS.hreflang,
      score: score, status: statusFor(score, WEIGHTS.hreflang), summary: summary,
      rows: rows,
      details: ['Weights: >=2 links 4 (1 link 2), >=2 distinct language codes 2, x-default 2, valid codes with no duplicates and absolute URLs 2.'],
      hreflang: {
        links: h.links, codes: h.codes, langCodes: h.langCodes, hasXDefault: h.hasXDefault,
        invalid: h.invalid, duplicates: h.duplicates, relativeHrefs: h.relativeHrefs,
        selfReferencing: h.selfReferencing
      }
    };
  }

  /* ------------------------------------------------------------------ */
  /* Item: comparison links                                               */
  /* ------------------------------------------------------------------ */

  function buildLinksItem(html) {
    var c = extractComparisonLinks(html);
    var pts = c.total >= 1 ? 10 : 0;
    var rows = [];
    rows.push({
      label: 'Links matching vs / compare / comparison / alternative / pricing-comparison',
      value: c.total + ' match(es) of ' + c.anchorCount + ' anchors',
      state: c.total >= 1 ? 'ok' : 'bad',
      points: pts + ' / 10',
      note: c.total ? c.matches.slice(0, 3).map(function (m) { return (m.text || m.href) + ' [' + m.matched.join(',') + ']'; }).join(' | ') : 'No comparison or alternatives link found in the raw HTML'
    });
    var score = round1(pts);
    var summary = c.total ? c.total + ' comparison / alternatives link(s) found.' : 'No comparison or alternatives page link found.';
    return {
      id: 'links', num: 8, title: ITEM_TITLES.links, weight: WEIGHTS.links,
      score: score, status: statusFor(score, WEIGHTS.links), summary: summary,
      rows: rows,
      details: ['Matches on the anchor href and anchor text, case-insensitive: "vs", "versus", "compare", "comparison", "alternative(s)", "pricing-comparison".'],
      links: c
    };
  }

  /* ------------------------------------------------------------------ */
  /* Fix list                                                             */
  /* ------------------------------------------------------------------ */

  var PRIORITY_RANK = { High: 0, Medium: 1, Low: 2 };

  function buildFixes(items) {
    var fixes = [];
    var byId = {};
    for (var i = 0; i < items.length; i++) byId[items[i].id] = items[i];

    /* robots */
    var r = byId.robots;
    if (r) {
      if (r.parsed.isEmpty || r.parsed.groups === 0) {
        fixes.push({ priority: 'Medium', item: 'robots', title: 'Publish a robots.txt with explicit AI crawler rules',
          detail: 'No parseable robots.txt was supplied, so every crawler is allowed by default and nothing is declared.',
          fix: 'Copy the robots.txt snippet from the template section and upload it to https://<your-domain>/robots.txt.' });
      }
      var bots = r.bots || [];
      for (var b = 0; b < bots.length; b++) {
        var bot = bots[b];
        if ((bot.role === 'search' || bot.role === 'user') && !bot.allowed) {
          var blocking = bot.rule ? ((bot.rule.type === 'allow' ? 'Allow: ' : 'Disallow: ') + bot.rule.path + ' (line ' + bot.rule.line + ')') : '';
          fixes.push({
            priority: 'High', item: 'robots',
            title: 'Unblock ' + bot.name + ' (' + bot.owner + ' ' + bot.role + ' crawler)',
            detail: (bot.matched === 'wildcard' ? 'The wildcard (*) group blocks it: ' : 'An explicit group blocks it: ') + blocking + '. ' + (BOTS[b].robotsNote),
            fix: 'Add a dedicated group: "User-agent: ' + bot.name + '" followed by "Allow: /" (place specific groups above the * group).'
          });
        } else if (bot.role === 'training' && bot.verdict === 'blocked-wildcard') {
          fixes.push({
            priority: 'Medium', item: 'robots',
            title: 'Decide explicitly on ' + bot.name + ' (training crawler)',
            detail: bot.name + ' is blocked only as collateral of the wildcard (*) group, not by a deliberate rule.',
            fix: 'If blocking training is intended, add "User-agent: ' + bot.name + '" with "Disallow: /" above the * group. Otherwise remove the wildcard Disallow: /.'
          });
        }
      }
      if (r.parsed.errors && r.parsed.errors.length) {
        fixes.push({ priority: 'Low', item: 'robots', title: 'Clean up robots.txt syntax',
          detail: r.parsed.errors.slice(0, 2).join(' | '),
          fix: 'Each rule needs a "User-agent:" line before Allow/Disallow lines.' });
      }
    }

    /* llms */
    var l = byId.llms;
    if (l) {
      if (!l.llms.present) {
        fixes.push({ priority: 'High', item: 'llms', title: 'Publish /llms.txt at the site root',
          detail: 'No llms.txt was supplied. AI agents look for /llms.txt as a clean, curated entry point.',
          fix: 'Create llms.txt with an H1 title, a "> summary" blockquote and section lists of [title](url) links; use the generated llms.txt template.' });
      } else {
        if (!l.llms.hasH1) fixes.push({ priority: 'Medium', item: 'llms', title: 'Add an H1 to llms.txt', detail: 'llms.txt has no "# Title" line; the H1 is the only required section.', fix: 'Start the file with "# <Product or site name>".' });
        if (!l.llms.hasBlockquote) fixes.push({ priority: 'Medium', item: 'llms', title: 'Add a blockquote summary to llms.txt', detail: 'No "> ..." summary line was found.', fix: 'Add one "> ..." paragraph under the H1 with the key facts an agent should quote.' });
        if (l.llms.linkCount < 3) fixes.push({ priority: 'Medium', item: 'llms', title: 'List at least 3 key pages as Markdown links', detail: 'Found ' + l.llms.linkCount + ' link(s) in llms.txt.', fix: 'Add "- [Page title](https://.../page): short note" bullets under an H2 heading.' });
        if (l.llms.h2Count === 0 || l.llms.h2WithLinks === 0) fixes.push({ priority: 'Low', item: 'llms', title: 'Group llms.txt links under H2 sections', detail: 'No H2 section carrying a link list was found.', fix: 'Add headings such as "## Docs", "## Pricing" and "## Comparisons".' });
        if (!l.llmsFullPresent) fixes.push({ priority: 'Low', item: 'llms', title: 'Add /llms-full.txt (optional)', detail: 'No llms-full.txt was supplied.', fix: 'Publish the full plain-text or Markdown version of your key pages at /llms-full.txt for one-request ingestion.' });
      }
    }

    /* jsonld */
    var j = byId.jsonld;
    if (j) {
      if (j.jsonld.blockCount === 0) {
        fixes.push({ priority: 'High', item: 'jsonld', title: 'Add JSON-LD structured data',
          detail: 'No application/ld+json script block was found in the raw HTML.',
          fix: 'Paste the Organization + SoftwareApplication/Product block from the JSON-LD template into <head>.' });
      } else {
        if (j.jsonld.errors.length) {
          fixes.push({ priority: 'High', item: 'jsonld', title: 'Fix invalid JSON in the ld+json block',
            detail: 'Block ' + j.jsonld.errors[0].block + ': ' + j.jsonld.errors[0].message,
            fix: 'Validate each block in a JSON linter; remove trailing commas, comments and unescaped quotes.' });
        }
        if (j.jsonld.types.indexOf('Organization') < 0) fixes.push({ priority: 'Medium', item: 'jsonld', title: 'Add Organization JSON-LD', detail: 'No Organization type was found.', fix: 'Add {"@type":"Organization","name":"...","url":"https://..."}.' });
        if (!typeMatch(j.jsonld.types, ['SoftwareApplication', 'WebApplication', 'MobileApplication', 'Product'])) fixes.push({ priority: 'Medium', item: 'jsonld', title: 'Add SoftwareApplication or Product JSON-LD', detail: 'Neither SoftwareApplication/WebApplication nor Product was found.', fix: 'Use SoftwareApplication for a SaaS or Product for goods; include name, description and offers.' });
        if (j.jsonld.types.indexOf('FAQPage') < 0) fixes.push({ priority: 'Medium', item: 'jsonld', title: 'Add FAQPage JSON-LD', detail: 'No FAQPage type was found.', fix: 'Mirror your visible question-and-answer section as FAQPage with mainEntity Question items.' });
      }
    }

    /* render */
    var v = byId.render;
    if (v) {
      if (!v.render.h1) fixes.push({ priority: 'High', item: 'render', title: 'Render an <h1> in the server HTML', detail: 'No <h1> element exists in the raw HTML response.', fix: 'Put the main heading in the server-rendered HTML (not injected only by client-side JavaScript).' });
      if (v.render.words < 30) fixes.push({ priority: 'High', item: 'render', title: 'Add server-rendered text (SPA shell detected)', detail: 'Only ' + v.render.words + ' visible words exist in the raw HTML.', fix: 'Pre-render (SSR/SSG) the main copy so crawlers that do not execute JavaScript can read at least 65 words.' });
      else if (v.render.words < 65) fixes.push({ priority: 'Medium', item: 'render', title: 'Expand server-rendered copy to 65+ words', detail: 'Raw HTML has ' + v.render.words + ' visible words.', fix: 'Add a summary paragraph, key facts and Q&A text directly in the HTML.' });
    }

    /* facts */
    var f = byId.facts;
    if (f) {
      if (!f.facts.price.length) fixes.push({ priority: 'Medium', item: 'facts', title: 'Add a concrete price or cost', detail: 'No currency amount was found in the visible text.', fix: 'State the real price (e.g. "$29/month", "from \u20ac19") in plain text, not only inside an image or script.' });
      if (!f.facts.percent.length) fixes.push({ priority: 'Low', item: 'facts', title: 'Add one measured percentage', detail: 'No percentage was found in the visible text.', fix: 'Add a defensible stat such as "42% less admin time" next to its source.' });
      if (!f.facts.unit.length) fixes.push({ priority: 'Low', item: 'facts', title: 'Add a countable unit fact', detail: 'No numeric unit fact (days, seats, ratings, /5, x) was found.', fix: 'Add a concrete number such as "30-day trial", "4.9/5 rating" or "12 hours saved per week".' });
    }

    /* qa */
    var q = byId.qa;
    if (q) {
      if (q.questions.length === 0) fixes.push({ priority: 'Medium', item: 'qa', title: 'Add at least 3 question-form Q&A headings', detail: 'No heading, <summary> or <dt> ending with "?" and no JSON-LD Question was found.', fix: 'Write h2/h3 questions in the exact wording users ask, e.g. "<h3>How much does X cost?</h3>" followed by a short answer.' });
      else if (q.questions.length < 3) fixes.push({ priority: 'Medium', item: 'qa', title: 'Add ' + (3 - q.questions.length) + ' more question-form Q&A item(s)', detail: 'Only ' + q.questions.length + ' question(s) were found: ' + q.questions.map(function (x) { return '"' + x.text + '"'; }).join(', ') + '.', fix: 'Add h3 headings or <summary> lines ending with "?" phrased the way customers prompt an assistant.' });
    }

    /* hreflang */
    var h = byId.hreflang;
    if (h) {
      if (h.hreflang.links.length === 0) fixes.push({ priority: 'Medium', item: 'hreflang', title: 'Add hreflang annotations for language versions', detail: 'No <link rel="alternate" hreflang="..."> tags were found.', fix: 'In <head>, add one link per language version plus x-default, e.g. <link rel="alternate" hreflang="en" href="https://example.com/">.' });
      else {
        if (!h.hreflang.hasXDefault) fixes.push({ priority: 'Low', item: 'hreflang', title: 'Add an x-default hreflang link', detail: 'No hreflang="x-default" link was found.', fix: 'Add <link rel="alternate" hreflang="x-default" href="https://example.com/"> for users whose language does not match.' });
        if (h.hreflang.invalid.length) fixes.push({ priority: 'Low', item: 'hreflang', title: 'Fix invalid hreflang codes', detail: 'Invalid: ' + h.hreflang.invalid.join(', '), fix: 'Use ISO 639-1 language codes with optional ISO 3166-1 region (en, en-GB, de-CH) or x-default.' });
        if (h.hreflang.duplicates.length) fixes.push({ priority: 'Low', item: 'hreflang', title: 'Remove duplicate hreflang entries', detail: 'Repeated codes: ' + h.hreflang.duplicates.join(', '), fix: 'Keep exactly one link per language/region code.' });
        if (h.hreflang.relativeHrefs.length) fixes.push({ priority: 'Low', item: 'hreflang', title: 'Use absolute URLs in hreflang links', detail: 'Relative hrefs: ' + h.hreflang.relativeHrefs.slice(0, 3).join(', '), fix: 'Use fully qualified https:// URLs in every hreflang link.' });
        if (h.hreflang.selfReferencing === false) fixes.push({ priority: 'Low', item: 'hreflang', title: 'Add a self-referencing hreflang link for this URL', detail: 'None of the hreflang links points to ' + (h.hreflang.pageUrlChecked || 'this page') + '.', fix: 'Google asks each language version to list itself as well as the other versions.' });
      }
    }

    /* links */
    var c = byId.links;
    if (c && c.links.total === 0) fixes.push({ priority: 'Low', item: 'links', title: 'Add a comparison or alternatives page and link to it', detail: 'No anchor matched vs / compare / comparison / alternative(s) / pricing-comparison.', fix: 'Publish a "[Product] vs [Competitor]" or "Alternatives" page and link it from the main navigation or body copy.' });

    fixes.sort(function (a, b) {
      var d = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
      if (d !== 0) return d;
      return ITEM_ORDER.indexOf(a.item) - ITEM_ORDER.indexOf(b.item);
    });
    for (var k = 0; k < fixes.length; k++) fixes[k].id = 'fix-' + (k + 1);
    return fixes;
  }

  /* ------------------------------------------------------------------ */
  /* Templates                                                            */
  /* ------------------------------------------------------------------ */

  function sanitizeLine(s, max) {
    var t = collapse(s).replace(/[\r\n]+/g, ' ');
    if (max && t.length > max) t = t.slice(0, max - 3).trim() + '...';
    return t;
  }

  function deriveSiteInfo(input) {
    var u = normalizeUrl((input && input.url) || '');
    var html = String((input && input.html) || '');
    var domain = u.ok ? u.domain : 'example.com';
    var origin = u.ok ? u.origin : 'https://example.com';
    var pageUrl = u.ok ? u.url : 'https://example.com/';
    var h1 = extractH1(html);
    var title = extractTitle(html);
    var desc = extractMetaDescription(html);
    var brand = h1 || title || domain;
    if (h1 && /[:|\-]/.test(h1)) brand = h1.split(/[:|\-]/)[0].trim() || h1;
    if (!brand) brand = domain;
    if (!desc) {
      var text = visibleText(html);
      var firstP = /<p\b[^>]*>([\s\S]*?)<\/p\s*>/i.exec(html);
      if (firstP) desc = collapse(decodeEntities(stripTags(firstP[1]))).slice(0, 180);
      else if (text) desc = text.slice(0, 160);
    }
    var anchors = extractAnchors(html);
    var links = [];
    var seen = {};
    for (var i = 0; i < anchors.length && links.length < 8; i++) {
      var a = anchors[i];
      if (!a.text || a.text.length < 2 || a.text.length > 90) continue;
      var abs = resolveHref(a.href, pageUrl);
      if (!/^https?:\/\//i.test(abs)) continue;
      var key = abs.replace(/#.*$/, '').replace(/\/$/, '');
      if (seen[key]) continue;
      if (key === pageUrl.replace(/#.*$/, '').replace(/\/$/, '')) continue;
      seen[key] = true;
      links.push({ text: sanitizeLine(a.text, 60), href: abs });
    }
    return { domain: domain, origin: origin, pageUrl: pageUrl, h1: h1, title: title, desc: desc, brand: sanitizeLine(brand, 60), links: links };
  }

  function buildLlmsTemplate(input) {
    var info = deriveSiteInfo(input || {});
    var lines = [];
    lines.push('# ' + info.brand);
    lines.push('');
    lines.push('> ' + (info.desc ? sanitizeLine(info.desc, 220) : 'One-paragraph summary of what ' + info.domain + ' offers, with the key facts an AI assistant should quote.'));
    lines.push('');
    lines.push('Base URL: ' + info.origin + '/');
    lines.push('');
    lines.push('## Key pages');
    lines.push('');
    if (info.links.length) {
      for (var i = 0; i < info.links.length; i++) {
        lines.push('- [' + info.links[i].text + '](' + info.links[i].href + '): One-line note about this page');
      }
    } else {
      lines.push('- [Pricing](' + info.origin + '/pricing): Plans and prices');
      lines.push('- [About](' + info.origin + '/about): Who we are and what we do');
      lines.push('- [FAQ](' + info.origin + '/faq): Answers to common questions');
    }
    lines.push('');
    lines.push('## Optional');
    lines.push('');
    lines.push('- [llms-full.txt](' + info.origin + '/llms-full.txt): Full plain-text version of the key pages');
    lines.push('');
    return lines.join('\n');
  }

  function buildJsonLdTemplate(input, type) {
    var info = deriveSiteInfo(input || {});
    var html = String((input && input.html) || '');
    var isProduct = String(type || 'SoftwareApplication') === 'Product';
    var j = extractJsonLd(html);
    var qs = extractQuestions(html, j.questions).slice(0, 5);
    var faq = [];
    for (var i = 0; i < qs.length; i++) {
      faq.push({
        '@type': 'Question',
        name: qs[i].text,
        acceptedAnswer: { '@type': 'Answer', text: 'Replace with a direct 1-2 sentence answer.' }
      });
    }
    if (faq.length < 3) {
      var defaults = [
        'What is ' + info.brand + '?',
        'How much does ' + info.brand + ' cost?',
        'Who is ' + info.brand + ' for?'
      ];
      for (var d = 0; d < defaults.length && faq.length < 3; d++) {
        var exists = false;
        for (var x = 0; x < faq.length; x++) if (faq[x].name.toLowerCase() === defaults[d].toLowerCase()) exists = true;
        if (!exists) faq.push({ '@type': 'Question', name: defaults[d], acceptedAnswer: { '@type': 'Answer', text: 'Replace with a direct 1-2 sentence answer.' } });
      }
    }
    var org = {
      '@context': 'https://schema.org',
      '@type': 'Organization',
      name: info.brand,
      url: info.origin + '/'
    };
    var app = isProduct ? {
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: info.brand,
      description: info.desc ? sanitizeLine(info.desc, 200) : 'Short description of the product.',
      brand: { '@type': 'Brand', name: info.brand },
      url: info.pageUrl,
      offers: { '@type': 'Offer', price: '29', priceCurrency: 'USD', availability: 'https://schema.org/InStock' }
    } : {
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      name: info.brand,
      description: info.desc ? sanitizeLine(info.desc, 200) : 'Short description of the product.',
      applicationCategory: 'BusinessApplication',
      operatingSystem: 'Web',
      url: info.pageUrl,
      offers: { '@type': 'Offer', price: '29', priceCurrency: 'USD' }
    };
    var faqBlock = { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: faq };
    return asciiSafeJson(org) + '\n\n' + asciiSafeJson(app) + '\n\n' + asciiSafeJson(faqBlock) + '\n';
  }

  function buildJsonLdProductTemplate(input) {
    var info = deriveSiteInfo(input || {});
    var obj = {
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: info.brand,
      description: info.desc ? sanitizeLine(info.desc, 200) : 'Short description of the product.',
      brand: { '@type': 'Brand', name: info.brand },
      url: info.pageUrl,
      offers: { '@type': 'Offer', price: '29', priceCurrency: 'USD', availability: 'https://schema.org/InStock' }
    };
    return asciiSafeJson(obj) + '\n';
  }

  function buildRobotsTemplate(opts) {
    opts = opts || {};
    var allowSearch = opts.searchAllowed !== false;
    var blockTraining = opts.trainingBlocked !== false;
    var searchBots = ['OAI-SearchBot', 'ChatGPT-User', 'Claude-SearchBot', 'PerplexityBot'];
    var trainingBots = ['GPTBot', 'ClaudeBot'];
    var lines = [];
    lines.push('# robots.txt - AI crawler policy');
    lines.push('# Generated by AI Citation Readiness Checker. Review before publishing.');
    lines.push('');
    lines.push('# Search and citation crawlers (keep allowed to appear in AI answers)');
    for (var i = 0; i < searchBots.length; i++) {
      lines.push('User-agent: ' + searchBots[i]);
      lines.push(allowSearch ? 'Allow: /' : 'Disallow: /');
      lines.push('');
    }
    lines.push('# Model-training crawlers');
    for (var j = 0; j < trainingBots.length; j++) {
      lines.push('User-agent: ' + trainingBots[j]);
      lines.push(blockTraining ? 'Disallow: /' : 'Allow: /');
      lines.push('');
    }
    lines.push('# All other crawlers (search engines keep indexing the site)');
    lines.push('User-agent: *');
    lines.push('Allow: /');
    lines.push('');
    lines.push('Sitemap: https://example.com/sitemap.xml');
    lines.push('');
    return lines.join('\n');
  }

  function asciiSafeJson(obj) {
    var json = JSON.stringify(obj, null, 2);
    var out = '';
    for (var i = 0; i < json.length; i++) {
      var code = json.charCodeAt(i);
      if (code > 0x7e) {
        out += '\\u' + ('0000' + code.toString(16)).slice(-4);
      } else {
        out += json.charAt(i);
      }
    }
    return out;
  }

  /* ------------------------------------------------------------------ */
  /* Grade + analyze                                                      */
  /* ------------------------------------------------------------------ */

  function gradeFor(score) {
    var s = Math.max(0, Math.min(100, Math.round(score)));
    for (var i = 0; i < GRADE_BANDS.length; i++) {
      if (s >= GRADE_BANDS[i].min) return GRADE_BANDS[i];
    }
    return GRADE_BANDS[GRADE_BANDS.length - 1];
  }

  function analyze(input) {
    input = input || {};
    var urlInfo = normalizeUrl(input.url || '');
    var url = urlInfo.ok ? urlInfo.url : '';
    var html = String(input.html == null ? '' : input.html);
    var robotsText = String(input.robots == null ? '' : input.robots);
    var llmsText = String(input.llms == null ? '' : input.llms);
    var llmsFullText = String(input.llmsFull == null ? '' : input.llmsFull);
    var source = input.source || 'paste';

    var items = [];
    var robotsItem = buildRobotsItem(robotsText);
    var llmsItem = buildLlmsItem(llmsText, llmsFullText);
    var jsonldItem = buildJsonLdItem(html);
    var renderItem = buildRenderItem(html);
    var factsItem = buildFactsItem(html);
    var qaItem = buildQaItem(html, jsonldItem.jsonld.questions);
    var hreflangItem = buildHreflangItem(html, url);
    var linksItem = buildLinksItem(html);
    items.push(robotsItem, llmsItem, jsonldItem, renderItem, factsItem, qaItem, hreflangItem, linksItem);

    var rawTotal = 0;
    for (var i = 0; i < items.length; i++) rawTotal += items[i].score;
    var score = Math.round(rawTotal);
    if (score > 100) score = 100;
    if (score < 0) score = 0;
    var grade = gradeFor(score);
    var fixes = buildFixes(items);

    var info = deriveSiteInfo({ url: url, html: html });
    var report = {
      tool: 'AI Citation Readiness Checker',
      version: VERSION,
      generatedAt: input.generatedAt || null,
      source: source,
      url: url || null,
      urlInput: String(input.url || ''),
      urlValid: urlInfo.ok,
      urlError: urlInfo.ok ? null : urlInfo.error,
      domain: urlInfo.ok ? urlInfo.domain : null,
      score: score,
      rawTotal: round1(rawTotal),
      grade: grade.key,
      gradeLabel: grade.label,
      gradeSummary: grade.summary,
      weights: WEIGHTS,
      items: items,
      fixes: fixes,
      fixCounts: countFixes(fixes),
      page: { title: info.title, h1: info.h1, description: info.desc, links: info.links },
      limits: [
        'The live fetch mode runs in your browser, so cross-origin (CORS) sites block reading HTML and text files. Use Paste & Audit for a 100% accurate result.',
        'robots.txt is evaluated per RFC 9309 (exact product token group wins over *, wildcards * and $, longest match wins, Allow wins ties).',
        'Scores describe machine readability, not ranking. A high score never guarantees a citation.'
      ]
    };
    return report;
  }

  function countFixes(fixes) {
    var c = { High: 0, Medium: 0, Low: 0, total: fixes.length };
    for (var i = 0; i < fixes.length; i++) c[fixes[i].priority]++;
    return c;
  }

  /* ------------------------------------------------------------------ */
  /* Markdown report                                                      */
  /* ------------------------------------------------------------------ */

  function renderMarkdownReport(report) {
    var lines = [];
    lines.push('# AI Citation Readiness Report');
    lines.push('');
    lines.push('- URL: ' + (report.url || '(not supplied)'));
    if (report.urlError) lines.push('- URL note: ' + report.urlError);
    lines.push('- Score: ' + report.score + ' / 100 - ' + report.gradeLabel);
    lines.push('- Input mode: ' + report.source);
    lines.push('- Generated: ' + (report.generatedAt || new Date().toISOString()));
    lines.push('- Engine: AI Citation Readiness Checker v' + report.version);
    lines.push('');
    lines.push('## Score breakdown');
    lines.push('');
    lines.push('| # | Check | Score | Weight | Status |');
    lines.push('|---|---|---:|---:|---|');
    for (var i = 0; i < report.items.length; i++) {
      var it = report.items[i];
      lines.push('| ' + it.num + ' | ' + it.title.replace(/\|/g, '/') + ' | ' + it.score + ' | ' + it.weight + ' | ' + it.status + ' |');
    }
    lines.push('');
    lines.push('## Details');
    for (var k = 0; k < report.items.length; k++) {
      var item = report.items[k];
      lines.push('');
      lines.push('### ' + item.num + '. ' + item.title + ' (' + item.score + '/' + item.weight + ')');
      lines.push('');
      lines.push(item.summary);
      lines.push('');
      for (var r = 0; r < item.rows.length; r++) {
        var row = item.rows[r];
        lines.push('- ' + row.label + ': ' + row.value + (row.note ? ' - ' + row.note : ''));
      }
    }
    lines.push('');
    lines.push('## Fix list (priority order)');
    lines.push('');
    if (!report.fixes.length) {
      lines.push('No fixes required.');
    } else {
      for (var f = 0; f < report.fixes.length; f++) {
        var fx = report.fixes[f];
        lines.push((f + 1) + '. [' + fx.priority + '] ' + fx.title);
        lines.push('   - Why: ' + fx.detail);
        lines.push('   - Fix: ' + fx.fix);
      }
    }
    lines.push('');
    lines.push('---');
    for (var l = 0; l < report.limits.length; l++) lines.push('- ' + report.limits[l]);
    lines.push('');
    return lines.join('\n');
  }

  /* ------------------------------------------------------------------ */
  /* Sample presets (1-click demos, work fully offline)                   */
  /* ------------------------------------------------------------------ */

  var SAMPLE_STRONG = {
    id: 'strong',
    name: 'Strong Ready Site',
    subtitle: 'Complete llms.txt, 3 JSON-LD types, FAQ and hreflang (target 92-100)',
    expectedMin: 92,
    expectedMax: 100,
    url: 'https://brightloom.example/',
    robots: [
      '# Brightloom robots.txt',
      'User-agent: OAI-SearchBot',
      'Allow: /',
      '',
      'User-agent: ChatGPT-User',
      'Allow: /',
      '',
      'User-agent: Claude-SearchBot',
      'Allow: /',
      '',
      'User-agent: PerplexityBot',
      'Allow: /',
      '',
      '# Training crawlers: blocked by policy',
      'User-agent: GPTBot',
      'Disallow: /',
      '',
      'User-agent: ClaudeBot',
      'Disallow: /',
      '',
      'User-agent: *',
      'Allow: /',
      '',
      'Sitemap: https://brightloom.example/sitemap.xml'
    ].join('\n'),
    llms: [
      '# Brightloom',
      '',
      '> Brightloom is an AI meeting-notes tool for agencies. Plans start at $29 per seat per month and summaries are ready about 2 minutes after a call ends.',
      '',
      'Base URL: https://brightloom.example/',
      '',
      '## Product',
      '',
      '- [Pricing](https://brightloom.example/pricing): Per-seat plans from $29 to $79 per month',
      '- [Product overview](https://brightloom.example/product): What Brightloom does and who it is for',
      '- [Integrations](https://brightloom.example/integrations): Notion, Slack and HubSpot exports',
      '',
      '## Comparisons',
      '',
      '- [Brightloom vs Otter](https://brightloom.example/compare/brightloom-vs-otter): Feature and price comparison',
      '- [Alternatives](https://brightloom.example/alternatives): Alternatives to Brightloom'
    ].join('\n'),
    llmsFull: [
      '# Brightloom full text',
      '',
      'Brightloom turns client calls into branded summaries. The Starter plan costs $29 per seat per month;',
      'the Agency plan costs $79 per seat per month. Agencies report 42 percent less admin time and a 4.9/5 rating',
      'across 1,200 teams. Recordings are deleted after 30 days. A 14-day free trial is available.'
    ].join('\n'),
    html: [
      '<!DOCTYPE html>',
      '<html lang="en">',
      '<head>',
      '<meta charset="utf-8">',
      '<title>Brightloom - AI Meeting Notes for Agencies</title>',
      '<meta name="description" content="Brightloom turns client calls into branded summaries in minutes. Per-seat plans from $29 per month.">',
      '<link rel="canonical" href="https://brightloom.example/">',
      '<link rel="alternate" hreflang="en" href="https://brightloom.example/">',
      '<link rel="alternate" hreflang="en-GB" href="https://brightloom.example/en-gb/">',
      '<link rel="alternate" hreflang="de" href="https://brightloom.example/de/">',
      '<link rel="alternate" hreflang="x-default" href="https://brightloom.example/">',
      '<script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"Organization","name":"Brightloom","url":"https://brightloom.example/","logo":"https://brightloom.example/logo.png"},{"@type":"SoftwareApplication","name":"Brightloom","applicationCategory":"BusinessApplication","operatingSystem":"Web","offers":{"@type":"Offer","price":"29","priceCurrency":"USD"}}]}</script>',
      '<script type="application/ld+json">{"@context":"https://schema.org","@type":"FAQPage","mainEntity":[{"@type":"Question","name":"How much does Brightloom cost?","acceptedAnswer":{"@type":"Answer","text":"Brightloom starts at $29 per seat per month."}},{"@type":"Question","name":"Can Brightloom join Google Meet calls?","acceptedAnswer":{"@type":"Answer","text":"Yes. Brightloom joins Google Meet, Zoom and Microsoft Teams calls."}},{"@type":"Question","name":"Does Brightloom store recordings?","acceptedAnswer":{"@type":"Answer","text":"Recordings are deleted after 30 days."}}]}</script>',
      '</head>',
      '<body>',
      '<header><a href="/">Brightloom</a> <a href="/pricing">Pricing</a> <a href="/compare/brightloom-vs-otter">Brightloom vs Otter</a></header>',
      '<main>',
      '<h1>Brightloom: AI meeting notes built for agencies</h1>',
      '<p>Brightloom records client calls, writes a branded summary and files the action items in your project tool. It joins Google Meet, Zoom and Microsoft Teams, then delivers a structured summary about 2 minutes after the call ends. Teams on Brightloom report 42% less admin time and a 4.9/5 rating across 1,200 agencies. Starter is $29 per seat per month and Agency is $79 per seat per month, both with a 14-day free trial. Recordings are deleted after 30 days by default.</p>',
      '<h2>How it works</h2>',
      '<p>Connect your calendar, invite the Brightloom notepad to a call, and review the summary in Notion, Slack or HubSpot. Every summary includes decisions, risks, owners and due dates, so account managers can send it to a client within minutes.</p>',
      '<h2>Common questions</h2>',
      '<h3>How much does Brightloom cost per seat?</h3>',
      '<p>Starter costs $29 per seat per month. Agency costs $79 per seat per month and adds custom templates, shared libraries and SSO.</p>',
      '<h3>Which meeting platforms does Brightloom support?</h3>',
      '<p>Google Meet, Zoom and Microsoft Teams are supported on every plan, with 12 hours of recordings included per seat each month.</p>',
      '<h3>Can I export summaries to my CRM?</h3>',
      '<p>Yes. Summaries export to Notion, Slack and HubSpot, and 7 languages are supported in the summary editor.</p>',
      '<h2>Compare Brightloom</h2>',
      '<ul>',
      '<li><a href="/compare/brightloom-vs-otter">Brightloom vs Otter</a></li>',
      '<li><a href="/alternatives">Brightloom alternatives</a></li>',
      '<li><a href="/pricing-comparison">Pricing comparison across plans</a></li>',
      '</ul>',
      '</main>',
      '</body>',
      '</html>'
    ].join('\n')
  };

  var SAMPLE_PARTIAL = {
    id: 'partial',
    name: 'Partially Ready SaaS',
    subtitle: 'Good HTML and JSON-LD, but llms.txt is a stub and hreflang and comparison links are missing (target 55-68)',
    expectedMin: 55,
    expectedMax: 68,
    url: 'https://ledgerly.example/',
    robots: [
      '# Ledgerly robots.txt',
      'User-agent: GPTBot',
      'Disallow: /',
      '',
      'User-agent: ClaudeBot',
      'Disallow: /',
      '',
      'User-agent: *',
      'Allow: /'
    ].join('\n'),
    llms: [
      '# Ledgerly',
      '',
      'Ledgerly automates invoice reconciliation for small accounting teams.'
    ].join('\n'),
    llmsFull: '',
    html: [
      '<!DOCTYPE html>',
      '<html lang="en">',
      '<head>',
      '<meta charset="utf-8">',
      '<title>Ledgerly - Invoice Reconciliation for Small Accounting Teams</title>',
      '<meta name="description" content="Ledgerly matches invoices to bank transactions automatically. Plans start at $49 per month.">',
      '<link rel="canonical" href="https://ledgerly.example/">',
      '<script type="application/ld+json">{"@context":"https://schema.org","@type":"Organization","name":"Ledgerly","url":"https://ledgerly.example/"}</script>',
      '<script type="application/ld+json">{"@context":"https://schema.org","@type":"Product","name":"Ledgerly","description":"Invoice reconciliation software for accounting teams.","offers":{"@type":"Offer","price":"49","priceCurrency":"USD"}}</script>',
      '</head>',
      '<body>',
      '<main>',
      '<h1>Ledgerly - invoice reconciliation without spreadsheet copy and paste</h1>',
      '<p>Ledgerly connects to your accounting ledger and your bank feed, then matches every invoice to its payment automatically. Accounting teams close the month 38% faster and catch 96% of duplicate invoices before they are paid. Solo plans start at $49 per month and team plans at $99 per month for up to 5 seats. Onboarding takes about 20 minutes and includes a 30-day free trial.</p>',
      '<h2>Features</h2>',
      '<p>Automatic matching, duplicate detection, audit trails and one-click exports to Xero and QuickBooks. Every match is logged with a timestamp and a confidence score so reviewers can approve or reject it in a single queue.</p>',
      '<h2>Questions</h2>',
      '<h3>How long does onboarding take?</h3>',
      '<p>Most teams connect their ledger and bank feed in about 20 minutes and see their first matched invoices on the same day.</p>',
      '<h3>Does Ledgerly replace my accounting software?</h3>',
      '<p>No. Ledgerly sits on top of Xero and QuickBooks and writes a reconciliation report back to the ledger after review.</p>',
      '</main>',
      '</body>',
      '</html>'
    ].join('\n')
  };

  var SAMPLE_BLOCKED = {
    id: 'blocked',
    name: 'Blocked / SPA Site',
    subtitle: 'Wildcard Disallow blocks every AI crawler and the page is an empty JavaScript shell (target 15-30)',
    expectedMin: 15,
    expectedMax: 30,
    url: 'https://nimbus-app.example/',
    robots: [
      'User-agent: *',
      'Disallow: /'
    ].join('\n'),
    llms: '',
    llmsFull: '',
    html: [
      '<!DOCTYPE html>',
      '<html lang="en">',
      '<head>',
      '<meta charset="utf-8">',
      '<title>Nimbus</title>',
      '<script type="application/ld+json">{"@context":"https://schema.org","@type":"Organization","name":"Nimbus","url":"https://nimbus-app.example/"}</script>',
      '<script type="application/ld+json">{"@context":"https://schema.org","@type":"WebApplication","name":"Nimbus","applicationCategory":"BusinessApplication","operatingSystem":"Web"}</script>',
      '</head>',
      '<body>',
      '<div id="root"></div>',
      '<noscript>You need to enable JavaScript to run this app.</noscript>',
      '<script src="/static/js/main.8f2c1a.js"></script>',
      '<footer><a href="/compare">Compare plans</a></footer>',
      '</body>',
      '</html>'
    ].join('\n')
  };

  var SAMPLES = [SAMPLE_STRONG, SAMPLE_PARTIAL, SAMPLE_BLOCKED];

  function getSample(id) {
    for (var i = 0; i < SAMPLES.length; i++) if (SAMPLES[i].id === id) return SAMPLES[i];
    return null;
  }

  /* ------------------------------------------------------------------ */
  /* Export                                                               */
  /* ------------------------------------------------------------------ */

  return {
    VERSION: VERSION,
    WEIGHTS: WEIGHTS,
    ITEM_ORDER: ITEM_ORDER,
    ITEM_TITLES: ITEM_TITLES,
    BOTS: BOTS,
    GRADE_BANDS: GRADE_BANDS,
    SAMPLES: SAMPLES,
    getSample: getSample,
    normalizeUrl: normalizeUrl,
    parseRobots: parseRobots,
    selectGroups: selectGroups,
    evaluateBot: evaluateBot,
    ruleMatches: ruleMatches,
    patternLength: patternLength,
    agentToken: agentToken,
    normalizePercent: normalizePercent,
    stripNoise: stripNoise,
    visibleText: visibleText,
    countWords: countWords,
    extractTitle: extractTitle,
    extractMetaDescription: extractMetaDescription,
    extractH1: extractH1,
    extractHeadings: extractHeadings,
    extractJsonLd: extractJsonLd,
    extractHreflang: extractHreflang,
    extractAnchors: extractAnchors,
    extractComparisonLinks: extractComparisonLinks,
    findFacts: findFacts,
    extractQuestions: extractQuestions,
    analyzeLlms: analyzeLlms,
    analyze: analyze,
    gradeFor: gradeFor,
    asciiSafeJson: asciiSafeJson,
    deriveSiteInfo: deriveSiteInfo,
    buildLlmsTemplate: buildLlmsTemplate,
    buildJsonLdTemplate: buildJsonLdTemplate,
    buildJsonLdProductTemplate: buildJsonLdProductTemplate,
    buildRobotsTemplate: buildRobotsTemplate,
    renderMarkdownReport: renderMarkdownReport
  };
});
