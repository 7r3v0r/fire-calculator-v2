(function() {
  // ============================================================================
  // Section collapse/expand toggle with keyboard + ARIA + smooth scroll
  // ============================================================================
  function toggleSection(header) {
    var section = header.closest('.section');
    var isCollapsing = !section.classList.contains('collapsed');
    section.classList.toggle('collapsed');
    header.setAttribute('aria-expanded', String(!isCollapsing));

    // Smooth scroll into view if expanding and below the fold
    if (!isCollapsing) {
      setTimeout(function() {
        var rect = section.getBoundingClientRect();
        if (rect.top > window.innerHeight * 0.7 || rect.bottom > window.innerHeight) {
          section.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }, 100);
    }
  }

  // ============================================================================
  // FIRE type card selection with keyboard + ARIA
  // ============================================================================
  function selectFireTypeCard(card) {
    document.querySelectorAll('.fire-type-card').forEach(function(c) {
      c.classList.remove('selected');
      c.setAttribute('aria-checked', 'false');
    });
    card.classList.add('selected');
    card.setAttribute('aria-checked', 'true');
    // Show/hide barista income
    var baristaField = document.getElementById('barista-income-group');
    if (baristaField) {
      baristaField.style.display = card.dataset.type === 'barista' ? 'block' : 'none';
    }
    if (window.RetirementStore) {
      window.RetirementStore.set('fireType', card.dataset.type);
    }
    recalculate();
  }

  // ============================================================================
  // Helpers
  // ============================================================================
  function fmtCurrency(n) {
    if (n == null || isNaN(n) || !isFinite(n)) return '$0';
    var abs = Math.abs(n);
    var sign = n < 0 ? '-' : '';
    if (abs >= 1e6) return sign + '$' + (abs / 1e6).toFixed(2) + 'M';
    if (abs >= 100000) return sign + '$' + Math.round(abs / 1000).toLocaleString('en-US') + 'k';
    return sign + '$' + Math.round(abs).toLocaleString('en-US');
  }

  function parseCurrency(str) {
    if (typeof str === 'number') return isNaN(str) ? 0 : Math.max(0, str);
    if (str == null || String(str).trim() === '') return 0;
    var val = parseFloat(String(str).replace(/[^0-9.\-]/g, ''));
    if (isNaN(val) || !isFinite(val)) return 0;
    return Math.max(0, val);
  }

  // ============================================================================
  // Get location data
  // ============================================================================
  function getLocationData() {
    if (window.RetirementLocation && window.RetirementLocation.getSelectedData) {
      return window.RetirementLocation.getSelectedData() || null;
    }
    return null;
  }

  function getCOLFactor() {
    var loc = getLocationData();
    if (loc && loc.col != null) return loc.col;
    return 1.0;
  }

  // ============================================================================
  // Get selected FIRE type multiplier
  // ============================================================================
  function getFireTypeMult() {
    var selected = document.querySelector('.fire-type-card.selected');
    if (selected && selected.dataset.mult) return parseFloat(selected.dataset.mult);
    return 1.0;
  }

  function getFireTypeName() {
    var selected = document.querySelector('.fire-type-card.selected');
    if (selected) {
      var name = selected.querySelector('.fire-name');
      return name ? name.textContent + ' FIRE' : 'Regular FIRE';
    }
    return 'Regular FIRE';
  }

  // ============================================================================
  // Expense categories definition
  // ============================================================================
  var expenseCategories = [
    { id: 'exp-housing',        label: 'Housing',        color: '#f59e0b' },
    { id: 'exp-food',           label: 'Food',           color: '#22c55e' },
    { id: 'exp-utilities',      label: 'Utilities',      color: '#3b82f6' },
    { id: 'exp-transportation', label: 'Transport',      color: '#8b5cf6' },
    { id: 'exp-healthcare',     label: 'Healthcare',     color: '#ef4444' },
    { id: 'exp-personal',       label: 'Personal',       color: '#ec4899' },
    { id: 'exp-entertainment',  label: 'Entertainment',  color: '#06b6d4' },
    { id: 'exp-travel',         label: 'Travel',         color: '#14b8a6' },
    { id: 'exp-subscriptions',  label: 'Subscriptions',  color: '#f97316' },
    { id: 'exp-gifts',          label: 'Gifts',          color: '#a855f7' },
    { id: 'exp-misc',           label: 'Misc',           color: '#78716c' }
  ];

  // ============================================================================
  // RECALCULATE -- the main computation
  // ============================================================================
  function recalculate() {
    // 1. Sum monthly expenses from DOM
    var monthlyTotal = 0;
    var expenseData = [];
    expenseCategories.forEach(function(cat) {
      var el = document.getElementById(cat.id);
      var val = el ? parseCurrency(el.value) : 0;
      monthlyTotal += val;
      expenseData.push({ label: cat.label, monthly: val, color: cat.color });
    });

    var annualTotal = monthlyTotal * 12;

    // 2. FIRE type multiplier
    var fireMult = getFireTypeMult();

    // 3. COL adjustment
    var colFactor = getCOLFactor();

    // 4. Income offsets (kept at zero -- UI removed, engine handles offsets separately)
    var annualOffsets = 0;

    // 5. SWR
    var swrRaw = parseFloat(document.getElementById('slider-swr').value);
    var swr = (isNaN(swrRaw) ? 4 : swrRaw) / 100;

    // Show SWR warning if 0
    var warnSwr = document.getElementById('warn-swr');
    if (warnSwr) {
      warnSwr.classList.toggle('visible', swr === 0);
    }

    // 6. Adjusted annual expenses
    var adjustedAnnual = annualTotal * fireMult * colFactor;
    var netFromSavings = Math.max(0, adjustedAnnual - annualOffsets);

    // 7. FIRE Number -- guard against zero/NaN/Infinity
    var fireNumber = 0;
    if (swr > 0 && netFromSavings > 0) {
      fireNumber = netFromSavings / swr;
    }
    if (!isFinite(fireNumber) || isNaN(fireNumber)) fireNumber = 0;

    // 8. Monthly from savings
    var monthlySavings = netFromSavings / 12;
    if (!isFinite(monthlySavings) || isNaN(monthlySavings)) monthlySavings = 0;

    // ---- Update DOM ----

    // Expense readout
    document.getElementById('val-monthly-total').textContent = fmtCurrency(monthlyTotal);
    document.getElementById('val-annual-total').textContent = fmtCurrency(annualTotal);

    // Assumptions readout
    document.getElementById('val-swr-rule').textContent = document.getElementById('slider-swr').value + '%';
    document.getElementById('val-annual-withdrawal').textContent = fmtCurrency(netFromSavings);

    // FIRE Number card
    document.getElementById('fire-number-display').textContent = fmtCurrency(fireNumber);
    document.getElementById('metric-monthly-savings').textContent = fmtCurrency(monthlySavings);
    document.getElementById('metric-fire-type').textContent = getFireTypeName();
    document.getElementById('metric-annual-expenses').textContent = fmtCurrency(adjustedAnnual);
    document.getElementById('metric-col').textContent = colFactor.toFixed(1) + 'x';
    document.getElementById('badge-fire-type').innerHTML =
      '<span class="fire-type-dot"></span> ' + getFireTypeName();
    document.getElementById('badge-location').innerHTML =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0118 0z"/><circle cx="12" cy="10" r="3"/></svg> COL: ' + colFactor.toFixed(1) + 'x';

    // Update donut chart and legend
    renderDonutChart(expenseData, monthlyTotal);
    renderExpenseLegend(expenseData, monthlyTotal);

    // Update geographic comparison if panel is visible
    if (window.RetirementGeoCompare && window.RetirementGeoCompare.isPanelVisible()) {
      window.RetirementGeoCompare.renderComparison();
    }

    // ---- Persist to localStorage ----
    try {
      // Save individual expense values for restore on reload
      var ageEl = document.getElementById('rb-current-age');
      var tgtEl = document.getElementById('rb-target-age');
      var savedCurrentAge = ageEl ? (parseInt(ageEl.value, 10) || 30) : 30;
      var savedTargetAge  = tgtEl ? (parseInt(tgtEl.value, 10) || 55) : 55;

      var rbSave = { swr: swrRaw, currentAge: savedCurrentAge, targetRetirementAge: savedTargetAge };
      expenseCategories.forEach(function(cat) {
        var inp = document.getElementById(cat.id);
        rbSave[cat.id] = inp ? parseCurrency(inp.value) : 0;
      });
      localStorage.setItem('retirement-builder-data', JSON.stringify(rbSave));

      // Write to fire-app-data so My DTFO picks up the FIRE number automatically
      var appData = JSON.parse(localStorage.getItem('fire-app-data') || '{}');
      appData.currentAge = savedCurrentAge;
      appData.targetRetirementAge = savedTargetAge;
      // Essential: housing, food, utilities, healthcare
      appData.monthlyEssentialExpenses =
        (rbSave['exp-housing'] || 0) + (rbSave['exp-food'] || 0) +
        (rbSave['exp-utilities'] || 0) + (rbSave['exp-healthcare'] || 0);
      // Discretionary: everything else
      appData.monthlyDiscretionaryExpenses =
        (rbSave['exp-transportation'] || 0) + (rbSave['exp-personal'] || 0) +
        (rbSave['exp-entertainment'] || 0) + (rbSave['exp-travel'] || 0) +
        (rbSave['exp-subscriptions'] || 0) + (rbSave['exp-gifts'] || 0) +
        (rbSave['exp-misc'] || 0);
      appData.safeWithdrawalRate = isNaN(swrRaw) ? 4 : swrRaw;
      appData.retirementSpendingRate = 100; // Builder uses full expenses (no reduction)
      localStorage.setItem('fire-app-data', JSON.stringify(appData));
    } catch(e) {}
  }

  // ============================================================================
  // D3 Donut Chart
  // ============================================================================
  var donutWidth = 260;
  var donutHeight = 260;
  var donutRadius = Math.min(donutWidth, donutHeight) / 2;

  function renderDonutChart(data, total) {
    var container = document.getElementById('donut-chart');
    if (!container || typeof d3 === 'undefined') return;

    // Filter out zero-value categories
    var filtered = data.filter(function(d) { return d.monthly > 0; });
    if (filtered.length === 0) {
      container.innerHTML = '<p style="text-align:center;color:var(--text-secondary);font-size:0.85rem;padding:20px 0;">No expenses entered yet.</p>';
      container.setAttribute('aria-label', 'No expenses to display');
      return;
    }

    // Build an ARIA summary of expenses
    var ariaDesc = 'Expense breakdown: ' + filtered.map(function(d) {
      var pct = total > 0 ? Math.round(d.monthly / total * 100) : 0;
      return d.label + ' ' + pct + '%';
    }).join(', ') + '. Total: ' + fmtCurrency(total) + ' per month.';
    container.setAttribute('aria-label', ariaDesc);

    // Clear previous
    container.innerHTML = '';

    // Responsive size
    var containerWidth = container.offsetWidth || donutWidth;
    var effectiveWidth = Math.min(donutWidth, containerWidth);
    var effectiveHeight = effectiveWidth;
    var effectiveRadius = effectiveWidth / 2;

    var svg = d3.select(container)
      .append('svg')
      .attr('width', effectiveWidth)
      .attr('height', effectiveHeight)
      .attr('role', 'img')
      .attr('aria-hidden', 'true')
      .append('g')
      .attr('transform', 'translate(' + effectiveWidth / 2 + ',' + effectiveHeight / 2 + ')');

    var arc = d3.arc()
      .innerRadius(effectiveRadius * 0.55)
      .outerRadius(effectiveRadius - 10);

    var pie = d3.pie()
      .value(function(d) { return d.monthly; })
      .sort(null)
      .padAngle(0.02);

    var arcs = svg.selectAll('.arc')
      .data(pie(filtered))
      .enter()
      .append('g')
      .attr('class', 'arc');

    arcs.append('path')
      .attr('d', arc)
      .attr('fill', function(d) { return d.data.color; })
      .attr('stroke', '#fff')
      .attr('stroke-width', 1.5)
      .style('transition', 'opacity 0.2s')
      .on('mouseover', function() { d3.select(this).style('opacity', 0.8); })
      .on('mouseout', function() { d3.select(this).style('opacity', 1); });

    // Labels on larger slices
    var labelArc = d3.arc()
      .innerRadius(effectiveRadius * 0.75)
      .outerRadius(effectiveRadius * 0.75);

    arcs.filter(function(d) {
      return (d.endAngle - d.startAngle) > 0.35;
    }).append('text')
      .attr('transform', function(d) { return 'translate(' + labelArc.centroid(d) + ')'; })
      .attr('text-anchor', 'middle')
      .attr('dy', '0.35em')
      .style('font-size', '0.65rem')
      .style('font-weight', '600')
      .style('fill', '#fff')
      .style('pointer-events', 'none')
      .text(function(d) {
        var pct = total > 0 ? Math.round(d.data.monthly / total * 100) : 0;
        return pct + '%';
      });

    // Center text
    svg.append('text')
      .attr('text-anchor', 'middle')
      .attr('dy', '-0.3em')
      .style('font-size', '0.7rem')
      .style('fill', 'var(--text-secondary)')
      .style('font-weight', '500')
      .text('Total');

    svg.append('text')
      .attr('text-anchor', 'middle')
      .attr('dy', '1em')
      .style('font-size', '1.1rem')
      .style('fill', 'var(--text)')
      .style('font-weight', '700')
      .text(fmtCurrency(total));
  }

  // ============================================================================
  // Expense Legend
  // ============================================================================
  function renderExpenseLegend(data, total) {
    var container = document.getElementById('expense-legend');
    if (!container) return;

    var html = '<div class="expense-legend-item expense-legend-header">' +
      '<div class="expense-legend-left">' +
        '<span class="expense-legend-name" style="font-weight:600;color:var(--text-secondary);font-size:0.72rem;text-transform:uppercase;letter-spacing:0.03em">Category</span>' +
      '</div>' +
      '<div class="expense-legend-right">' +
        '<span class="expense-legend-monthly" style="font-weight:600;color:var(--text-secondary);font-size:0.72rem;text-transform:uppercase;letter-spacing:0.03em">Monthly</span>' +
        '<span class="expense-legend-annual" style="font-weight:600;color:var(--text-secondary);font-size:0.72rem;text-transform:uppercase;letter-spacing:0.03em">Annual</span>' +
      '</div>' +
    '</div>';
    data.forEach(function(d) {
      if (d.monthly <= 0) return;
      var pct = total > 0 ? Math.round(d.monthly / total * 100) : 0;
      html += '<div class="expense-legend-item">' +
        '<div class="expense-legend-left">' +
          '<span class="expense-legend-dot" style="background:' + d.color + '"></span>' +
          '<span class="expense-legend-name">' + d.label + ' (' + pct + '%)</span>' +
        '</div>' +
        '<div class="expense-legend-right">' +
          '<span class="expense-legend-monthly">' + fmtCurrency(d.monthly) + '</span>' +
          '<span class="expense-legend-annual">' + fmtCurrency(d.monthly * 12) + '</span>' +
        '</div>' +
      '</div>';
    });
    container.innerHTML = html;
  }

  // ============================================================================
  // YNAB Expense Import
  // ============================================================================
  var YNAB_KEYWORD_MAP = [
    { id: 'exp-housing',        kw: ['housing','rent','mortgage','hoa','home'] },
    { id: 'exp-food',           kw: ['food','groceries','grocery','restaurant','dining','coffee','cafe','fast food'] },
    { id: 'exp-utilities',      kw: ['utilities','electric','gas','water','internet','phone','cable','cell'] },
    { id: 'exp-transportation', kw: ['transport','car','auto','fuel','transit','uber','lyft','parking','toll','train'] },
    { id: 'exp-healthcare',     kw: ['health','medical','doctor','hospital','pharmacy','dental','vision','insurance'] },
    { id: 'exp-personal',       kw: ['personal','hair','beauty','salon','clothing','apparel','household','laundry'] },
    { id: 'exp-entertainment',  kw: ['entertainment','movie','theater','music','streaming','game','sport'] },
    { id: 'exp-travel',         kw: ['travel','hotel','flight','airbnb','vacation','trip','resort'] },
    { id: 'exp-subscriptions',  kw: ['subscription','netflix','spotify','amazon','gym','membership','prime'] },
    { id: 'exp-gifts',          kw: ['gift','donation','charity','tithe','giving'] }
  ];

  function ynabAutoMap(catName) {
    var lower = catName.toLowerCase();
    for (var i = 0; i < YNAB_KEYWORD_MAP.length; i++) {
      for (var j = 0; j < YNAB_KEYWORD_MAP[i].kw.length; j++) {
        if (lower.indexOf(YNAB_KEYWORD_MAP[i].kw[j]) !== -1) return YNAB_KEYWORD_MAP[i].id;
      }
    }
    return 'exp-misc';
  }

  function initYnabExpenseImport() {
    var raw = localStorage.getItem('ynab-import-transactions');
    if (!raw) return;
    var txns;
    try { txns = JSON.parse(raw); } catch(e) { return; }
    if (!Array.isArray(txns) || !txns.length) return;

    var bar = document.getElementById('rb-ynab-import-bar');
    if (bar) bar.style.display = 'flex';

    var importBtn = document.getElementById('rb-ynab-import-btn');
    var modal = document.getElementById('rb-ynab-modal');
    var closeBtn = document.getElementById('rb-ynab-modal-close');
    var cancelBtn = document.getElementById('rb-ynab-modal-cancel');
    var applyBtn = document.getElementById('rb-ynab-modal-apply');

    function closeModal() { if (modal) modal.style.display = 'none'; }

    if (importBtn) importBtn.addEventListener('click', function() { openYnabExpenseModal(txns); });
    if (closeBtn) closeBtn.addEventListener('click', closeModal);
    if (cancelBtn) cancelBtn.addEventListener('click', closeModal);
    if (modal) modal.addEventListener('click', function(e) { if (e.target === modal) closeModal(); });
    if (applyBtn) applyBtn.addEventListener('click', applyYnabExpenseMapping);
  }

  function openYnabExpenseModal(txns) {
    // Calculate months spanned from transaction dates (MM/DD/YYYY)
    var timestamps = txns.map(function(t) {
      var p = (t.date || '').split('/');
      if (p.length !== 3) return NaN;
      return new Date(p[2], p[0] - 1, p[1]).getTime();
    }).filter(function(ts) { return !isNaN(ts); });

    var months = 1;
    if (timestamps.length > 1) {
      var span = (Math.max.apply(null, timestamps) - Math.min.apply(null, timestamps)) / (30.44 * 24 * 3600 * 1000);
      months = Math.max(1, span);
    }

    // Load category map to exclude Income-tagged rows
    var catMap = {};
    try { catMap = JSON.parse(localStorage.getItem('ynab-expense-categories') || '{}'); } catch(e) {}

    // Group by expenseType, sum amountNum (positive = expense, skip Income)
    var groups = {};
    txns.forEach(function(t) {
      if (!t.expenseType || !(t.amountNum > 0)) return;
      if ((catMap[t.expenseType] || '') === 'Income') return;
      groups[t.expenseType] = (groups[t.expenseType] || 0) + t.amountNum;
    });

    var rows = Object.keys(groups).map(function(cat) {
      return { cat: cat, monthly: groups[cat] / months };
    }).sort(function(a, b) { return b.monthly - a.monthly; });

    if (!rows.length) {
      alert('No categorized expense transactions found in your YNAB data.');
      return;
    }

    // Build table HTML
    var expOpts = expenseCategories.map(function(c) {
      return '<option value="' + c.id + '">' + c.label + '</option>';
    }).join('');

    var html = '<table style="width:100%;border-collapse:collapse;font-size:0.82rem;color:#e5e7eb;">';
    html += '<thead><tr style="color:#9ca3af;">';
    html += '<th style="text-align:left;padding:0.35rem 0.5rem;border-bottom:1px solid rgba(255,255,255,0.1);font-weight:600;">YNAB Category</th>';
    html += '<th style="text-align:right;padding:0.35rem 0.5rem;border-bottom:1px solid rgba(255,255,255,0.1);font-weight:600;">Avg/mo</th>';
    html += '<th style="text-align:left;padding:0.35rem 0.5rem;border-bottom:1px solid rgba(255,255,255,0.1);font-weight:600;">Maps to</th>';
    html += '</tr></thead><tbody>';

    rows.forEach(function(row) {
      var mapped = ynabAutoMap(row.cat);
      var opts = '<option value="skip">— Skip —</option>' + expenseCategories.map(function(c) {
        return '<option value="' + c.id + '"' + (c.id === mapped ? ' selected' : '') + '>' + c.label + '</option>';
      }).join('');
      html += '<tr>';
      html += '<td style="padding:0.35rem 0.5rem;border-bottom:1px solid rgba(255,255,255,0.05);color:#e5e7eb;">' + row.cat + '</td>';
      html += '<td style="padding:0.35rem 0.5rem;border-bottom:1px solid rgba(255,255,255,0.05);text-align:right;color:#f59e0b;font-weight:500;">$' + Math.round(row.monthly) + '</td>';
      html += '<td style="padding:0.35rem 0.5rem;border-bottom:1px solid rgba(255,255,255,0.05);">';
      html += '<select data-monthly="' + row.monthly.toFixed(2) + '" style="width:100%;background:#2a3040;border:1px solid rgba(255,255,255,0.15);border-radius:0.25rem;padding:0.2rem 0.4rem;color:#e5e7eb;font-size:0.8rem;">' + opts + '</select>';
      html += '</td></tr>';
    });
    html += '</tbody></table>';

    var tableDiv = document.getElementById('rb-ynab-modal-table');
    if (tableDiv) tableDiv.innerHTML = html;

    var modal = document.getElementById('rb-ynab-modal');
    if (modal) modal.style.display = '';
  }

  function applyYnabExpenseMapping() {
    var modal = document.getElementById('rb-ynab-modal');
    if (!modal) return;

    // Accumulate monthly totals per target field
    var totals = {};
    modal.querySelectorAll('select[data-monthly]').forEach(function(sel) {
      var target = sel.value;
      if (target === 'skip') return;
      var monthly = parseFloat(sel.getAttribute('data-monthly')) || 0;
      totals[target] = (totals[target] || 0) + monthly;
    });

    // Set each exp-* input value and trigger recalculate
    Object.keys(totals).forEach(function(id) {
      var el = document.getElementById(id);
      if (!el) return;
      el.value = Math.round(totals[id]).toLocaleString();
    });

    recalculate();
    modal.style.display = 'none';
  }

  // ============================================================================
  // Export to Sandbox (My DTFO)
  // ============================================================================
  function exportToSandbox() {
    var store = (window.RetirementStore ? window.RetirementStore.getAll() : {}) || {};

    // Merge into existing fire-app-data so unrelated fields are preserved
    var appData = {};
    try { appData = JSON.parse(localStorage.getItem('fire-app-data') || '{}'); } catch(e) {}

    // Personal & income
    if (store.currentAge)   appData.currentAge   = store.currentAge;
    if (store.annualIncome) appData.incomeGross   = store.annualIncome;

    // Investment assumptions (RetirementStore stores as decimals, sandbox stores as %)
    if (store.expectedReturn) appData.annualReturn = Math.round(store.expectedReturn * 100);

    // SWR from the Retirement Builder's own slider (2-6%, stored as %)
    var swrEl = document.getElementById('slider-swr');
    if (swrEl) appData.safeWithdrawalRate = parseFloat(swrEl.value);

    // Account balances
    if (store.balance401k)          appData.traditional401k   = store.balance401k;
    if (store.balanceRothIRA)       appData.rothIRA            = store.balanceRothIRA;
    if (store.balanceTraditionalIRA)appData.traditionalIRA     = store.balanceTraditionalIRA;
    if (store.balanceTaxable)       appData.taxableBrokerage   = store.balanceTaxable;
    if (store.cashEmergency)        appData.cashEmergencyFund  = store.cashEmergency;

    // Expenses: split the 11 categories into essential vs discretionary
    var essentialIds = ['exp-housing', 'exp-food', 'exp-utilities', 'exp-healthcare'];
    var discIds = ['exp-transportation', 'exp-personal', 'exp-entertainment',
                   'exp-travel', 'exp-subscriptions', 'exp-gifts', 'exp-misc'];

    var ess = 0, disc = 0;
    essentialIds.forEach(function(id) {
      var el = document.getElementById(id);
      if (el) ess += parseCurrency(el.value);
    });
    discIds.forEach(function(id) {
      var el = document.getElementById(id);
      if (el) disc += parseCurrency(el.value);
    });
    if (ess > 0)  appData.monthlyEssentialExpenses    = Math.round(ess);
    if (disc > 0) appData.monthlyDiscretionaryExpenses = Math.round(disc);

    localStorage.setItem('fire-app-data', JSON.stringify(appData));

    // Navigate to My DTFO using SPA navigation
    var navBtn = document.querySelector('.nav-btn[data-page="my-dtfo"]');
    if (navBtn) navBtn.click();
  }

  // ============================================================================
  // Init
  // ============================================================================
  function init() {
    // ---- Restore saved values from localStorage ----
    (function() {
      try {
        var saved = JSON.parse(localStorage.getItem('retirement-builder-data') || '{}');
        expenseCategories.forEach(function(cat) {
          var el = document.getElementById(cat.id);
          if (el && saved[cat.id] !== undefined) el.value = saved[cat.id];
        });
        if (saved.swr !== undefined) {
          var swrEl = document.getElementById('slider-swr');
          if (swrEl) swrEl.value = saved.swr;
        }
        if (saved.currentAge) {
          var ageEl = document.getElementById('rb-current-age');
          if (ageEl) ageEl.value = saved.currentAge;
        }
        if (saved.targetRetirementAge) {
          var tgtEl = document.getElementById('rb-target-age');
          if (tgtEl) tgtEl.value = saved.targetRetirementAge;
        }
      } catch(e) {}
    })();

    // Bind section collapse/expand
    document.querySelectorAll('.section-header').forEach(function(header) {
      header.addEventListener('click', function() {
        toggleSection(header);
      });
      header.addEventListener('keydown', function(e) {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          toggleSection(header);
        }
      });
    });

    // Bind FIRE type card selection
    document.querySelectorAll('.fire-type-card').forEach(function(card) {
      card.addEventListener('click', function() {
        selectFireTypeCard(card);
      });
      card.addEventListener('keydown', function(e) {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          selectFireTypeCard(card);
        }
      });
    });

    // Slider value display sync with ARIA
    document.querySelectorAll('input[type="range"]').forEach(function(slider) {
      var targetId = slider.getAttribute('data-target');
      var display = targetId ? document.getElementById(targetId) : null;
      if (display) {
        slider.addEventListener('input', function() {
          display.textContent = slider.value + '%';
          slider.setAttribute('aria-valuenow', slider.value);
          slider.setAttribute('aria-valuetext', slider.value + '%');
          recalculate();
        });
      }
    });

    // Bind SWR slider to store
    var sliderSWR = document.getElementById('slider-swr');
    if (sliderSWR) {
      sliderSWR.addEventListener('input', function() {
        if (window.RetirementStore) {
          window.RetirementStore.set('safeWithdrawalRate', parseFloat(sliderSWR.value) / 100);
        }
      });
    }

    // Expense input bindings -- all exp-* inputs trigger recalculate
    document.querySelectorAll('.exp-input').forEach(function(input) {
      input.addEventListener('input', function() {
        recalculate();
      });
    });

    // Age + life expectancy bindings
    ['rb-current-age', 'rb-target-age'].forEach(function(id) {
      var el = document.getElementById(id);
      if (el) el.addEventListener('input', function() { recalculate(); });
    });

    // Bind life expectancy input
    var lifeExpInput = document.getElementById('life-expectancy');
    if (lifeExpInput) {
      lifeExpInput.addEventListener('input', function() {
        var v = parseInt(lifeExpInput.value, 10);
        if (!isNaN(v) && v >= 60 && v <= 110) {
          if (window.RetirementStore) window.RetirementStore.set('lifeExpectancy', v);
          recalculate();
        }
      });
    }

    // Bind barista income input to recalculate
    ['barista-income'].forEach(function(id) {
      var el = document.getElementById(id);
      if (el) {
        el.addEventListener('input', function() {
          recalculate();
        });
      }
    });

    // Initialize store
    if (window.RetirementStore && window.RetirementStore.init) {
      window.RetirementStore.init('data/retirement-constants.json');
    }

    // Initialize location search
    if (window.RetirementLocation && window.RetirementLocation.init) {
      window.RetirementLocation.init('location-search');
    }

    // Initialize geographic comparison
    if (window.RetirementGeoCompare && window.RetirementGeoCompare.init) {
      window.RetirementGeoCompare.init();
    }

    // Initial calculation
    recalculate();

    // Subscribe to store changes for location updates etc.
    if (window.RetirementStore && window.RetirementStore.subscribe) {
      window.RetirementStore.subscribe(function() {
        recalculate();
      });
    }

    // Listen for location changes specifically
    if (window.RetirementLocation && window.RetirementLocation.onSelect) {
      window.RetirementLocation.onSelect(function() {
        recalculate();
      });
    }

    // Initialize onboarding wizard
    if (window.RetirementWizard) {
      window.RetirementWizard.init();
    }

    // Wire up export-to-sandbox button
    var exportBtn = document.getElementById('rb-export-sandbox-btn');
    if (exportBtn) exportBtn.addEventListener('click', exportToSandbox);

    // Initialize YNAB expense import
    initYnabExpenseImport();
  }

  window.FireRetirementInit = {
    init: init,
    openYnabExpenseModal: openYnabExpenseModal,
    exportToSandbox: exportToSandbox
  };
})();
