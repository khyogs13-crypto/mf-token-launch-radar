// PRETOKEN PULSE dashboard — renders window.PRETOKEN_PULSE (written by main.ts
// into ../data.js). No fetch, no network, no framework: the sealed snapshot is
// already priced and ranked; this file only lets a reader interrogate it.
(function () {
  'use strict';
  var data = window.PRETOKEN_PULSE;
  var rows = data.rows;
  var PAGE = 30;
  var state = { query: '', category: '', chain: '', tier: '', sort: 'rank', watchlistOnly: false, shown: PAGE, selected: rows[0].slug };
  var maxImplied = rows[0].implied_value_usd;

  function el(id) { return document.getElementById(id); }
  function money(usd) {
    if (usd >= 1e9) return '$' + (usd / 1e9).toFixed(2) + 'B';
    if (usd >= 1e6) return '$' + (usd / 1e6).toFixed(1) + 'M';
    return '$' + Math.round(usd / 1e3) + 'K';
  }
  function pct(change) {
    if (change === null) return '<span class="flat">—</span>';
    var cls = change > 0.05 ? 'up' : change < -0.05 ? 'down' : 'flat';
    var sign = change > 0 ? '+' : '';
    return '<span class="' + cls + '">' + sign + change.toFixed(1) + '%</span>';
  }
  function escapeHtml(text) {
    return String(text).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  // ---- hero stat tiles -----------------------------------------------------
  var s = data.stats;
  var tiles = [
    [s.scanned, 'protocols scanned'],
    [s.pre_token, 'pre-token ranked'],
    [s.watchlist, 'on the ≥$50M watchlist'],
    [s.categories, 'categories priced'],
    [s.chains, 'chains covered'],
    [money(s.total_implied_usd), 'total implied launch value'],
  ];
  el('statTiles').innerHTML = tiles.map(function (t) {
    return '<div class="stat-tile"><b>' + t[0] + '</b><span>' + t[1] + '</span></div>';
  }).join('');

  // ---- radar blips: distance = implied value, angle = conviction ----------
  function drawRadar() {
    var cx = 180, cy = 180, parts = [];
    [168, 126, 84, 42].forEach(function (r) {
      parts.push('<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="#1d4630" stroke-width="1"/>');
    });
    parts.push('<line x1="' + cx + '" y1="8" x2="' + cx + '" y2="352" stroke="#1d4630"/>');
    parts.push('<line x1="8" y1="' + cy + '" x2="352" y2="' + cy + '" stroke="#1d4630"/>');
    parts.push('<g class="sweep"><path d="M' + cx + ' ' + cy + ' L' + cx + ' 12 A168 168 0 0 1 ' +
      (cx + 118) + ' ' + (cy - 118) + ' Z" fill="rgba(182,243,76,0.13)"/></g>');
    rows.slice(0, 40).forEach(function (row, i) {
      var angle = i * 2.39996 - Math.PI / 2; // golden-angle spread, rank order
      var dist = 24 + 140 * (1 - Math.log10(row.implied_value_usd / rows[39].implied_value_usd + 1) /
        Math.log10(maxImplied / rows[39].implied_value_usd + 1));
      var x = cx + Math.cos(angle) * dist, y = cy + Math.sin(angle) * dist;
      var color = row.tier === 'S' ? '#b6f34c' : row.tier === 'A' ? '#4ce0d2' : '#ffc24c';
      parts.push('<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="' + (i < 3 ? 6 : 3.6) +
        '" fill="' + color + '" opacity="0.92"><title>#' + row.rank + ' ' + escapeHtml(row.name) +
        ' · ' + money(row.implied_value_usd) + '</title></circle>');
    });
    parts.push('<circle cx="' + cx + '" cy="' + cy + '" r="4" fill="#b6f34c"/>');
    el('radarSvg').innerHTML = parts.join('');
  }

  // ---- podium ---------------------------------------------------------------
  function drawPodium() {
    el('podium').innerHTML = rows.slice(0, 3).map(function (row) {
      return '<button type="button" class="podium-card" data-slug="' + row.slug + '">' +
        '<span class="place">#' + row.rank + ' · ' + escapeHtml(row.category).toUpperCase() +
        ' · TIER ' + row.tier + '</span><h3>' + escapeHtml(row.name) + '</h3>' +
        '<div class="value">' + money(row.implied_value_usd) + '</div>' +
        '<p>' + money(row.tvl_usd) + ' TVL × ' + row.category_multiple.toFixed(3) + ' peer multiple · conviction ' +
        row.conviction + '/100 · ' + row.chains.length + ' chain' + (row.chains.length === 1 ? '' : 's') + '</p></button>';
    }).join('');
  }

  // ---- filters ---------------------------------------------------------------
  function fillSelect(select, values, allLabel) {
    select.innerHTML = '<option value="">' + allLabel + '</option>' + values.map(function (v) {
      return '<option value="' + escapeHtml(v) + '">' + escapeHtml(v) + '</option>';
    }).join('');
  }
  var categories = data.category_board.map(function (c) { return c.category; });
  var chainCounts = {};
  rows.forEach(function (r) { r.chains.forEach(function (c) { chainCounts[c] = (chainCounts[c] || 0) + 1; }); });
  var chains = Object.keys(chainCounts).sort(function (a, b) { return chainCounts[b] - chainCounts[a]; });
  fillSelect(el('categorySelect'), categories, 'All categories');
  fillSelect(el('chainSelect'), chains, 'All chains');

  function visibleRows() {
    var q = state.query.trim().toLowerCase();
    var list = rows.filter(function (row) {
      if (state.watchlistOnly && !row.on_watchlist) return false;
      if (state.category && row.category !== state.category) return false;
      if (state.chain && row.chains.indexOf(state.chain) === -1) return false;
      if (state.tier && row.tier !== state.tier) return false;
      if (q) {
        var hay = (row.name + ' ' + row.category + ' ' + row.chains.join(' ')).toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });
    var by = {
      rank: function (a, b) { return a.rank - b.rank; },
      conviction: function (a, b) { return b.conviction - a.conviction || a.rank - b.rank; },
      tvl: function (a, b) { return b.tvl_usd - a.tvl_usd; },
      momentum: function (a, b) { return (b.change_7d || -999) - (a.change_7d || -999); },
      age: function (a, b) { return (b.age_years || 0) - (a.age_years || 0); },
    };
    return list.sort(by[state.sort]);
  }

  // ---- board ------------------------------------------------------------------
  function drawBoard() {
    var list = visibleRows();
    el('resultCount').textContent = list.length + ' of ' + rows.length + ' protocols';
    if (list.length === 0) {
      el('boardRows').innerHTML = '<div class="empty-state">No protocol matches those filters. ' +
        'Loosen one — the radar is wide, but it is not infinite.</div>';
      el('showMoreButton').style.display = 'none';
      return;
    }
    el('boardRows').innerHTML = list.slice(0, state.shown).map(function (row) {
      var barWidth = Math.max(2, 100 * Math.log10(row.implied_value_usd) / Math.log10(maxImplied));
      return '<button type="button" class="board-row' + (row.slug === state.selected ? ' selected' : '') +
        '" data-slug="' + row.slug + '">' +
        '<span class="rank">' + row.rank + '</span>' +
        '<span><span class="proto-name">' + escapeHtml(row.name) + '</span><br>' +
        '<span class="proto-sub">' + escapeHtml(row.category) + ' · ' + escapeHtml(row.chains.slice(0, 3).join(', ')) +
        (row.chains.length > 3 ? ' +' + (row.chains.length - 3) : '') + '</span></span>' +
        '<span><span class="value-cell">' + money(row.implied_value_usd) + '</span>' +
        '<span class="value-bar"><i style="width:' + barWidth.toFixed(1) + '%"></i></span></span>' +
        '<span class="tvl-cell">' + money(row.tvl_usd) + '</span>' +
        '<span class="change-cell">' + pct(row.change_7d) + '</span>' +
        '<span class="conviction-cell"><span class="tier-badge tier-' + row.tier + '">' + row.tier +
        '</span>' + row.conviction + '<span class="flat">/100</span></span></button>';
    }).join('');
    var more = el('showMoreButton');
    more.style.display = list.length > state.shown ? 'block' : 'none';
    more.textContent = 'Show more protocols (' + (list.length - state.shown) + ' remaining)';
  }

  // ---- detail -------------------------------------------------------------------
  function scoreBar(label, value, max) {
    return '<div class="score-bar"><span>' + label + '</span><span class="track">' +
      '<span class="fill" style="display:block;width:' + (100 * value / max).toFixed(1) + '%"></span></span>' +
      '<span>' + value + '/' + max + '</span></div>';
  }
  function drawDetail() {
    var row = rows.filter(function (r) { return r.slug === state.selected; })[0] || rows[0];
    var p = row.conviction_parts;
    el('detailPanel').innerHTML =
      '<p class="eyebrow">#' + row.rank + ' OF ' + rows.length + ' · ' + escapeHtml(row.category).toUpperCase() + '</p>' +
      '<h2>' + escapeHtml(row.name) + '</h2>' +
      '<p class="big-value">' + money(row.implied_value_usd) + ' <small>implied launch value</small></p>' +
      '<div class="chip-row">' + row.signals.map(function (tag) {
        return '<span class="chip">' + escapeHtml(tag) + '</span>';
      }).join('') + '</div>' +
      '<div class="math-box">' +
      '<div><span>TVL</span><b>' + money(row.tvl_usd) + '</b></div>' +
      '<div><span>× ' + escapeHtml(row.category) + ' peer multiple (' + row.peer_count + ' trading peers)</span><b>' + row.category_multiple.toFixed(3) + '</b></div>' +
      '<div><span>× momentum (7d ' + (row.change_7d === null ? 'n/a' : row.change_7d.toFixed(1) + '%') + ')</span><b>' + row.momentum_factor.toFixed(3) + '</b></div>' +
      '<div><span>× breadth (' + row.chains.length + ' chains)</span><b>' + row.breadth_factor.toFixed(3) + '</b></div>' +
      '<div><span>× maturity (' + (row.age_years === null ? 'unlisted date' : row.age_years + ' years tracked') + ')</span><b>' + row.maturity_factor.toFixed(3) + '</b></div>' +
      '<div><span>= implied launch value</span><b>' + money(row.implied_value_usd) + '</b></div></div>' +
      '<h3>Conviction ' + row.conviction + '/100 · tier ' + row.tier + '</h3>' +
      scoreBar('size', p.size, 40) + scoreBar('momentum', p.momentum, 20) +
      scoreBar('breadth', p.breadth, 15) + scoreBar('maturity', p.maturity, 15) +
      scoreBar('cat. heat', p.heat, 10) +
      '<h3>Chains</h3><div class="chip-row">' + row.chains.map(function (c) {
        return '<span class="chip">' + escapeHtml(c) + '</span>';
      }).join('') + '</div>' +
      '<h3>The farm plan</h3><ol class="farm-steps">' + row.farm_steps.map(function (step) {
        return '<li>' + escapeHtml(step) + '</li>';
      }).join('') + '</ol>' +
      '<h3>Risk note</h3><p class="risk-note">' + escapeHtml(row.risk_note) + '</p>';
  }

  // ---- category board --------------------------------------------------------------
  function drawCategories() {
    var top = data.category_board[0].implied_usd;
    el('categoryGrid').innerHTML = data.category_board.map(function (c) {
      return '<button type="button" class="category-card" data-category="' + escapeHtml(c.category) + '">' +
        '<h3>' + escapeHtml(c.category) + '</h3><div class="cat-value">' + money(c.implied_usd) + '</div>' +
        '<p>' + c.protocols + ' pre-token · ' + money(c.tvl_usd) + ' TVL<br>multiple ' +
        c.multiple.toFixed(3) + ' from ' + c.peers + ' peers</p>' +
        '<span class="value-bar"><i style="width:' + Math.max(2, 100 * c.implied_usd / top).toFixed(1) + '%"></i></span></button>';
    }).join('');
  }

  function selectProtocol(slug, scroll) {
    state.selected = slug;
    drawBoard();
    drawDetail();
    if (scroll) el('detailPanel').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
  function refresh() { state.shown = PAGE; drawBoard(); }

  document.addEventListener('click', function (event) {
    var rowButton = event.target.closest('[data-slug]');
    if (rowButton) { selectProtocol(rowButton.getAttribute('data-slug'), false); return; }
    var catCard = event.target.closest('[data-category]');
    if (catCard) {
      state.category = catCard.getAttribute('data-category');
      el('categorySelect').value = state.category;
      refresh();
      document.querySelector('.controls').scrollIntoView({ behavior: 'smooth' });
    }
  });
  el('searchInput').addEventListener('input', function (e) { state.query = e.target.value; refresh(); });
  el('categorySelect').addEventListener('change', function (e) { state.category = e.target.value; refresh(); });
  el('chainSelect').addEventListener('change', function (e) { state.chain = e.target.value; refresh(); });
  el('tierSelect').addEventListener('change', function (e) { state.tier = e.target.value; refresh(); });
  el('sortSelect').addEventListener('change', function (e) { state.sort = e.target.value; refresh(); });
  el('watchlistToggle').addEventListener('change', function (e) { state.watchlistOnly = e.target.checked; refresh(); });
  el('showMoreButton').addEventListener('click', function () { state.shown += PAGE; drawBoard(); });

  // Deep links double as the screenshot rig: #detail=<slug>, #category=<name>,
  // #watchlist=1, #sort=conviction, #q=<text>.
  function applyHash() {
    var params = new URLSearchParams(location.hash.slice(1));
    if (params.get('category')) { state.category = params.get('category'); el('categorySelect').value = state.category; }
    if (params.get('chain')) { state.chain = params.get('chain'); el('chainSelect').value = state.chain; }
    if (params.get('tier')) { state.tier = params.get('tier'); el('tierSelect').value = state.tier; }
    if (params.get('sort')) { state.sort = params.get('sort'); el('sortSelect').value = state.sort; }
    if (params.get('q')) { state.query = params.get('q'); el('searchInput').value = state.query; }
    if (params.get('watchlist')) { state.watchlistOnly = true; el('watchlistToggle').checked = true; }
    if (params.get('detail')) state.selected = params.get('detail');
    // A deep link opens the compact board view: controls, board and detail
    // first, hero out of the way — the view a returning farmer actually wants.
    document.body.classList.toggle('compact', location.hash.length > 1);
    drawBoard();
    drawDetail();
  }

  el('footNote').textContent = 'Snapshot as of ' + data.as_of + ' · watchlist floor ' + money(data.floor_usd) +
    ' · global peer multiple ' + s.global_multiple.toFixed(3) + ' from ' + s.token_peers +
    ' token-bearing protocols · every number on this page is recomputed from the sealed snapshot by main.ts.';
  drawRadar();
  drawPodium();
  drawCategories();
  applyHash();
  window.addEventListener('hashchange', applyHash);
})();
