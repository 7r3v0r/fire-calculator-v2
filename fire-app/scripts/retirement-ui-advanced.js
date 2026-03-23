/**
 * retirement-ui-advanced.js
 * =========================================================================
 * Populates the Healthcare Bridge (Section 7) and Tax Strategy (Section 8)
 * panels with live calculated data from RetirementEngine.
 *
 * Subscribes to RetirementStore for reactive updates. Debounces at 500ms
 * to avoid thrashing on rapid slider/input changes.
 *
 * Dependencies:
 *   - window.RetirementStore   (state management)
 *   - window.RetirementEngine  (calculation functions)
 *
 * Exposed global: window.RetirementUIAdvanced
 * =========================================================================
 */

window.RetirementUIAdvanced = (function () {
  'use strict';

  // -----------------------------------------------------------------------
  // Constants
  // -----------------------------------------------------------------------

  var DEBOUNCE_MS = 500;
  var STYLE_ID = 'retirement-ui-advanced-styles';
  var MEDICARE_AGE = 65;

  // Account-type colour map (CSS custom properties with fallbacks)
  var SOURCE_COLORS = {
    taxable:         '#10b981',
    traditional:     '#6366f1',
    roth:            '#f59e0b',
    hsa:             '#06b6d4',
    social_security: '#8b5cf6',
    barista:         '#ec4899'
  };

  var SOURCE_LABELS = {
    taxable:         'Taxable',
    traditional:     'Traditional',
    roth:            'Roth',
    hsa:             'HSA',
    social_security: 'Soc. Security',
    barista:         'Barista'
  };

  // -----------------------------------------------------------------------
  // Helpers
  // -----------------------------------------------------------------------

  /** Format a number as $X,XXX */
  function fmtCurrency(n) {
    if (n == null || isNaN(n)) return '$0';
    var abs = Math.abs(Math.round(n));
    var formatted = abs.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return (n < 0 ? '-$' : '$') + formatted;
  }

  /** Format a number as $XXk for compact display */
  function fmtCompact(n) {
    if (n == null || isNaN(n)) return '$0';
    var abs = Math.abs(n);
    if (abs >= 1000) {
      return (n < 0 ? '-$' : '$') + Math.round(abs / 1000) + 'k';
    }
    return fmtCurrency(n);
  }

  /** Format a decimal as XX% */
  function fmtPercent(n) {
    if (n == null || isNaN(n)) return '0%';
    return Math.round(n * 100) + '%';
  }

  /** Safely parse a number, returning fallback on NaN. */
  function num(v, fallback) {
    var n = Number(v);
    return isNaN(n) ? fallback : n;
  }

  /** Create an element with optional className and text. */
  function el(tag, className, text) {
    var e = document.createElement(tag);
    if (className) e.className = className;
    if (text != null) e.textContent = text;
    return e;
  }

  /** Check if inputs have enough data to produce meaningful results. */
  function hasMinimumInputs(inputs) {
    var age = num(inputs.currentAge, 0);
    var retAge = num(inputs.targetRetirementAge, 0);
    return age > 0 && retAge > 0 && retAge > age;
  }

  /** Get the current calendar year. */
  function currentYear() {
    return new Date().getFullYear();
  }

  // -----------------------------------------------------------------------
  // CSS injection
  // -----------------------------------------------------------------------

  var stylesInjected = false;

  function injectStyles() {
    if (stylesInjected) return;
    if (document.getElementById(STYLE_ID)) { stylesInjected = true; return; }

    var css = [
      /* Summary cards */
      '.bridge-summary {',
      '  display: grid;',
      '  grid-template-columns: repeat(3, 1fr);',
      '  gap: 12px;',
      '  margin-bottom: 16px;',
      '}',
      '.bridge-stat {',
      '  text-align: center;',
      '  padding: 12px;',
      '  background: var(--section-bg-alt, #f3f4f6);',
      '  border-radius: 8px;',
      '}',
      '.bridge-stat-value {',
      '  font-size: 1.1rem;',
      '  font-weight: 700;',
      '  color: var(--text, #111);',
      '}',
      '.bridge-stat-label {',
      '  font-size: 0.75rem;',
      '  color: var(--text-secondary, #6b7280);',
      '  margin-top: 2px;',
      '}',

      /* Data tables */
      '.data-table {',
      '  width: 100%;',
      '  border-collapse: collapse;',
      '  font-size: 0.8rem;',
      '}',
      '.data-table th {',
      '  text-align: left;',
      '  padding: 6px 8px;',
      '  font-weight: 600;',
      '  color: var(--text-secondary, #6b7280);',
      '  border-bottom: 2px solid var(--border, #e5e7eb);',
      '  font-size: 0.72rem;',
      '  text-transform: uppercase;',
      '  letter-spacing: 0.03em;',
      '}',
      '.data-table td {',
      '  padding: 6px 8px;',
      '  border-bottom: 1px solid var(--border, #e5e7eb);',
      '  color: var(--text, #111);',
      '}',
      '.data-table tr:nth-child(even) {',
      '  background: var(--section-bg-alt, #f9fafb);',
      '}',
      '.data-table .highlight-row {',
      '  background: rgba(245,158,11,0.08);',
      '}',
      '.data-table .highlight-row td {',
      '  font-weight: 600;',
      '}',
      '.data-table .depleted {',
      '  color: var(--text-secondary, #9ca3af);',
      '  font-style: italic;',
      '}',
      '.data-table .medicare-row {',
      '  border-top: 2px solid var(--border, #e5e7eb);',
      '}',
      '.data-table .medicare-row td {',
      '  font-weight: 600;',
      '  color: var(--accent, #10b981);',
      '}',

      /* Sub-section titles */
      '.sub-section-title {',
      '  font-size: 0.88rem;',
      '  font-weight: 600;',
      '  color: var(--text, #111);',
      '  margin: 16px 0 10px;',
      '  display: flex;',
      '  align-items: center;',
      '  gap: 6px;',
      '  cursor: pointer;',
      '  user-select: none;',
      '}',
      '.sub-section-title .toggle-icon {',
      '  transition: transform 0.2s ease;',
      '  font-size: 0.7rem;',
      '}',
      '.sub-section-title.collapsed .toggle-icon {',
      '  transform: rotate(-90deg);',
      '}',
      '.sub-section-body {',
      '  overflow: hidden;',
      '  transition: max-height 0.3s ease;',
      '}',
      '.sub-section-body.collapsed {',
      '  max-height: 0 !important;',
      '  overflow: hidden;',
      '}',

      /* Roth ladder summary */
      '.roth-summary {',
      '  display: grid;',
      '  grid-template-columns: repeat(3, 1fr);',
      '  gap: 12px;',
      '  margin-bottom: 12px;',
      '}',

      /* Source colour dots in drawdown table */
      '.source-dot {',
      '  display: inline-block;',
      '  width: 8px;',
      '  height: 8px;',
      '  border-radius: 50%;',
      '  margin-right: 4px;',
      '  vertical-align: middle;',
      '}',

      /* Empty / info messages */
      '.adv-info-msg {',
      '  padding: 16px;',
      '  text-align: center;',
      '  color: var(--text-secondary, #6b7280);',
      '  font-size: 0.85rem;',
      '  line-height: 1.5;',
      '}',
      '.adv-info-msg strong {',
      '  color: var(--text, #111);',
      '}',

      /* Table wrapper for horizontal scroll on small screens */
      '.table-scroll {',
      '  overflow-x: auto;',
      '  -webkit-overflow-scrolling: touch;',
      '  margin-bottom: 8px;',
      '}',

      /* Account balance depletion marker */
      '.acct-depleted-badge {',
      '  display: inline-block;',
      '  font-size: 0.65rem;',
      '  background: var(--section-bg-alt, #f3f4f6);',
      '  color: var(--text-secondary, #9ca3af);',
      '  padding: 1px 5px;',
      '  border-radius: 4px;',
      '  margin-left: 4px;',
      '}',

      /* Responsive: stack summary cards on small screens */
      '@media (max-width: 600px) {',
      '  .bridge-summary, .roth-summary {',
      '    grid-template-columns: 1fr;',
      '  }',
      '}'
    ].join('\n');

    var styleEl = document.createElement('style');
    styleEl.id = STYLE_ID;
    styleEl.textContent = css;
    document.head.appendChild(styleEl);
    stylesInjected = true;
  }

  // -----------------------------------------------------------------------
  // Table-building helpers
  // -----------------------------------------------------------------------

  /**
   * Build a <table> with headers and rows using DOM methods.
   * @param {string[]} headers - Column header labels.
   * @param {Array<Array>} rows - Each row is an array of cell values/elements.
   * @param {object} [opts] - Optional: { rowClasses: function(rowIndex, rowData) }
   */
  function buildTable(headers, rows, opts) {
    opts = opts || {};
    var table = el('table', 'data-table');

    // thead
    var thead = document.createElement('thead');
    var headerRow = document.createElement('tr');
    for (var h = 0; h < headers.length; h++) {
      headerRow.appendChild(el('th', null, headers[h]));
    }
    thead.appendChild(headerRow);
    table.appendChild(thead);

    // tbody
    var tbody = document.createElement('tbody');
    for (var r = 0; r < rows.length; r++) {
      var tr = document.createElement('tr');

      // Allow custom row classes
      if (opts.rowClasses) {
        var cls = opts.rowClasses(r, rows[r]);
        if (cls) tr.className = cls;
      }

      for (var c = 0; c < rows[r].length; c++) {
        var td = document.createElement('td');
        var cellVal = rows[r][c];
        if (cellVal instanceof HTMLElement) {
          td.appendChild(cellVal);
        } else {
          td.textContent = cellVal != null ? cellVal : '';
        }
        tr.appendChild(td);
      }
      tbody.appendChild(tr);
    }
    table.appendChild(tbody);

    return table;
  }

  /** Wrap a table in a scrollable container. */
  function scrollWrap(table) {
    var wrapper = el('div', 'table-scroll');
    wrapper.appendChild(table);
    return wrapper;
  }

  /** Build a summary stat card. */
  function statCard(value, label) {
    var card = el('div', 'bridge-stat');
    card.appendChild(el('div', 'bridge-stat-value', value));
    card.appendChild(el('div', 'bridge-stat-label', label));
    return card;
  }

  /**
   * Create a collapsible sub-section.
   * @param {string} title
   * @param {HTMLElement} content
   * @param {boolean} [startCollapsed=false]
   */
  function collapsibleSubSection(title, content, startCollapsed) {
    var container = document.createDocumentFragment();

    var titleEl = el('div', 'sub-section-title' + (startCollapsed ? ' collapsed' : ''));
    var toggleIcon = el('span', 'toggle-icon', '\u25BC');
    titleEl.appendChild(toggleIcon);
    titleEl.appendChild(document.createTextNode(' ' + title));

    var bodyEl = el('div', 'sub-section-body' + (startCollapsed ? ' collapsed' : ''));
    bodyEl.appendChild(content);

    // Set initial max-height for open state
    if (!startCollapsed) {
      // Use a large value; the content will constrain itself
      bodyEl.style.maxHeight = '5000px';
    }

    titleEl.addEventListener('click', function () {
      var isCollapsed = titleEl.classList.toggle('collapsed');
      if (isCollapsed) {
        bodyEl.classList.add('collapsed');
        bodyEl.style.maxHeight = '0';
      } else {
        bodyEl.classList.remove('collapsed');
        bodyEl.style.maxHeight = '5000px';
      }
    });

    container.appendChild(titleEl);
    container.appendChild(bodyEl);
    return container;
  }

  // -----------------------------------------------------------------------
  // Healthcare Bridge renderer
  // -----------------------------------------------------------------------

  function renderHealthcareBridge(inputs) {
    var container = document.querySelector('#sec-healthcare .section-body');
    if (!container) return;

    // Clear existing content
    container.innerHTML = '';

    // Validate inputs
    if (!hasMinimumInputs(inputs)) {
      container.appendChild(infoMessage(
        'Enter your current age and target retirement age to see healthcare bridge projections.'
      ));
      return;
    }

    var retirementAge = num(inputs.targetRetirementAge, 55);

    // If already Medicare-eligible at retirement, show a simple message
    if (retirementAge >= MEDICARE_AGE) {
      container.appendChild(infoMessage(
        'No healthcare bridge needed \u2014 already Medicare eligible at your planned retirement age of ' + retirementAge + '.'
      ));
      return;
    }

    // Run the calculation
    var data = window.RetirementEngine.calculateHealthcareBridge(inputs);
    if (!data || data.length === 0) {
      container.appendChild(infoMessage(
        'Unable to calculate healthcare bridge. Please check your inputs.'
      ));
      return;
    }

    // Separate pre-Medicare (ACA) years from Medicare years
    var bridgeYears = [];
    var firstMedicareYear = null;
    for (var i = 0; i < data.length; i++) {
      if (data[i].source === 'aca') {
        bridgeYears.push(data[i]);
      } else if (data[i].source === 'medicare' && !firstMedicareYear) {
        firstMedicareYear = data[i];
      }
    }

    // ---- Summary cards ----
    var totalBridgeCost = 0;
    var hsaRunwayYears = 0;
    var hsaDepleted = false;
    for (var b = 0; b < bridgeYears.length; b++) {
      totalBridgeCost += bridgeYears[b].netCost;
      if (!hsaDepleted && bridgeYears[b].hsaRemaining > 0) {
        hsaRunwayYears = b + 1;
      } else if (!hsaDepleted && bridgeYears[b].hsaRemaining === 0 && bridgeYears[b].hsaWithdrawal > 0) {
        hsaRunwayYears = b + 1; // depletes during this year
        hsaDepleted = true;
      } else if (!hsaDepleted && bridgeYears[b].hsaWithdrawal === 0 && num(inputs.balanceHSA, 0) === 0) {
        // No HSA at all
        hsaDepleted = true;
      }
    }
    var yearsUntilMedicare = MEDICARE_AGE - retirementAge;

    var summaryGrid = el('div', 'bridge-summary');
    summaryGrid.appendChild(statCard(fmtCurrency(totalBridgeCost), 'Total Bridge Cost'));

    var hsaLabel = num(inputs.balanceHSA, 0) > 0
      ? (hsaRunwayYears + (hsaRunwayYears === 1 ? ' year' : ' years'))
      : 'No HSA';
    summaryGrid.appendChild(statCard(hsaLabel, 'HSA Runway'));
    summaryGrid.appendChild(statCard(yearsUntilMedicare + ' years', 'Years to Medicare'));
    container.appendChild(summaryGrid);

    // ---- Year-by-year table ----
    var headers = ['Age', 'Premium', 'Subsidy', 'Net Cost', 'HSA Used', 'Cumulative'];
    var rows = [];
    var hsaDepletedRow = -1;

    for (var j = 0; j < bridgeYears.length; j++) {
      var yr = bridgeYears[j];
      rows.push([
        yr.age,
        fmtCurrency(yr.premium),
        fmtCurrency(yr.estimatedSubsidy),
        fmtCurrency(yr.netCost),
        yr.hsaWithdrawal > 0 ? fmtCurrency(yr.hsaWithdrawal) : '\u2014',
        fmtCurrency(yr.cumulativeTotal)
      ]);

      // Track the row where HSA first runs out
      if (hsaDepletedRow < 0 && yr.hsaRemaining === 0 && yr.hsaWithdrawal > 0) {
        hsaDepletedRow = j;
      }
    }

    // Add Medicare transition row
    if (firstMedicareYear) {
      rows.push([
        MEDICARE_AGE + '+',
        'Medicare: ' + fmtCurrency(firstMedicareYear.premium) + '/yr',
        '\u2014',
        fmtCurrency(firstMedicareYear.netCost),
        '\u2014',
        '\u2014'
      ]);
    }

    var medicareRowIdx = rows.length - 1;

    var table = buildTable(headers, rows, {
      rowClasses: function (idx) {
        if (idx === hsaDepletedRow) return 'highlight-row';
        if (firstMedicareYear && idx === medicareRowIdx) return 'medicare-row';
        return '';
      }
    });

    container.appendChild(scrollWrap(table));
  }

  // -----------------------------------------------------------------------
  // Tax Strategy renderer
  // -----------------------------------------------------------------------

  function renderTaxStrategy(inputs) {
    var container = document.querySelector('#sec-tax .section-body');
    if (!container) return;

    // Clear existing content
    container.innerHTML = '';

    // Validate inputs
    if (!hasMinimumInputs(inputs)) {
      container.appendChild(infoMessage(
        'Enter your current age and target retirement age to see tax strategy projections.'
      ));
      return;
    }

    // --- A. Roth Conversion Ladder ---
    var rothContent = renderRothLadder(inputs);
    container.appendChild(collapsibleSubSection('Roth Conversion Ladder', rothContent, false));

    // --- B. Drawdown Strategy ---
    var drawdownContent = renderDrawdownStrategy(inputs);
    container.appendChild(collapsibleSubSection('Account Drawdown Strategy', drawdownContent, false));
  }

  // -----------------------------------------------------------------------
  // Roth Conversion Ladder
  // -----------------------------------------------------------------------

  function renderRothLadder(inputs) {
    var wrapper = document.createDocumentFragment();

    var data = window.RetirementEngine.calculateRothLadder(inputs);
    if (!data || data.length === 0) {
      wrapper.appendChild(infoMessage(
        'No Roth conversion ladder data. Add Traditional IRA or 401k balances to see conversion plans.'
      ));
      return wrapper;
    }

    // Filter to years with actual conversions
    var conversionYears = [];
    for (var i = 0; i < data.length; i++) {
      if (data[i].conversionAmount > 0) {
        conversionYears.push(data[i]);
      }
    }

    if (conversionYears.length === 0) {
      wrapper.appendChild(infoMessage(
        'No Roth conversions recommended. This usually means other income fills the lower tax brackets, or there is no Traditional balance to convert.'
      ));
      return wrapper;
    }

    // Summary stats
    var totalConverted = 0;
    var totalTax = 0;
    var firstAvailableAge = Infinity;
    var baseYear = currentYear();
    var currentAge = num(inputs.currentAge, 30);

    for (var c = 0; c < conversionYears.length; c++) {
      totalConverted += conversionYears[c].conversionAmount;
      totalTax += conversionYears[c].taxOnConversion;
      if (conversionYears[c].availableAge < firstAvailableAge) {
        firstAvailableAge = conversionYears[c].availableAge;
      }
    }

    var summaryGrid = el('div', 'roth-summary');
    summaryGrid.appendChild(statCard(fmtCurrency(totalConverted), 'Total Converted'));
    summaryGrid.appendChild(statCard(fmtCurrency(totalTax), 'Total Tax Paid'));
    summaryGrid.appendChild(statCard(
      'Age ' + firstAvailableAge,
      'First Available'
    ));
    wrapper.appendChild(summaryGrid);

    // Visual pipeline: conversion timeline
    var headers = ['Year', 'Age', 'Convert', 'Tax', 'Rate', 'Available', 'Trad. Left'];
    var rows = [];
    for (var r = 0; r < conversionYears.length; r++) {
      var entry = conversionYears[r];
      var calendarYear = baseYear + entry.year;
      var availCalYear = baseYear + entry.availableYear;
      rows.push([
        calendarYear,
        entry.age,
        fmtCurrency(entry.conversionAmount),
        fmtCurrency(entry.taxOnConversion),
        fmtPercent(entry.marginalRate),
        availCalYear + ' (age ' + entry.availableAge + ')',
        fmtCurrency(entry.traditionalRemaining)
      ]);
    }

    wrapper.appendChild(scrollWrap(buildTable(headers, rows)));

    return wrapper;
  }

  // -----------------------------------------------------------------------
  // Drawdown Strategy
  // -----------------------------------------------------------------------

  function renderDrawdownStrategy(inputs) {
    var wrapper = document.createDocumentFragment();

    var data = window.RetirementEngine.calculateDrawdownStrategy(inputs);
    if (!data || data.length === 0) {
      wrapper.appendChild(infoMessage(
        'No drawdown data. Set account balances to see your withdrawal strategy.'
      ));
      return wrapper;
    }

    // Build the table. Show every few years to keep it readable when
    // there are many years, but include key transition years.
    var headers = ['Age', 'Taxable', 'Trad.', 'Roth', 'HSA', 'SS', 'Bracket'];
    var rows = [];
    var rowMeta = []; // parallel array to track depletion events

    // Track when each account depletes
    var depletionAges = {
      taxable: null,
      traditional: null,
      roth: null,
      hsa: null
    };

    // Decide which rows to show:
    // - First 5 years always
    // - Then every 5th year
    // - Always show depletion years
    // - Always show last year
    var importantRows = {};
    for (var d = 0; d < data.length; d++) {
      var entry = data[d];
      var isFirst5 = d < 5;
      var isEvery5 = d % 5 === 0;
      var isLast = d === data.length - 1;

      // Detect depletions
      var depletionEvent = null;
      if (depletionAges.taxable === null && entry.accountBalances.taxable === 0 && d > 0) {
        depletionAges.taxable = entry.age;
        depletionEvent = 'taxable';
      }
      if (depletionAges.traditional === null && entry.accountBalances.traditional === 0 && d > 0) {
        depletionAges.traditional = entry.age;
        depletionEvent = depletionEvent ? depletionEvent + ',traditional' : 'traditional';
      }
      if (depletionAges.roth === null && entry.accountBalances.roth === 0 && d > 0) {
        depletionAges.roth = entry.age;
        depletionEvent = depletionEvent ? depletionEvent + ',roth' : 'roth';
      }
      if (depletionAges.hsa === null && entry.accountBalances.hsa === 0 && d > 0) {
        depletionAges.hsa = entry.age;
        depletionEvent = depletionEvent ? depletionEvent + ',hsa' : 'hsa';
      }

      if (isFirst5 || isEvery5 || isLast || depletionEvent) {
        importantRows[d] = depletionEvent;
      }
    }

    for (var idx = 0; idx < data.length; idx++) {
      if (!(idx in importantRows)) continue;

      var row = data[idx];
      var depEvent = importantRows[idx];

      // Extract source amounts
      var srcAmounts = {};
      for (var s = 0; s < row.sources.length; s++) {
        var src = row.sources[s];
        srcAmounts[src.source] = (srcAmounts[src.source] || 0) + src.amount;
      }

      // Build cells with coloured dots
      var taxableCell = buildSourceCell('taxable', srcAmounts.taxable, row.accountBalances.taxable, depEvent);
      var tradCell = buildSourceCell('traditional', srcAmounts.traditional, row.accountBalances.traditional, depEvent);
      var rothCell = buildSourceCell('roth', srcAmounts.roth, row.accountBalances.roth, depEvent);
      var hsaCell = buildSourceCell('hsa', srcAmounts.hsa, row.accountBalances.hsa, depEvent);
      var ssCell = srcAmounts.social_security ? fmtCompact(srcAmounts.social_security) : '\u2014';

      rows.push([
        row.age,
        taxableCell,
        tradCell,
        rothCell,
        hsaCell,
        ssCell,
        fmtPercent(row.taxBracket)
      ]);

      rowMeta.push(depEvent);
    }

    var table = buildTable(headers, rows, {
      rowClasses: function (rIdx) {
        if (rowMeta[rIdx]) return 'highlight-row';
        return '';
      }
    });

    wrapper.appendChild(scrollWrap(table));

    // Depletion legend
    var legend = el('div', 'adv-info-msg');
    var legendParts = [];
    if (depletionAges.taxable) legendParts.push('Taxable depletes at age ' + depletionAges.taxable);
    if (depletionAges.traditional) legendParts.push('Traditional depletes at age ' + depletionAges.traditional);
    if (depletionAges.roth) legendParts.push('Roth depletes at age ' + depletionAges.roth);
    if (depletionAges.hsa) legendParts.push('HSA depletes at age ' + depletionAges.hsa);

    if (legendParts.length > 0) {
      legend.textContent = legendParts.join(' \u00b7 ');
      wrapper.appendChild(legend);
    }

    return wrapper;
  }

  /**
   * Build a table cell for a drawdown source with colour dot and amount.
   * Shows "Depleted" marker when account runs out.
   */
  function buildSourceCell(sourceType, withdrawalAmount, balanceRemaining, depletionEvent) {
    var cell = document.createDocumentFragment();

    // Colour dot
    var dot = el('span', 'source-dot');
    dot.style.backgroundColor = SOURCE_COLORS[sourceType] || '#999';
    cell.appendChild(dot);

    if (withdrawalAmount && withdrawalAmount > 0) {
      cell.appendChild(document.createTextNode(fmtCompact(withdrawalAmount)));
    } else {
      var dash = el('span', 'depleted', '\u2014');
      cell.appendChild(dash);
    }

    // Add depletion badge if this account depleted this year
    if (depletionEvent && depletionEvent.indexOf(sourceType) !== -1) {
      var badge = el('span', 'acct-depleted-badge', 'depleted');
      cell.appendChild(badge);
    }

    return cell;
  }

  /** Build a friendly info message element. */
  function infoMessage(text) {
    return el('div', 'adv-info-msg', text);
  }

  // -----------------------------------------------------------------------
  // Remove "Coming in Phase 5" badges
  // -----------------------------------------------------------------------

  function removePhaseBadges() {
    var badges = document.querySelectorAll('#sec-healthcare .phase-badge, #sec-tax .phase-badge');
    for (var i = 0; i < badges.length; i++) {
      badges[i].parentNode.removeChild(badges[i]);
    }
  }

  // -----------------------------------------------------------------------
  // Public API
  // -----------------------------------------------------------------------

  var debounceTimer = null;
  var initialized = false;

  return {
    /**
     * Initialize the module. Subscribe to RetirementStore for live updates.
     * Safe to call multiple times (idempotent).
     */
    init: function () {
      if (initialized) return;
      initialized = true;

      injectStyles();
      removePhaseBadges();

      // Subscribe to store changes
      if (window.RetirementStore && typeof window.RetirementStore.subscribe === 'function') {
        window.RetirementStore.subscribe(this.scheduleUpdate.bind(this));
      }

      // Run an initial update
      this.update();
    },

    /**
     * Schedule a debounced update. Called on every store change to avoid
     * expensive recalculations during rapid input changes (e.g., slider drags).
     */
    scheduleUpdate: function () {
      var self = this;
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(function () {
        debounceTimer = null;
        self.update();
      }, DEBOUNCE_MS);
    },

    /**
     * Immediately recalculate and re-render both sections.
     */
    update: function () {
      if (!window.RetirementStore || !window.RetirementEngine) return;

      var inputs = window.RetirementStore.getAll();
      this.renderHealthcareBridge(inputs);
      this.renderTaxStrategy(inputs);
    },

    /**
     * Render the Healthcare Bridge section with year-by-year cost projections.
     * Replaces the section-body content entirely.
     * @param {object} inputs - From RetirementStore.getAll()
     */
    renderHealthcareBridge: function (inputs) {
      renderHealthcareBridge(inputs);
    },

    /**
     * Render the Tax Strategy section with Roth ladder and drawdown tables.
     * Replaces the section-body content entirely.
     * @param {object} inputs - From RetirementStore.getAll()
     */
    renderTaxStrategy: function (inputs) {
      renderTaxStrategy(inputs);
    }
  };
})();
