/* The Art of Writing: opening film.
   One continuous ~37 s scene on a 1280x800 sheet of paper scaled to the stage, drawn like a manuscript under
   edit: the result first; then Section 5's one-shot paper (one prompt, a run log ticking off its steps, the 14
   typeset pages); then a replay in which an agent types a draft page, the style sheet is dealt out as
   index cards, the page is copy-edited in red and blue pencil from those cards, and the detector's grade changes.
   Driven by one requestAnimationFrame clock; every state is a function of time.
   Mounts into <div id="pbc-film" class="pbc-film">; does nothing if it is absent.
   Every number is measured in the post or counted in the skill's own files; the draft paragraph is invented,
   and the skill's checker flags 4 habits in it before the edit and none after. */
(function () {
  'use strict';
  var root = document.getElementById('pbc-film');
  if (!root || root.dataset.pbcFilm) return;
  root.dataset.pbcFilm = '1';

  var WW = 1280;
  // Pangram 4.1, mean over the four papers of Section 3: [AI, AI-assisted, human] % of the text
  var PANGRAM = {plain: [83.5, 10.5, 6], skill: [26, 3.25, 70.75]};
  // GLTR rank of each word under GPT-Neo-2.7B: a top 10, b top 100, c top 1,000, d beyond; the first word has none
  var GEN = 'In recent:a years:a ,:a large:b language:d models:a have:a achieved:a remarkable:a success:a across:a a:a wide:a range:a of:a natural:a language:a processing:a tasks:a .:a';
  // the skill's own files: phrase-bank tiers (assets/lexicon) and uses in the source papers (tools/ps.py)
  var TIERS = [['core', 659, '常用', 'core'], ['occ', 440, '偶用', 'occasional'], ['ret', 71, '已弃用', 'retired'],
    ['ref', 75, '仅参考', 'ref-only'], ['ban', 27, '禁用', 'banned']];
  var FREQ = [['specifically', 48], ['however', 43], ['moreover', 34], ['furthermore', 5, 1]];
  var CHAIN = [['共同设计', 'shared design'], ['它没达到的标准', 'the standard it misses'], ['两个缺陷', 'two drawbacks'],
    ['否定它的核心想法', 'a key idea negating it']];
  var HAB_CARD = [[', so', 'Therefore,'], ['every', 'each'], ['X, not Y', 'rather than']];
  // the copy-edit: [source card, local time in the rewrite chapter, row of the card it cites (-1: the whole card)]
  var EDITS = [[1, 800, -1], [3, 2250, 0], [2, 3500, 0], [3, 4700, 1], [3, 5850, -1], [3, 7000, -1]];
  var TOOLS_LIT = [7700, 8900];               // the checker's card, once the last habit is gone
  var HABIT_EDITS = [1, 3, 4, 5];
  var PARTS_AT = [[686, 84], [958, 84], [686, 302], [958, 302], [686, 520], [958, 520]];
  var PARTS_ROT = [-1.4, 1.1, 0.8, -1.0, -0.7, 1.3];
  // Section 5: the first sentence of the one-shot prompt (Figure A5, verbatim), the run's steps in the post's order,
  // and the 14 pages of the paper it typeset
  var PROMPT = 'You are writing a complete ICML submission from scratch, in one session, with the paper-writing skill \u2026';
  var STEPS = [['选定想法', 'chose an idea', ''], ['写代码', 'wrote the code', 'code/'], ['下载数据', 'downloaded the data', 'data/'],
    ['训练两个网络', 'trained two networks', 'CPU'], ['跑实验', 'ran the experiments', 'results/'], ['画图', 'drew the figures', 'figures/'],
    ['上网逐条核对参考文献', 'checked each reference online', 'web'], ['用 ICML 2027 模板排版', 'typeset it in ICML 2027', 'PDF']];
  var NPG = 14, PG_W = 100, PG_H = PG_W * 1812 / 1400;
  var me = document.currentScript, vq = me && /\?v=[^&#]+/.exec(me.src);
  var PG_URL = '/blog/2026/paper-skill-ai-detection/assets/oneshot/film-p', PG_Q = vq ? vq[0] : '';
  function pgAt(i) { return [680 + (i % 5) * (PG_W + 11), 190 + Math.floor(i / 5) * (PG_H + 12)]; }
  var S0 = 2000, SD = 530;                    // the run log: step i ticks at S0 + i * SD

  // the film opens on the result, shows the one-shot paper, then replays how the draft reached the result
  var CH = [
    {id: 'open', zh: '先看结果', en: 'The result first', seg: 'Result', dur: 6000},
    {id: 'oneshot', zh: '高级用法', en: 'Advanced usage', seg: 'Advanced', kzh: '高级用法：一次写完一篇论文', ken: 'Advanced usage: a whole paper in one run', dur: 10200},
    {id: 'skill', zh: '风格手册', en: 'The style sheet', seg: 'The skill', dur: 5600},
    {id: 'rewrite', zh: '按手册改稿', en: 'Editing by the style sheet', seg: 'Edit', dur: 9000},
    {id: 'results', zh: '回到结果', en: 'Back to the result', seg: 'Result', dur: 6000}
  ];
  var IX = {};
  CH.forEach(function (c, i) { IX[c.id] = i; });
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function counter(i) { return pad2(i + 1) + ' / ' + pad2(CH.length); }
  var TOTAL = 0;
  CH.forEach(function (c) { c.start = TOTAL; TOTAL += c.dur; });
  var POSTER_T = 4000;                       // the result in full: the cover frame of the videos
  var SUMMARY_T = CH[IX.results].start + CH[IX.results].dur - 400;

  var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------- helpers ----------
  function bi(zh, en) { return '<span class="zh">' + zh + '</span><span class="en">' + en + '</span>'; }
  function clamp01(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
  function easeOut(p) { return 1 - Math.pow(1 - p, 3); }
  function easeInOut(p) { return p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2; }
  function prog(lt, a, b, ease) { var p = clamp01((lt - a) / (b - a)); return ease ? ease(p) : p; }
  function lerp(a, b, p) { return a + (b - a) * p; }
  function q(sel, el) { return (el || root).querySelector(sel); }
  function qa(sel, el) { return Array.prototype.slice.call((el || root).querySelectorAll(sel)); }
  function isEn() { return document.body.classList.contains('lang-en'); }
  function setStyle(el, k, v) { var key = '_s' + k; if (el[key] !== v) { el[key] = v; el.style.setProperty(k, v); } }
  function setAttr(el, k, v) { var key = '_a' + k; if (el[key] !== v) { el[key] = v; el.setAttribute(k, v); } }
  function setText(el, s) { s = String(s); if (el._t !== s) { el._t = s; el.textContent = s; } }
  // place a world element: position, rotation and opacity in one transform
  function place(el, x, y, r, o, s) {
    var tr = 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px)' + (r ? ' rotate(' + r.toFixed(2) + 'deg)' : '') + (s && s !== 1 ? ' scale(' + s.toFixed(4) + ')' : '');
    setStyle(el, 'transform', tr);
    setStyle(el, 'opacity', (Math.round(o * 1000) / 1000).toString());
    setStyle(el, 'visibility', o > 0.002 ? 'visible' : 'hidden');
  }
  // a sheet laid down on the desk: it slides in from (dx, dy) and settles
  function laid(el, x, y, r, lt, at, dur, outLt, outAt, dx, dy) {
    var p = prog(lt, at, at + (dur || 700), easeOut), o = outLt == null ? 0 : prog(outLt, outAt, outAt + 450, easeInOut);
    place(el, x + (1 - p) * (dx || 0) + o * 16, y + (1 - p) * (dy == null ? 26 : dy), r * (0.4 + 0.6 * p), Math.min(p, 1 - o));
  }
  function fmtTime(ms) {
    var s = Math.floor(ms / 1000);
    return (s < 600 ? '0' : '') + Math.floor(s / 60) + ':' + (s % 60 < 10 ? '0' : '') + (s % 60);
  }
  var ARROW = '<svg class="pbc-film__arrow" viewBox="0 0 34 12" aria-hidden="true"><path d="M1 6h30M26 1.5 31.5 6 26 10.5" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>';

  // ---------- markup ----------
  function toks(s, cls) {
    return s.split(' ').map(function (t, i) {
      var j = t.lastIndexOf(':'), w = j > 0 ? t.slice(0, j) : t, b = j > 0 ? t.slice(j + 1) : '';
      return (i && !/^[.,]$/.test(w) ? ' ' : '') + '<span class="' + cls + (b ? ' is-' + b : '') + '">' + w + '</span>';
    }).join('');
  }
  function wrapWords(s) {
    return s.split(' ').map(function (w) { return w ? '<span class="pbc-film__w">' + w + '</span>' : ''; }).join(' ');
  }
  function edit(i, old, neu, gltr) {
    return '<span class="pbc-film__ed" data-ed="' + i + '"><s>' + (gltr ? toks(GEN, 'pbc-film__w pbc-film__tok') : wrapWords(old)) + '</s><b>' + neu + '</b></span>';
  }
  var DRAFT =
    edit(0, '', 'Data filtering has emerged as an effective way to train large language models on less data.', true) + ' ' +
    wrapWords('We filter the training data once') + edit(1, ', so', '. Therefore,') + ' ' + wrapWords('the model never revisits a hard example.') + ' ' +
    edit(2, 'We', 'Specifically, we') + ' ' + wrapWords('score') + ' ' + edit(3, 'every', 'each') + ' ' + wrapWords('example with a fixed proxy.') + ' ' +
    edit(4, 'We show that this score amounts to', 'This score is equivalent to') + ' ' + wrapWords('a curriculum.') + ' ' +
    edit(5, 'We therefore', 'As a result, we') + ' ' + wrapWords('keep only the top of the ranking.');

  function part(i, zh, en, szh, sen, vis) {
    return '<div class="pbc-film__part pbc-film__icard" data-part="' + i + '"><span class="pbc-film__itab">' + pad2(i + 1) + '</span>' +
      '<div class="pbc-film__pname">' + bi(zh, en) + '</div>' +
      '<div class="pbc-film__pstat">' + bi(szh, sen) + '</div>' +
      '<div class="pbc-film__pvis">' + vis + '</div></div>';
  }
  function parts() {
    return [
      part(0, '论证链', 'Argument chain', '先写 8–10 条论断', '8–10 claims first',
        '<ol class="pbc-film__chain">' + CHAIN.map(function (c, j) { return '<li data-chain="' + j + '">' + bi(c[0], c[1]) + '</li>'; }).join('') + '</ol>'),
      part(1, '短语库', 'Phrase bank', '1,272 条原文短语', '1,272 attested phrases',
        '<span class="pbc-film__stack pbc-film__tiers" data-stack="tiers">' + TIERS.map(function (t) { return '<i class="is-' + t[0] + '"></i>'; }).join('') + '</span>' +
        '<div class="pbc-film__tierlg" data-tierlg>' + TIERS.map(function (t) {
          return '<span><i class="is-' + t[0] + '"></i>' + bi(t[2], t[3]) + ' <b>' + t[1] + '</b></span>';
        }).join('') + '</div>'),
      part(2, '词频', 'Word frequency', '人类论文中的词数', 'word counts in human papers',
        '<div class="pbc-film__freq">' + FREQ.map(function (f, j) {
          return '<div class="pbc-film__frow' + (f[2] ? ' is-ban' : '') + '" data-frow="' + j + '"><span>' + f[0] + '</span>' +
            '<span class="pbc-film__ftrack"><i data-fw="' + (f[1] / FREQ[0][1] * 100).toFixed(1) + '"></i>' +
            (f[2] ? '<em>' + bi('禁用', 'banned') + '</em>' : '') + '</span><b>' + f[1] + '</b></div>';
        }).join('') + '</div>'),
      part(3, '口癖', 'Habits to avoid', '27 种口癖及改法', '27 habits + fixes',
        '<div class="pbc-film__hab">' + HAB_CARD.map(function (h, j) {
          return '<div data-hcard="' + j + '"><s>' + h[0] + '</s>' + ARROW + '<span>' + h[1] + '</span></div>';
        }).join('') + '</div>'),
      part(4, '句子规则', 'Sentence rules', '15 项句子检查', '15 sentence checks',
        '<div class="pbc-film__shape">' +
          [['front', '前置', 'front'], ['sv', '主谓', 'S + V'], ['rest', '细节 →', 'details →'], ['point', '重点', 'point']].map(function (b, j) {
            return '<span class="is-' + b[0] + '" data-shape="' + j + '">' + bi(b[1], b[2]) + '</span>';
          }).join('') + '</div>' +
        '<div class="pbc-film__shapecap" data-shape="4">' + bi('前置 ≤ 10 词 · 句长中位 20 词', 'front ≤ 10 words · median 20 words') + '</div>'),
      part(5, '工具', 'Tools', '查短语 · 查草稿', 'lookup · checker',
        '<div class="pbc-film__term">' +
          '<div data-term="0"><code data-code="ps.py &quot;to this end&quot;"></code><span>' + bi('多数论文都用 · 常用', 'most papers · core') + '</span></div>' +
          '<div data-term="1"><code data-code="check_paper.py"></code><span>' + bi('逐行标出口癖', 'flags habits by line') + '</span></div>' +
        '</div>')
    ].join('');
  }
  var RING_C = 2 * Math.PI * 70;
  function ringSvg() {
    return '<svg class="pbc-film__ring" viewBox="0 0 180 180" aria-hidden="true"><g transform="rotate(-90 90 90)">' +
      '<circle cx="90" cy="90" r="70" class="is-track"/>' +
      ['ai', 'as', 'hu'].map(function (k) { return '<circle cx="90" cy="90" r="70" class="is-' + k + '" data-arc="' + k + '"/>'; }).join('') +
      '</g></svg>';
  }
  var hlZh = ['写作的艺术：', '装备精心设计的 skill，', '写作智能体能', '<em>骗过 AI 检测</em>'];
  var hlEn = 'The Art of Writing: Agents with Well-Curated Skills Can'.split(' ').concat(['<em>Cheat AI Detectors</em>']);
  function hlWords(list) {
    return list.map(function (w) {
      var em = w.indexOf('<em>') === 0;
      return '<span class="pbc-film__hw' + (em ? ' is-em' : '') + '">' + w.replace(/<\/?em>/g, '') + '</span>';
    }).join('<wbr>');
  }

  root.innerHTML =
    '<p class="pbc-film__sr">' + bi('开场影片：先看结果；然后，一个智能体只凭一段提示词写成一篇完整的论文；最后回放它怎样写出一页草稿，再按风格手册改稿。', 'Opening film: the result first; then an agent writes a complete paper from a single prompt; then a replay of how it writes a draft page and copy-edits it by the style sheet.') + '</p>' +
    '<div class="pbc-film__stage" aria-hidden="true"><div class="pbc-film__world">' +
      '<div class="pbc-film__desk"></div>' +
      '<div class="pbc-film__colophon" data-colo>' + bi('写作的艺术 · 盛乐恒、张岸、王翔', 'The Art of Writing · Leheng Sheng, An Zhang, Xiang Wang') + '</div>' +
      '<div class="pbc-film__kick" data-kick><b>§</b><span></span></div>' +
      '<div class="pbc-film__replay" data-replay><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5.2 8.5A8 8 0 1 1 4 12"/><path d="M4.4 3.8v5.1h5.1"/></svg>' +
        '<span>' + bi('回放', 'Replay') + '</span></div>' +
      // headline
      '<div class="pbc-film__hl" data-hl>' +
        '<span class="pbc-film__over" data-hlk>' + bi('写论文的 skill · AI 检测', 'Paper-writing skill · AI detection') + '</span>' +
        '<p class="pbc-film__headline"><span class="zh">' + hlWords(hlZh) + '</span><span class="en">' + hlWords(hlEn) + '</span></p>' +
      '</div>' +
      // the manuscript page
      '<div class="pbc-film__page" data-draft>' +
        '<div class="pbc-film__phead"><span class="pbc-film__psec">1&nbsp;&nbsp;Introduction</span><span class="pbc-film__pmeta">draft · Opus 5.5<em data-skillchip> + skill</em></span></div>' +
        '<div class="pbc-film__pbody"><div class="pbc-film__lnum" data-lnum></div>' +
          '<p class="pbc-film__para" lang="en">' + DRAFT + '<span class="pbc-film__caret" data-caret></span></p></div>' +
        '<div class="pbc-film__tally" data-dfoot><code>check_paper.py</code><span class="pbc-film__marks">' +
          HABIT_EDITS.map(function (e) { return '<i data-mark="' + e + '"></i>'; }).join('') + '</span><span data-hcount></span></div>' +
      '</div>' +
      // the detector's report slip
      '<div class="pbc-film__slip pbc-film__report" data-gauge>' +
        '<div class="pbc-film__shead"><span>Pangram 4.1</span><span data-gwho></span></div>' +
        '<div class="pbc-film__rbody">' + ringSvg() +
          '<div class="pbc-film__rnum"><s data-gold>' + Math.round(PANGRAM.plain[0] + PANGRAM.plain[1]) + '%</s><b data-gnum>0%</b><span>' + bi('判为 AI 或 AI 辅助', 'AI or AI-assisted') + '</span></div>' +
          '<div class="pbc-film__rlg"><span><i class="is-ai"></i>' + bi('AI 生成', 'AI') + '</span><span><i class="is-as"></i>' + bi('AI 辅助', 'AI-assisted') + '</span><span><i class="is-hu"></i>' + bi('人写', 'human') + '</span></div>' +
        '</div>' +
      '</div>' +
      // the style sheet: a deck of index cards
      '<div class="pbc-film__deck pbc-film__icard" data-folder><span class="pbc-film__itab">' + bi('手册', 'style sheet') + '</span>' +
        '<div class="pbc-film__pname">' + bi('风格手册', 'The style sheet') + '</div>' +
        '<div class="pbc-film__pstat">ml-academic-paper-writer/</div>' +
        [['SKILL.md', '写作流程 8 步', 'workflow in 8 steps'], ['references/', '12 份写作指南', '12 writing guides'], ['assets/lexicon/', '1,272 条短语', '1,272 phrases'],
         ['tools/ps.py', '短语查询', 'phrase lookup'], ['scripts/check_paper.py', '草稿检查器', 'draft checker'], ['templates/', 'LaTeX · TikZ · 表格', 'LaTeX · TikZ · tables']].map(function (f) {
          return '<div class="pbc-film__frow2"><code>' + f[0] + '</code><span>' + bi(f[1], f[2]) + '</span></div>';
        }).join('') +
      '</div>' +
      parts() +
      // advanced usage: the prompt, the run log, and the paper's pages
      '<div class="pbc-film__slip pbc-film__prompt" data-prompt>' +
        '<div class="pbc-film__shead"><span>' + bi('一段提示词', 'One prompt') + '</span><span>Claude Code · Opus 5.5 + skill</span></div>' +
        '<p class="pbc-film__ptext" lang="en"><span data-ptext></span><i class="pbc-film__pcaret" data-pcaret></i></p>' +
      '</div>' +
      '<div class="pbc-film__slip pbc-film__runlog" data-runlog>' +
        '<div class="pbc-film__shead"><span>' + bi('运行记录', 'Run log') + '</span><span>' + bi('只有 CPU 的 Mac', 'CPU-only Mac') + '</span></div>' +
        '<ol class="pbc-film__steps">' + STEPS.map(function (st, i) {
          return '<li data-step="' + i + '"><svg class="pbc-film__tick" viewBox="0 0 18 18" aria-hidden="true"><rect x="1" y="1" width="16" height="16" rx="2"/>' +
            '<path d="M4 9.6 7.6 13.2 14.6 4.4" pathLength="1"/></svg><span>' + bi(st[0], st[1]) + '</span><code>' + st[2] + '</code></li>';
        }).join('') + '</ol>' +
        '<div class="pbc-film__runbar"><i data-runbar></i></div>' +
      '</div>' +
      Array.apply(null, Array(NPG)).map(function (x, i) {
        return '<div class="pbc-film__pg" data-pg="' + i + '"><img src="' + PG_URL + pad2(i + 1) + '.webp' + PG_Q + '" alt="" width="200" height="259"></div>';
      }).join('') +
      '<div class="pbc-film__pgbig" data-pgbig><img src="' + PG_URL + '01-lg.webp' + PG_Q + '" alt="" width="640" height="828"></div>' +
      '<div class="pbc-film__stamp" data-stamp><b>' + bi('一次运行', 'One run') + '</b><span>' + bi('无人工干预', 'No human intervention') + '</span></div>' +
      '<div class="pbc-film__runsum" data-runsum>' + bi('14 页 · 约 82 分钟 · 209 轮 · 19.91 美元', '14 pages · about 82 minutes · 209 turns · $19.91') + '</div>' +
      // pencil leads from the cited card to the edited words
      '<svg class="pbc-film__leads" viewBox="0 0 1280 800" width="1280" height="800" aria-hidden="true">' +
        EDITS.map(function (e, i) { return '<path data-lead="' + i + '" pathLength="1"/><ellipse data-ring="' + i + '" pathLength="1"/>'; }).join('') +
      '</svg>' +
    '</div></div>' +
    '<div class="pbc-film__bar">' +
      '<button type="button" class="pbc-film__play"></button>' +
      '<span class="pbc-film__now"></span>' +
      '<div class="pbc-film__segs" role="group">' + CH.map(function (c, i) {
        return '<button type="button" class="pbc-film__seg" style="flex:' + c.dur + ' 1 auto" data-seg="' + i + '">' +
          '<span class="pbc-film__track"><span class="pbc-film__fill"></span></span>' +
          '<span class="pbc-film__seglabel">' + bi(c.segZh || c.zh, c.seg || c.en) + '</span></button>';
      }).join('') + '</div>' +
      '<span class="pbc-film__time"></span>' +
    '</div>';

  var stage = q('.pbc-film__stage'), world = q('.pbc-film__world');
  var coloEl = q('[data-colo]');
  var kickEl = q('[data-kick]'), kickTxt = kickEl.lastChild;
  var replayEl = q('[data-replay]'), replayIcon = replayEl.firstChild;
  var hlEl = q('[data-hl]'), hlKick = q('[data-hlk]');
  var hwEls = {zh: qa('.pbc-film__headline .zh .pbc-film__hw'), en: qa('.pbc-film__headline .en .pbc-film__hw')};
  var pageEl = q('[data-draft]'), para = q('.pbc-film__para'), lnum = q('[data-lnum]'), caret = q('[data-caret]');
  var dfoot = q('[data-dfoot]'), hcount = q('[data-hcount]'), skillChip = q('[data-skillchip]'), marks = qa('[data-mark]');
  var typeEls = qa('.pbc-film__para .pbc-film__w');
  var edEls = qa('[data-ed]');
  var gaugeEl = q('[data-gauge]'), gnum = q('[data-gnum]'), gold = q('[data-gold]'), gwho = q('[data-gwho]');
  var arcs = {ai: q('[data-arc="ai"]'), as: q('[data-arc="as"]'), hu: q('[data-arc="hu"]')};
  var deckEl = q('[data-folder]');
  var partEls = qa('[data-part]'), chainEls = qa('[data-chain]'), tierLg = q('[data-tierlg]');
  var tierParts = qa('[data-stack="tiers"] i');
  var frowEls = qa('[data-frow]'), hcardEls = qa('[data-hcard]'), shapeEls = qa('[data-shape]'), termEls = qa('[data-term]');
  var leadEls = qa('[data-lead]'), ringEls = qa('[data-ring]');
  var promptEl = q('[data-prompt]'), ptextEl = q('[data-ptext]'), pcaretEl = q('[data-pcaret]'), runEl = q('[data-runlog]'), runBar = q('[data-runbar]');
  var stepEls = qa('[data-step]'), tickEls = qa('.pbc-film__tick path'), pgEls = qa('[data-pg]'), pgBig = q('[data-pgbig]');
  var stampEl = q('[data-stamp]'), runSum = q('[data-runsum]');
  var playBtn = q('.pbc-film__play');
  var segs = qa('.pbc-film__seg');
  var segsBox = q('.pbc-film__segs');
  var timeEl = q('.pbc-film__time');
  var nowEl = q('.pbc-film__now');

  // ---------- the sheet, scaled to the stage ----------
  // Wide films show the whole 1280x800 sheet. Narrow films (<= 700 px, a 4:5 stage) show a 640-wide window of it
  // that pans between the manuscript on the left and the detectors and the style sheet on the right.
  var scale = 0, narrow = false;
  function fit() {
    narrow = root.clientWidth <= 700;
    var s = stage.clientWidth / (narrow ? WW / 2 : WW);
    if (s) scale = s;
  }
  function L(id) { return t - CH[IX[id]].start; }
  function camera() {
    if (!narrow) return 0;
    var k, tO = L('open'), tA = L('oneshot'), tS = L('skill'), tR = L('rewrite'), tRe = L('results');
    if (t < CH[IX.oneshot].start) k = tO < 4300 ? prog(tO, 2500, 3100, easeInOut) : 1 - prog(tO, 4900, 5500, easeInOut);
    else if (t < CH[IX.skill].start) k = prog(tA, 5800, 6500, easeInOut) - prog(tA, 9300, 9900, easeInOut);
    else if (t < CH[IX.rewrite].start) k = prog(tS, 1500, 2100, easeInOut);
    else if (t < CH[IX.results].start) k = 1 - prog(tR, 0, 800, easeInOut);
    else k = prog(tRe, 400, 1200, easeInOut);
    return 640 * k;
  }
  // an element's box in sheet coordinates
  function box(el) {
    var w = world.getBoundingClientRect(), r = el.getBoundingClientRect();
    return {x: (r.left - w.left) / scale, y: (r.top - w.top) / scale, w: r.width / scale, h: r.height / scale};
  }

  // ---------- scene (a pure function of the film time t) ----------
  function ringSet(v) {
    var a = v[0] / 100, b = v[1] / 100, c = v[2] / 100;
    [['ai', 0, a], ['as', a, b], ['hu', a + b, c]].forEach(function (x) {
      setStyle(arcs[x[0]], 'stroke-dasharray', (x[2] * RING_C).toFixed(2) + ' ' + RING_C.toFixed(2));
      setStyle(arcs[x[0]], 'stroke-dashoffset', (-x[1] * RING_C).toFixed(2));
    });
  }
  function scene() {
    var tO = L('open'), tA = L('oneshot'), tS = L('skill'), tR = L('rewrite'), tRe = L('results');
    var cur = chapterAt(Math.min(t, TOTAL - 1)), cam = camera();
    setStyle(world, 'transform', 'translate(' + (-cam * scale).toFixed(2) + 'px,0) scale(' + scale.toFixed(5) + ')');
    place(coloEl, (narrow ? cam + 320 : 640) - 300, 760, 0, 1);

    // section mark (top left; narrow films show the chapter name under the stage instead)
    var ko = !narrow && cur >= 1 ? Math.min(prog(t - CH[cur].start, 150, 600), cur === CH.length - 1 ? 1 : 1 - prog(t - CH[cur].start, CH[cur].dur - 300, CH[cur].dur)) : 0;
    if (kickEl._k !== cur) { kickEl._k = cur; kickTxt.innerHTML = (cur + 1) + '&nbsp;&nbsp;' + bi(CH[cur].kzh || CH[cur].zh, CH[cur].ken || CH[cur].en); }
    place(kickEl, 64, 148, 0, ko);

    var inOpen = t < CH[IX.oneshot].start, inShot = !inOpen && t < CH[IX.skill].start;
    var typing = t >= CH[IX.skill].start && t < CH[IX.rewrite].start, exitO = inOpen ? prog(tO, 4900, 5500, easeInOut) : 0;
    // the replay mark: drawn as the one-shot paper is put away, kept until the replay reaches the result again
    var rp = inOpen ? 0 : inShot ? prog(tA, 9500, 9900) : t < CH[IX.results].start ? 1 : 1 - prog(tRe, 0, 500);
    place(replayEl, narrow ? cam + 420 : 1050, 38, 0, rp);
    setStyle(replayIcon, 'transform', 'rotate(' + (-prog(t, CH[IX.skill].start - 1000, CH[IX.skill].start + 700) * 720).toFixed(1) + 'deg)');

    // headline (the result-first opening only)
    place(hlEl, narrow ? 40 : 64, 46 - 18 * prog(tO, 4900, 5400), 0, inOpen ? 1 - easeOut(prog(tO, 4900, 5400)) : 0);
    setStyle(hlKick, 'opacity', prog(tO, 0, 400).toFixed(3));
    ['zh', 'en'].forEach(function (lang) {
      var ws = hwEls[lang], gap = 900 / ws.length;
      ws.forEach(function (w, i) {
        var p = prog(tO, 150 + i * gap, 650 + i * gap, easeOut);
        setStyle(w, 'opacity', p.toFixed(3));
        setStyle(w, 'transform', 'translateY(' + ((1 - p) * 10).toFixed(1) + 'px)');
      });
    });

    // the manuscript page: laid down at the start, put away for the one-shot paper, laid down again for the replay;
    // the opening lowers it and the slip to clear the headline
    var pIn = prog(tO, 250, 950, easeOut), pBack = prog(tS, 0, 600, easeOut), dropO = inOpen ? 1 : 0;
    var pX = narrow ? 20 : 56, pY = 206 + (narrow ? 76 : 30) * dropO;
    if (inOpen) place(pageEl, pX - 40 * exitO, pY + (1 - pIn) * 30 + 14 * exitO, -0.6 * (1 - pIn) - 1.2 * exitO, pIn * (1 - exitO));
    else place(pageEl, pX, pY + (1 - pBack) * 30, -0.6 * (1 - pBack), pBack);
    // the opening shows the whole edited draft; the replay types the original again
    var nAll = typeEls.length;
    var nShow = inOpen ? nAll : inShot ? 0 : typing ? Math.round(nAll * prog(tS, 200, 1500)) : nAll;
    typeEls.forEach(function (w, i) { setStyle(w, 'opacity', i < nShow ? '1' : '0'); });
    var blink = typing && tS < 1800 && !(Math.floor(t / 420) % 2);
    typeEls.forEach(function (w, i) { w.classList.toggle('is-caret', blink && i === nShow - 1); });
    setStyle(caret, 'opacity', blink && nShow === 0 ? '1' : '0');
    var lines = Math.max(1, Math.round(para.offsetHeight / 34.02));
    if (lnum._n !== lines) { lnum._n = lines; for (var s = '', k = 1; k <= lines; k++) s += k + '<br>'; lnum.innerHTML = s; }
    var withSkill = inOpen ? prog(tO, 1100, 1400) : prog(tS, 2600, 3000);
    setStyle(skillChip, 'opacity', withSkill.toFixed(3));
    var footOn = inOpen ? tO >= 1100 : tS >= 3600;
    setStyle(dfoot, 'display', footOn ? 'flex' : 'none');
    setStyle(dfoot, 'opacity', (inOpen ? prog(tO, 1100, 1400) : prog(tS, 3600, 4000)).toFixed(3));
    // the copy-edit: red pencil strikes the old words, blue ink writes the new ones; the opening runs it at speed
    function edState(i) {
      if (inOpen) {
        var a = 1300 + i * 300;
        return {strike: prog(tO, a, a + 150), swap: tO >= a + 250, fresh: tO >= a + 250 ? 1 - prog(tO, a + 250, a + 1600) : 0};
      }
      if (t < CH[IX.rewrite].start) return {strike: 0, swap: false, fresh: 0};
      var at = EDITS[i][1];
      return {strike: prog(tR, at, at + 350), swap: tR >= at + 700, fresh: tR >= at + 700 ? 1 - prog(tR, at + 700, at + 2600) : 0};
    }
    var eds = EDITS.map(function (e, i) { return edState(i); });
    edEls.forEach(function (ed, i) {
      var st = eds[i], s = ed.firstChild, b = ed.lastChild;
      setStyle(s, 'text-decoration-color', 'rgba(184,50,42,' + st.strike.toFixed(3) + ')');
      setStyle(s, 'color', st.strike > 0 ? 'rgba(150,40,34,' + (0.5 + 0.5 * st.strike).toFixed(3) + ')' : '');
      setStyle(s, 'display', st.swap ? 'none' : '');
      setStyle(b, 'display', st.swap ? 'inline' : 'none');
      setStyle(b, 'text-decoration-color', 'rgba(42,78,143,' + (0.55 * st.fresh).toFixed(3) + ')');
    });
    var left = 0;
    HABIT_EDITS.forEach(function (e, j) {
      marks[j].classList.toggle('is-done', eds[e].swap);
      if (!eds[e].swap) left++;
    });
    setText(hcount, left ? (isEn() ? left + (left === 1 ? ' habit' : ' habits') : left + ' 处口癖') : (isEn() ? '✓ no habits' : '✓ 没有口癖'));
    hcount.classList.toggle('is-ok', !left);

    // the detector's report slip: laid in the opening, put away with the page, back for the result
    var results = t >= CH[IX.results].start, inSkill = !inOpen && !results;
    var gx = 716, gy, gs = 1, gr = 1.2, go;
    if (inOpen) {
      var gIn = prog(tO, 400, 1100, easeOut);
      gy = 206 + (narrow ? 0 : 30) * dropO + (1 - gIn) * 26 - 10 * exitO; go = gIn * (1 - exitO); gx += 40 * exitO; gr += 1.2 * exitO;
    } else if (inSkill) {
      gy = 206; go = 0;
    } else {
      var gBack = prog(tRe, 200, 900, easeOut);
      gy = 92 + (1 - gBack) * 26; gr = 0.8; go = gBack;
    }
    place(gaugeEl, gx, gy, gr, go, gs);
    var fill, toSkill;
    if (inOpen) { fill = prog(tO, 600, 1300, easeOut); toSkill = prog(tO, 2700, 3600, easeInOut); }
    else if (inSkill) { fill = 0; toSkill = 0; }
    else { fill = prog(tRe, 300, 1100, easeOut); toSkill = prog(tRe, 1300, 3300, easeInOut); }
    var v = PANGRAM.plain.map(function (x, i) { return lerp(x, PANGRAM.skill[i], toSkill) * fill; });
    ringSet(v);
    setText(gnum, Math.round(v[0] + v[1]) + '%');
    var goOld = inOpen ? prog(tO, 3600, 3800) : results ? prog(tRe, 3300, 3700) : 0;
    var gsOld = inOpen ? prog(tO, 3700, 3950) : results ? prog(tRe, 3500, 3900) : 0;
    setStyle(gold, 'opacity', goOld.toFixed(3));
    setStyle(gold, 'text-decoration-color', 'rgba(184,50,42,' + gsOld.toFixed(3) + ')');
    var langIx = isEn() ? 1 : 0, sk = toSkill > 0.5;
    setText(gwho, sk ? ['Opus 5.5 生成（使用 skill）', 'Generated by Opus 5.5 (with the skill)'][langIx] : ['Opus 5.5 生成（不使用 skill）', 'Generated by Opus 5.5 (without the skill)'][langIx]);

    // the style sheet: the deck is laid down, then its cards are dealt out
    var dIn = prog(tS, 150, 800, easeOut), dOut = prog(tS, 2800, 3300, easeInOut);
    place(deckEl, 800, 250 + (1 - dIn) * 26, lerp(-4, -2.5, dIn), Math.min(dIn, 1 - dOut));
    partEls.forEach(function (p, i) {
      var a = 1100 + i * 260, k = prog(tS, a, a + 700, easeOut);
      var x0 = 820, y0 = 300, x1 = PARTS_AT[i][0], y1 = PARTS_AT[i][1];
      var ex = prog(tRe, i * 110, 700 + i * 110, easeInOut);
      var lit = false;
      EDITS.forEach(function (e) { if (e[0] === i && tR >= e[1] - 650 && tR < e[1] + 900) lit = true; });
      if (i === 5 && tR >= TOOLS_LIT[0] && tR < TOOLS_LIT[1]) lit = true;
      p.classList.toggle('is-lit', lit);
      if (results) place(p, x1 + ex * 360, y1 - ex * 8, PARTS_ROT[i], 1 - ex);
      else place(p, lerp(x0, x1, k), lerp(y0, y1, k), lerp(-4, PARTS_ROT[i], k), k > 0 ? Math.min(1, k * 3) : 0);
    });
    var at = function (i) { return 1100 + i * 260 + 450; };
    chainEls.forEach(function (c, j) { setStyle(c, 'opacity', prog(tS, at(0) + j * 160, at(0) + j * 160 + 280).toFixed(3)); });
    var pt = prog(tS, at(1), at(1) + 800, easeOut);
    tierParts.forEach(function (x, j) { setStyle(x, 'width', (TIERS[j][1] / 1272 * 100 * pt).toFixed(2) + '%'); });
    setStyle(tierLg, 'opacity', prog(tS, at(1) + 500, at(1) + 850).toFixed(3));
    frowEls.forEach(function (r, j) {
      var bar = r.querySelector('i'), tag = r.querySelector('em'), p = prog(tS, at(2) + j * 90, at(2) + 500 + j * 90, easeOut);
      setStyle(bar, 'width', (+bar.getAttribute('data-fw') * p).toFixed(2) + '%');
      setStyle(r.lastChild, 'opacity', prog(tS, at(2) + 400 + j * 90, at(2) + 650 + j * 90).toFixed(3));
      if (tag) setStyle(tag, 'opacity', prog(tS, at(2) + 750, at(2) + 1000).toFixed(3));
      r.classList.toggle('is-cited', j === 0 && tR >= EDITS[2][1] - 650 && tR < EDITS[2][1] + 900);
    });
    hcardEls.forEach(function (h, j) {
      var a = at(3) + j * 240, o = prog(tS, a + 250, a + 500).toFixed(3);
      setStyle(h.firstChild, 'text-decoration-color', 'rgba(184,50,42,' + prog(tS, a, a + 300).toFixed(3) + ')');
      setStyle(h.children[1], 'opacity', o);
      setStyle(h.lastChild, 'opacity', o);
      h.classList.toggle('is-cited', (j === 0 && tR >= EDITS[1][1] - 650 && tR < EDITS[1][1] + 900) || (j === 1 && tR >= EDITS[3][1] - 650 && tR < EDITS[3][1] + 900));
    });
    shapeEls.forEach(function (s, j) { setStyle(s, 'opacity', prog(tS, at(4) + j * 150, at(4) + j * 150 + 300).toFixed(3)); });
    termEls.forEach(function (tm, j) {
      var code = tm.firstChild, full = code.getAttribute('data-code'), a = at(5) + j * 650;
      setText(code, full.slice(0, Math.round(full.length * prog(tS, a, a + 420))) || '\u00a0');
      setStyle(tm.lastChild, 'opacity', prog(tS, a + 450, a + 700).toFixed(3));
    });

    // pencil leads: from the cited card to the circled words
    var inEdit = t >= CH[IX.rewrite].start && t < CH[IX.results].start && scale > 0;
    leadEls.forEach(function (ld, i) {
      var e = EDITS[i], a = e[1] - 650, p = prog(tR, a, a + 500, easeInOut), o = inEdit ? Math.min(prog(tR, a, a + 100), 1 - prog(tR, e[1] + 500, e[1] + 900)) : 0;
      var ring = ringEls[i];
      if (o <= 0.002) { setStyle(ld, 'opacity', '0'); setStyle(ring, 'opacity', '0'); return; }
      var old = edEls[i].firstChild, tgt = old.style.display === 'none' ? edEls[i].lastChild : old;
      var src = box(partEls[e[0]]), w = box(tgt);
      var x0 = src.x + 4, y0 = src.y + src.h / 2, x1 = w.x + w.w / 2, y1 = w.y - 2;
      var multi = w.h > 40;
      if (multi) { x1 = w.x + w.w - 30; y1 = w.y + 10; }
      setAttr(ld, 'd', 'M' + x0.toFixed(1) + ' ' + y0.toFixed(1) + ' C' + (x0 - 70).toFixed(1) + ' ' + (y0 - 10).toFixed(1) + ' ' + (x1 + 80).toFixed(1) + ' ' + (y1 - 60).toFixed(1) + ' ' + x1.toFixed(1) + ' ' + y1.toFixed(1));
      setStyle(ld, 'stroke-dashoffset', (1 - p).toFixed(3));
      setStyle(ld, 'opacity', o.toFixed(3));
      if (multi) { setStyle(ring, 'opacity', '0'); return; }
      setAttr(ring, 'cx', (w.x + w.w / 2).toFixed(1)); setAttr(ring, 'cy', (w.y + w.h / 2).toFixed(1));
      setAttr(ring, 'rx', (w.w / 2 + 9).toFixed(1)); setAttr(ring, 'ry', (w.h / 2 + 5).toFixed(1));
      setStyle(ring, 'stroke-dashoffset', (1 - prog(tR, e[1] - 250, e[1] + 100, easeInOut)).toFixed(3));
      setStyle(ring, 'opacity', o.toFixed(3));
    });

    // advanced usage: the prompt is typed, the run ticks off its steps, the pages fill in as ghosts, turn solid once
    // typeset, and the title page lifts out under the stamp
    var aOut = prog(tA, 9300, 9900, easeInOut);
    laid(promptEl, 56, 196, -0.4, tA, 200, 700, tA, 9300);
    var typed = prog(tA, 600, 2000);
    setText(ptextEl, PROMPT.slice(0, Math.round(PROMPT.length * typed)));
    setStyle(pcaretEl, 'opacity', tA >= 600 && tA < 2600 && !(Math.floor(t / 420) % 2) ? '1' : '0');
    laid(runEl, 56, 356, 0.3, tA, 1100, 700, tA, 9350);
    stepEls.forEach(function (li, i) {
      var at = S0 + i * SD, p = prog(tA, at - 220, at, easeOut);
      setStyle(tickEls[i], 'stroke-dashoffset', (1 - p).toFixed(3));
      li.classList.toggle('is-done', p >= 1);
      li.classList.toggle('is-now', p < 1 && tA >= Math.max(1700, at - SD));
    });
    setStyle(runBar, 'width', (100 * prog(tA, 1700, S0 + (STEPS.length - 1) * SD)).toFixed(2) + '%');
    var lift = prog(tA, 6500, 7400, easeInOut);
    pgEls.forEach(function (pg, i) {
      var xy = pgAt(i), a = 2200 + i * 240, g = prog(tA, a, a + 300, easeOut), solid = prog(tA, 5800 + i * 45, 6050 + i * 45);
      var o = g * (0.28 + 0.72 * solid) * (i ? 1 - 0.4 * lift : tA >= 6500 ? 0 : 1) * (1 - aOut);
      place(pg, xy[0], xy[1] + (1 - g) * 14, (i % 3 - 1) * 0.5 * (1 - solid), o);
    });
    place(pgBig, lerp(680, 700, lift), lerp(190, 168, lift) - 12 * aOut, -1.2 * lift, tA >= 6500 ? 1 - aOut : 0, lerp(1 / 3, 1, lift));
    var st = prog(tA, 7500, 7800, easeOut);
    place(stampEl, 836, 446 - 12 * aOut, -7, st * (1 - aOut), 1.3 - 0.3 * st);
    place(runSum, 680, 630, 0, prog(tA, 7800, 8400) * (1 - aOut));


  }

  // ---------- clock ----------
  var t = reduced ? SUMMARY_T : POSTER_T;
  var playing = false, ended = false, userPaused = false, started = false, lastTs = null, raf = 0;
  var visible50 = false;

  function chapterAt(time) {
    for (var i = CH.length - 1; i >= 0; i--) if (time >= CH[i].start) return i;
    return 0;
  }

  function render() {
    fit();
    var cur = chapterAt(Math.min(t, TOTAL - 1));
    scene();
    segs.forEach(function (s, i) {
      var f = clamp01((t - CH[i].start) / CH[i].dur), w = (f * 100).toFixed(2) + '%', fill = s.firstChild.firstChild;
      if (fill._w !== w) { fill._w = w; fill.style.width = w; }
      s.classList.toggle('is-current', i === cur);
      if (i === cur) s.setAttribute('aria-current', 'step'); else s.removeAttribute('aria-current');
    });
    setText(timeEl, fmtTime(t) + ' / ' + fmtTime(TOTAL));
    if (nowEl._k !== cur) { nowEl._k = cur; nowEl.innerHTML = pad2(cur + 1) + ' · ' + bi(CH[cur].zh, CH[cur].en); }
  }
  var pendingRender = 0;
  function requestRender() {
    if (playing || pendingRender) return;
    pendingRender = requestAnimationFrame(function () { pendingRender = 0; render(); });
  }

  function tick(ts) {
    raf = 0;
    if (!playing) return;
    var dt = lastTs == null ? 0 : Math.min(100, ts - lastTs);
    lastTs = ts;
    var nt = t + dt;
    if (nt >= TOTAL) {
      t = TOTAL; playing = false; ended = true;
      render(); updateButton();
      return;
    }
    t = nt;
    render();
    raf = requestAnimationFrame(tick);
  }

  function play() {
    if (playing) return;
    if (ended || t >= TOTAL) { t = 0; ended = false; }
    if (!started) t = 0;
    started = true; playing = true; lastTs = null;
    if (pendingRender) { cancelAnimationFrame(pendingRender); pendingRender = 0; }
    raf = requestAnimationFrame(tick);
    updateButton();
  }
  function pause() {
    if (!playing) return;
    playing = false; lastTs = null;
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    updateButton(); render();
  }
  function seek(ms) {
    t = Math.max(0, Math.min(TOTAL, +ms || 0));
    ended = t >= TOTAL; started = true; lastTs = null;
    if (ended && playing) pause();
    render(); updateButton();
  }

  var ICONS = {
    play: '<svg viewBox="0 0 10 10" aria-hidden="true"><path d="M1.5 0.8v8.4L9 5z"/></svg>',
    pause: '<svg viewBox="0 0 10 10" aria-hidden="true"><path d="M1.5 1h2.4v8H1.5zM6.1 1h2.4v8H6.1z"/></svg>',
    replay: '<svg viewBox="0 0 10 10" aria-hidden="true"><path d="M5 1.2a3.8 3.8 0 1 1-3.6 2.6l1.1.4A2.6 2.6 0 1 0 5 2.4v1.4L2.6 1.8 5 -.2z"/></svg>'
  };
  function updateButton() {
    var k = playing ? 'pause' : ended ? 'replay' : 'play';
    var Lb = {play: ['播放', 'Play'], pause: ['暂停', 'Pause'], replay: ['重播', 'Replay']}[k];
    if (playBtn._k !== k) {
      playBtn._k = k;
      playBtn.innerHTML = ICONS[k] + bi(Lb[0], Lb[1]);
      playBtn.classList.toggle('is-primary', k !== 'pause');
    }
    var en = isEn();
    playBtn.setAttribute('aria-label', en ? Lb[1] + ' film' : Lb[0] + '影片');
    segsBox.setAttribute('aria-label', en ? 'Chapters' : '章节');
    segs.forEach(function (sg, i) { sg.setAttribute('aria-label', counter(i) + ' ' + (en ? CH[i].en : CH[i].zh)); });
  }

  playBtn.addEventListener('click', function () {
    if (playing) { userPaused = true; pause(); }
    else { userPaused = false; play(); }
  });

  // chapter segments: click jumps to the chapter, dragging scrubs
  function timeAtX(clientX) {
    for (var i = 0; i < segs.length; i++) {
      var r = segs[i].getBoundingClientRect();
      if (clientX <= r.right || i === segs.length - 1) {
        return CH[i].start + clamp01((clientX - r.left) / r.width) * CH[i].dur;
      }
    }
    return 0;
  }
  function jumpTo(i) { seek(CH[i].start + (i ? 500 : 0)); }
  var drag = null;
  segsBox.addEventListener('pointerdown', function (e) {
    if (e.button !== 0) return;
    var seg = e.target.closest('.pbc-film__seg');
    drag = {x: e.clientX, seg: seg ? +seg.getAttribute('data-seg') : null, moved: false, wasPlaying: playing};
    segsBox.setPointerCapture(e.pointerId);
  });
  segsBox.addEventListener('pointermove', function (e) {
    if (!drag) return;
    if (!drag.moved && Math.abs(e.clientX - drag.x) < 5) return;
    if (!drag.moved) { drag.moved = true; if (playing) pause(); }
    seek(timeAtX(e.clientX));
  });
  function endDrag(e, cancel) {
    if (!drag) return;
    var d = drag; drag = null;
    if (!d.moved && !cancel && d.seg != null) jumpTo(d.seg);
    if (d.wasPlaying && t < TOTAL) play();
    else if (!d.wasPlaying && !d.moved && !cancel && !reduced) { userPaused = false; play(); }
  }
  segsBox.addEventListener('pointerup', function (e) { endDrag(e, false); });
  segsBox.addEventListener('pointercancel', function (e) { endDrag(e, true); });
  segsBox.addEventListener('click', function (e) {
    if (e.detail !== 0) return; // keyboard activation only; pointer handled above
    var seg = e.target.closest('.pbc-film__seg');
    if (seg) jumpTo(+seg.getAttribute('data-seg'));
  });

  // ---------- visibility, autoplay and resizing ----------
  function maybeAutoplay() {
    if (visible50 && !reduced && !userPaused && !ended && !playing && !document.hidden) play();
  }
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (es) {
      var e = es[es.length - 1];
      visible50 = e.intersectionRatio >= 0.5;
      if (!e.isIntersecting && playing) pause();
      maybeAutoplay();
    }, {threshold: [0, 0.5]}).observe(stage);
  }
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) pause(); else maybeAutoplay();
  });
  if ('ResizeObserver' in window) new ResizeObserver(requestRender).observe(stage);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(requestRender);

  // keep the button's aria-label and the language-dependent texts in the page language
  new MutationObserver(function () { updateButton(); requestRender(); }).observe(document.body, {attributes: true, attributeFilter: ['class']});

  render();
  updateButton();

  window.PBCFilm = {
    seek: seek, play: function () { userPaused = false; play(); }, pause: function () { userPaused = true; pause(); },
    get time() { return t; }, duration: TOTAL,
    chapters: CH.map(function (c) { return {id: c.id, zh: c.zh, en: c.en, start: c.start, duration: c.dur}; })
  };
})();
