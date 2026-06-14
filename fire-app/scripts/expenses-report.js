(function() {
  var STORAGE_KEY = 'ynab-import-transactions';
  var CATEGORIES_KEY = 'ynab-expense-categories';
  var FILTERS_KEY = 'expense-report-filters';
  var CATEGORY_OPTIONS = ['Expense', 'Income', 'Debt Payment', 'Asset Purchase'];
  // Populated in init() from d3.schemeTableau10. Kept off the top level so a missing/late
  // d3 can't throw here and abort the IIFE before window.FireExpensesReport is assigned.
  var COLORS = [];
  var MARGIN = { top: 20, right: 40, bottom: 40, left: 60 };

  // State
  var allTransactions = [];
  var categoryMap = {};
  var timeWindow = 'all';
  var endMonth = ''; // '' = current month, 'YYYY-MM' = custom end month
  var chartType = 'area';
  var chartMode = 'actual';
  var selectedCats = new Set(CATEGORY_OPTIONS);
  var selectedAccounts = new Set();
  var selectedVendors = new Set(); // empty = show all, populated = show only these
  var selectedTypes = new Set();
  var selectedGroups = new Set();
  var colorMap = {};
  var lastMonthly = [];
  var lastFiltered = [];
  var lastCategories = [];
  var drilldownTxns = [];
  var drilldownSortCol = 'date';
  var drilldownSortAsc = false;
  var lastWaterfallCurrent = null;
  var lastWaterfallPrior = null;

  // ---- Init (one-time wiring) ----
  function init() {
    wireSubTabs();
    var importBtn = document.getElementById('empty-import-btn');
    if (importBtn) importBtn.addEventListener('click', function() { showView('import'); });

    // Charts are drawn with d3. If it failed to load, show a message in the charts
    // view but keep the sub-tabs working so the Import view stays reachable.
    if (typeof d3 === 'undefined') {
      console.error('[ExpensesReport] d3 is not loaded — charts cannot render.');
      var es = document.getElementById('empty-state');
      if (es) {
        es.hidden = false;
        es.innerHTML = '<div class="empty-state">' +
          '<div class="empty-state-icon">⚠️</div>' +
          '<h2>Charts unavailable</h2>' +
          '<p>The charting library (d3) failed to load, so spending charts can\'t be drawn. ' +
          'If you\'re offline or using a content blocker, that can prevent it from loading.</p>' +
          '</div>';
      }
      var dash = document.getElementById('ex-dashboard');
      if (dash) dash.hidden = true;
      return;
    }
    COLORS = d3.schemeTableau10;

    setupEventListeners();
    window.addEventListener('resize', debounce(function() {
      if (allTransactions.length) render();
    }, 250));

    refresh();
  }

  // ---- Refresh (idempotent; re-reads storage and renders) ----
  function refresh() {
    if (typeof d3 === 'undefined') return;
    allTransactions = loadTransactions();
    if (allTransactions.length === 0) {
      document.getElementById('empty-state').hidden = false;
      document.getElementById('ex-dashboard').hidden = true;
      return;
    }
    document.getElementById('empty-state').hidden = true;
    document.getElementById('ex-dashboard').hidden = false;

    // Load category classifications from ynab-import
    try { categoryMap = JSON.parse(localStorage.getItem(CATEGORIES_KEY)) || {}; } catch (e) { categoryMap = {}; }

    // Rebuild color map for expense groups (reset first to avoid stale entries)
    colorMap = {};
    var groups = uniqueValues(allTransactions, 'expenseGroup');
    groups.forEach(function(g, i) { colorMap[g] = COLORS[i % COLORS.length]; });

    // Reset filter sets to "all", then restore any cached filters
    selectedCats = new Set(CATEGORY_OPTIONS);
    selectedAccounts = new Set(uniqueValues(allTransactions, 'account'));
    selectedTypes = new Set(uniqueValues(allTransactions, 'expenseType'));
    selectedGroups = new Set(uniqueValues(allTransactions, 'expenseGroup'));
    selectedVendors = new Set();
    // Reset scalar view state too, so refresh() is idempotent even with no cached
    // filters; loadFilters() then restores any cached values over these defaults.
    timeWindow = 'all';
    endMonth = '';
    chartType = 'area';
    chartMode = 'actual';
    loadFilters();

    // Set month picker range from data
    var monthInput = document.getElementById('start-month');
    var dates = allTransactions.map(function(t) { return t.dateObj; }).filter(function(d) { return d; });
    if (dates.length > 0) {
      var minDate = new Date(Math.min.apply(null, dates));
      var maxDate = new Date(Math.max.apply(null, dates));
      monthInput.min = minDate.getFullYear() + '-' + String(minDate.getMonth() + 1).padStart(2, '0');
      monthInput.max = maxDate.getFullYear() + '-' + String(maxDate.getMonth() + 1).padStart(2, '0');
    }

    renderFilterCheckboxes();
    renderVendorTags();
    applyFilterUI();
    render();
  }

  // ---- Sub-tab navigation ----
  function showView(name) {
    document.querySelectorAll('.ex-subtab-btn').forEach(function(b) {
      b.classList.toggle('active', b.getAttribute('data-view') === name);
    });
    var chartsView = document.getElementById('ex-view-charts');
    var importView = document.getElementById('ex-view-import');
    if (chartsView) chartsView.hidden = (name !== 'charts');
    if (importView) importView.hidden = (name !== 'import');
    if (name === 'charts') refresh();
  }

  function wireSubTabs() {
    document.querySelectorAll('.ex-subtab-btn').forEach(function(btn) {
      btn.addEventListener('click', function() { showView(btn.getAttribute('data-view')); });
    });
  }

  // ---- Load data ----
  function loadTransactions() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      var txns = JSON.parse(raw);
      // Load category map for filtering
      var catMap = {};
      try { catMap = JSON.parse(localStorage.getItem(CATEGORIES_KEY)) || {}; } catch (e2) {}
      // Excluded categories and inflow groups
      var EXCLUDED_CATS = { 'Income': true, 'Asset Purchase': true, 'Debt Payment': true };
      // Filter to expenses only (positive amountNum), exclude non-expense categories, exclude inflow groups, parse dates
      return txns.filter(function(t) {
        if (!t.amountNum || t.amountNum <= 0 || !t.date) return false;
        var cat = catMap[t.expenseType] || 'Expense';
        if (EXCLUDED_CATS[cat]) return false;
        if ((t.expenseGroup || '').toLowerCase() === 'inflow') return false;
        return true;
      }).map(function(t) {
        var parts = t.date.split('/');
        t.dateObj = parts.length === 3 ? new Date(parts[2], parts[0] - 1, parts[1]) : new Date(t.date);
        return t;
      }).filter(function(t) { return !isNaN(t.dateObj.getTime()); });
    } catch (e) { return []; }
  }

  // ---- Filter by time window ----
  // ---- Sync month picker to reflect effective end ----
  function syncMonthPicker(filtered) {
    var monthInput = document.getElementById('start-month');
    if (endMonth) {
      monthInput.value = endMonth;
      return;
    }
    // Derive from filtered data — show latest month
    if (filtered.length > 0) {
      var dates = filtered.map(function(t) { return t.dateObj; }).filter(function(d) { return d; });
      if (dates.length > 0) {
        var maxDate = new Date(Math.max.apply(null, dates));
        monthInput.value = maxDate.getFullYear() + '-' + String(maxDate.getMonth() + 1).padStart(2, '0');
        return;
      }
    }
    monthInput.value = monthInput.max || '';
  }

  // ---- Vendor tags ----
  function renderVendorTags() {
    var container = document.getElementById('vendor-tags');
    container.innerHTML = '';
    selectedVendors.forEach(function(v) {
      var tag = document.createElement('span');
      tag.className = 'vendor-tag';
      tag.innerHTML = esc(v) + ' ';
      var removeBtn = document.createElement('button');
      removeBtn.className = 'vendor-tag-remove';
      removeBtn.innerHTML = '&times;';
      removeBtn.addEventListener('click', function() {
        selectedVendors.delete(v);
        renderVendorTags();
        render();
      });
      tag.appendChild(removeBtn);
      container.appendChild(tag);
    });
  }

  // ---- Filter persistence ----
  function saveFilters() {
    var data = {
      timeWindow: timeWindow,
      endMonth: endMonth,
      chartType: chartType,
      chartMode: chartMode,
      selectedCats: Array.from(selectedCats),
      selectedAccounts: Array.from(selectedAccounts),
      selectedVendors: Array.from(selectedVendors),
      selectedTypes: Array.from(selectedTypes),
      selectedGroups: Array.from(selectedGroups)
    };
    try { localStorage.setItem(FILTERS_KEY, JSON.stringify(data)); } catch (e) {}
  }

  function loadFilters() {
    try {
      var raw = localStorage.getItem(FILTERS_KEY);
      if (!raw) return;
      var data = JSON.parse(raw);
      if (data.timeWindow) timeWindow = data.timeWindow;
      if (data.endMonth !== undefined) endMonth = data.endMonth;
      if (data.chartType) chartType = data.chartType;
      if (data.chartMode) chartMode = data.chartMode;
      if (data.selectedCats) { selectedCats = new Set(data.selectedCats); }
      if (data.selectedAccounts) { selectedAccounts = new Set(data.selectedAccounts); }
      if (data.selectedVendors) { selectedVendors = new Set(data.selectedVendors); }
      if (data.selectedTypes) { selectedTypes = new Set(data.selectedTypes); }
      if (data.selectedGroups) { selectedGroups = new Set(data.selectedGroups); }
    } catch (e) {}
  }

  function applyFilterUI() {
    // Sync time pills — deactivate all if custom start month is set
    document.querySelectorAll('#time-pills .btn').forEach(function(btn) {
      var w = btn.getAttribute('data-window');
      btn.classList.toggle('active', !endMonth && w === timeWindow);
      // Grey out 1M on area chart
      if (chartType === 'area' && w === '1m') {
        btn.classList.add('disabled-pill');
        btn.classList.remove('active');
      } else if (chartType !== 'waterfall') {
        btn.classList.remove('disabled-pill');
      }
    });
    // Sync month picker
    document.getElementById('start-month').value = endMonth;
    // Sync chart type toggle
    document.querySelectorAll('#chart-type-toggle .chart-type-btn').forEach(function(btn) {
      btn.classList.toggle('active', btn.getAttribute('data-chart') === chartType);
    });
    // Sync chart mode toggle (hide if not area)
    var chartToggle = document.getElementById('chart-toggle');
    chartToggle.style.display = chartType === 'area' ? '' : 'none';
    document.querySelectorAll('#chart-toggle .btn').forEach(function(btn) {
      btn.classList.toggle('active', btn.getAttribute('data-mode') === chartMode);
    });
  }

  function filterByTime(txns) {
    // Determine end date: custom endMonth or latest in data
    var endDate;
    if (endMonth) {
      var parts = endMonth.split('-');
      // End of the selected month
      endDate = new Date(parseInt(parts[0]), parseInt(parts[1]), 0, 23, 59, 59);
    } else {
      endDate = new Date();
    }

    // Filter by end date first
    var filtered = txns.filter(function(t) { return t.dateObj <= endDate; });

    if (timeWindow === 'all') return filtered;

    // Snap cutoff to the 1st of the month, counting back from end date
    var cutoff;
    var endY = endDate.getFullYear();
    var endM = endDate.getMonth();
    if (timeWindow === '1m') {
      cutoff = new Date(endY, endM, 1);
    } else if (timeWindow === '3m') {
      cutoff = new Date(endY, endM - 2, 1);
    } else if (timeWindow === '6m') {
      cutoff = new Date(endY, endM - 5, 1);
    } else if (timeWindow === '1y') {
      cutoff = new Date(endY - 1, endM + 1, 1);
    } else {
      cutoff = new Date(0);
    }
    return filtered.filter(function(t) { return t.dateObj >= cutoff; });
  }

  // ---- Filter by categories ----
  function filterByCategories(txns) {
    return txns.filter(function(t) {
      var cat = categoryMap[t.expenseType] || 'Expense';
      var catMatch = selectedCats.has(cat);
      var acctMatch = !t.account || selectedAccounts.has(t.account);
      var vendorMatch = selectedVendors.size === 0 || selectedVendors.has(t.vendor);
      var typeMatch = !t.expenseType || selectedTypes.has(t.expenseType);
      var groupMatch = !t.expenseGroup || selectedGroups.has(t.expenseGroup);
      return catMatch && acctMatch && vendorMatch && typeMatch && groupMatch;
    });
  }

  // ---- Aggregate by month ----
  function aggregateByMonth(txns) {
    var months = {};
    txns.forEach(function(t) {
      var key = t.dateObj.getFullYear() + '-' + String(t.dateObj.getMonth() + 1).padStart(2, '0');
      if (!months[key]) months[key] = {};
      var group = t.expenseGroup || 'Uncategorized';
      months[key][group] = (months[key][group] || 0) + t.amountNum;
    });
    // Convert to sorted array
    var keys = Object.keys(months).sort();
    return keys.map(function(k) {
      var parts = k.split('-');
      var entry = { month: k, date: new Date(parseInt(parts[0]), parseInt(parts[1]) - 1, 1) };
      Object.keys(months[k]).forEach(function(type) { entry[type] = months[k][type]; });
      return entry;
    });
  }

  // ---- Compute KPIs ----
  function computeKPIs(txns, monthlyData) {
    var totalSpend = d3.sum(txns, function(t) { return t.amountNum; });
    var numMonths = monthlyData.length || 1;
    var avgMonthly = totalSpend / numMonths;

    // Date range for daily burn
    var dates = txns.map(function(t) { return t.dateObj.getTime(); });
    var minDate = Math.min.apply(null, dates);
    var maxDate = Math.max.apply(null, dates);
    var days = Math.max(1, (maxDate - minDate) / 86400000 + 1);
    var dailyBurn = totalSpend / days;

    // Trend: compare last month vs prior month
    var trend = null;
    if (monthlyData.length >= 2) {
      var last = monthlyData[monthlyData.length - 1];
      var prior = monthlyData[monthlyData.length - 2];
      var lastTotal = sumMonthValues(last);
      var priorTotal = sumMonthValues(prior);
      if (priorTotal > 0) trend = ((lastTotal - priorTotal) / priorTotal) * 100;
    }

    var types = uniqueValues(txns, 'expenseType');
    var groups = uniqueValues(txns, 'expenseGroup');

    return { avgMonthly: avgMonthly, dailyBurn: dailyBurn, trend: trend, typeCount: types.length, groupCount: groups.length };
  }

  function sumMonthValues(monthEntry) {
    var sum = 0;
    Object.keys(monthEntry).forEach(function(k) {
      if (k !== 'month' && k !== 'date') sum += monthEntry[k];
    });
    return sum;
  }

  // ---- Master render ----
  function render() {
    saveFilters();
    var filtered = filterByTime(allTransactions);
    filtered = filterByCategories(filtered);

    // Sync month picker to show the effective start date
    syncMonthPicker(filtered);

    if (filtered.length === 0) {
      document.getElementById('chart-container').innerHTML = '<div style="display:flex;align-items:center;justify-content:center;height:100%;color:var(--text-muted);font-size:0.9rem;">No data for selected filters</div>';
      document.getElementById('category-list').innerHTML = '';
      renderKPIs({ avgMonthly: 0, dailyBurn: 0, trend: null, typeCount: 0, groupCount: 0 });
      return;
    }

    var monthly = aggregateByMonth(filtered);
    var categories = getActiveCategories(monthly);
    var kpis = computeKPIs(filtered, monthly);

    lastMonthly = monthly;
    lastFiltered = filtered;
    lastCategories = categories;

    renderKPIs(kpis);

    if (chartType === 'treemap') {
      renderTreemap(filtered, categories);
      document.getElementById('chart-click-hint').textContent = 'Click a category to see its transactions';
    } else if (chartType === 'heatmap') {
      renderHeatmap(filtered);
      document.getElementById('chart-click-hint').textContent = 'Hover for daily totals, click a day to see that month\'s transactions';
    } else if (chartType === 'scatter') {
      renderScatter(filtered);
      document.getElementById('chart-click-hint').textContent = 'Hover for details, click a dot to drill into that month and group';
    } else if (chartType === 'waterfall') {
      // Waterfall ignores time pills — uses "from" month and prior month
      var waterfallFiltered = filterByCategories(allTransactions);
      var waterfallMonthly = aggregateByMonth(waterfallFiltered);
      var waterfallCats = getActiveCategories(waterfallMonthly);

      // Determine which month to use as "current"
      var monthInput = document.getElementById('start-month');
      var pickerVal = monthInput.value;
      var currentIdx = waterfallMonthly.length - 1; // default to latest
      if (pickerVal) {
        for (var wi = 0; wi < waterfallMonthly.length; wi++) {
          if (waterfallMonthly[wi].month === pickerVal) { currentIdx = wi; break; }
        }
      }
      // Need current and prior
      if (currentIdx >= 1) {
        var waterfallPair = [waterfallMonthly[currentIdx - 1], waterfallMonthly[currentIdx]];
        // Update lastFiltered so drilldown works with all data
        lastFiltered = waterfallFiltered;
        renderWaterfall(waterfallPair, waterfallCats);
      } else {
        renderWaterfall(waterfallMonthly, waterfallCats);
      }
      document.getElementById('chart-click-hint').textContent = 'Click a bar to compare vendor-level spending between months';
    } else {
      renderChart(monthly, categories);
      document.getElementById('chart-click-hint').textContent = 'Click a category area to drill into that group, or click a month label to see all transactions';
    }

    renderCategorySidebar(filtered, categories, monthly.length);

    // Hide drilldown when filters change
    document.getElementById('drilldown-card').hidden = true;
  }

  // ---- Get active categories from monthly data ----
  function getActiveCategories(monthly) {
    var cats = {};
    monthly.forEach(function(m) {
      Object.keys(m).forEach(function(k) {
        if (k !== 'month' && k !== 'date') cats[k] = (cats[k] || 0) + m[k];
      });
    });
    return Object.keys(cats).sort(function(a, b) { return cats[b] - cats[a]; });
  }

  // ---- Render KPIs ----
  function renderKPIs(kpis) {
    var grid = document.getElementById('kpi-grid');
    var trendHtml = kpis.trend !== null
      ? '<span class="' + (kpis.trend > 0 ? 'kpi-trend-up' : 'kpi-trend-down') + '">' +
        (kpis.trend > 0 ? '&#9650; ' : '&#9660; ') + Math.abs(kpis.trend).toFixed(1) + '%</span> vs prior month'
      : 'Need 2+ months of data';

    grid.innerHTML =
      '<div class="kpi-card"><div class="kpi-label">Avg Monthly Spend</div><div class="kpi-value">$' + fmt(kpis.avgMonthly) + '</div><div class="kpi-detail">per month</div></div>' +
      '<div class="kpi-card"><div class="kpi-label">Daily Burn Rate</div><div class="kpi-value">$' + fmt(kpis.dailyBurn) + '</div><div class="kpi-detail">per day</div></div>' +
      '<div class="kpi-card"><div class="kpi-label">Spending Trend</div><div class="kpi-value">' + (kpis.trend !== null ? (kpis.trend > 0 ? '+' : '') + kpis.trend.toFixed(1) + '%' : '--') + '</div><div class="kpi-detail">' + trendHtml + '</div></div>' +
      '<div class="kpi-card"><div class="kpi-label">Expense Categories</div><div class="kpi-value">' + kpis.typeCount + '</div><div class="kpi-detail">' + kpis.groupCount + ' groups</div></div>';
  }

  // ---- Render D3 stacked area chart ----
  function renderChart(monthly, categories) {
    var container = document.getElementById('chart-container');
    container.innerHTML = '';

    var rect = container.getBoundingClientRect();
    var width = rect.width || 600;
    var height = rect.height || 350;
    var innerW = width - MARGIN.left - MARGIN.right;
    var innerH = height - MARGIN.top - MARGIN.bottom;

    if (innerW < 50 || innerH < 50) return;

    // Ensure all categories exist in all months
    monthly.forEach(function(m) {
      categories.forEach(function(c) { if (m[c] === undefined) m[c] = 0; });
    });

    var svg = d3.select(container).append('svg')
      .attr('viewBox', '0 0 ' + width + ' ' + height)
      .attr('preserveAspectRatio', 'xMidYMid meet');

    var g = svg.append('g').attr('transform', 'translate(' + MARGIN.left + ',' + MARGIN.top + ')');

    // Scales
    var x = d3.scaleTime()
      .domain(d3.extent(monthly, function(d) { return d.date; }))
      .range([0, innerW]);

    var stack = d3.stack().keys(categories).order(d3.stackOrderNone).offset(
      chartMode === 'stacked' ? d3.stackOffsetExpand : d3.stackOffsetNone
    );

    var series = stack(monthly);

    var yMax = chartMode === 'stacked' ? 1 : d3.max(series, function(s) {
      return d3.max(s, function(d) { return d[1]; });
    }) || 100;

    var y = d3.scaleLinear().domain([0, yMax]).nice().range([innerH, 0]);

    var color = function(cat) { return colorMap[cat] || '#999'; };

    // Area generator
    var area = d3.area()
      .x(function(d) { return x(d.data.date); })
      .y0(function(d) { return y(d[0]); })
      .y1(function(d) { return y(d[1]); })
      .curve(d3.curveLinear);

    var bisect = d3.bisector(function(d) { return d.date; }).left;

    // Draw areas
    g.selectAll('.area-layer')
      .data(series)
      .join('path')
      .attr('class', 'area-layer')
      .attr('d', area)
      .attr('fill', function(d) { return color(d.key); })
      .attr('opacity', 0.8);

    // X axis
    g.append('g')
      .attr('transform', 'translate(0,' + innerH + ')')
      .call(d3.axisBottom(x).ticks(Math.min(monthly.length, 12)).tickFormat(d3.timeFormat('%b %Y')))
      .selectAll('text')
      .attr('font-size', '11px')
      .attr('fill', '#a8a29e')
      .style('cursor', 'pointer')
      .on('click', function(event, d) {
        renderDrilldown(d.getMonth(), d.getFullYear(), null);
      })
      .on('mouseover', function() { d3.select(this).attr('fill', '#f59e0b').attr('font-weight', '600'); })
      .on('mouseout', function() { d3.select(this).attr('fill', '#a8a29e').attr('font-weight', null); });

    // Y axis
    var yAxisFormat = chartMode === 'stacked'
      ? function(d) { return (d * 100).toFixed(0) + '%'; }
      : function(d) { return '$' + fmtShort(d); };

    g.append('g')
      .call(d3.axisLeft(y).ticks(6).tickFormat(yAxisFormat))
      .selectAll('text')
      .attr('font-size', '11px')
      .attr('fill', '#a8a29e');

    // Grid lines
    g.append('g')
      .attr('class', 'grid')
      .call(d3.axisLeft(y).ticks(6).tickSize(-innerW).tickFormat(''))
      .selectAll('line')
      .attr('stroke', '#e7e5e4')
      .attr('stroke-dasharray', '3,3');
    g.select('.grid .domain').remove();

    // Hover overlay
    var tooltip = document.getElementById('tooltip');

    var hoverLine = g.append('line')
      .attr('stroke', '#a8a29e')
      .attr('stroke-width', 1)
      .attr('stroke-dasharray', '4,4')
      .attr('y1', 0)
      .attr('y2', innerH)
      .style('opacity', 0);

    // Helper: find nearest month index from mouse x
    function nearestMonthIdx(event, refNode) {
      var coords = d3.pointer(event, refNode);
      var xDate = x.invert(coords[0]);
      var idx = bisect(monthly, xDate, 1);
      idx = Math.min(idx, monthly.length - 1);
      if (idx > 0) {
        var d0 = monthly[idx - 1], d1 = monthly[idx];
        idx = (xDate - d0.date > d1.date - xDate) ? idx : idx - 1;
      }
      return idx;
    }

    // Invisible click areas per category (drawn on top of visible areas)
    g.selectAll('.area-click-layer')
      .data(series)
      .join('path')
      .attr('class', 'area-click-layer')
      .attr('d', area)
      .attr('fill', 'transparent')
      .style('cursor', 'pointer')
      .on('mousemove', function(event) {
        var idx = nearestMonthIdx(event, g.node());
        var d = monthly[idx];
        if (!d) return;

        hoverLine.attr('x1', x(d.date)).attr('x2', x(d.date)).style('opacity', 1);

        var html = '<div class="tooltip-title">' + d3.timeFormat('%B %Y')(d.date) + '</div>';
        var total = 0;
        categories.forEach(function(c) { total += (d[c] || 0); });
        categories.forEach(function(c) {
          var val = d[c] || 0;
          if (val > 0) {
            var pct = total > 0 ? (val / total * 100).toFixed(1) : 0;
            html += '<div class="tooltip-row"><span class="tooltip-dot" style="background:' + color(c) + '"></span>' +
              '<span>' + c + '</span><span class="tooltip-value">$' + fmt(val) + ' (' + pct + '%)</span></div>';
          }
        });
        html += '<div class="tooltip-row" style="border-top:1px solid rgba(255,255,255,0.2);padding-top:4px;margin-top:4px;"><span style="font-weight:700">Total</span><span class="tooltip-value">$' + fmt(total) + '</span></div>';

        tooltip.innerHTML = html;
        tooltip.classList.add('show');

        var tx = event.clientX + 16;
        var ty = event.clientY - 10;
        if (tx + 280 > window.innerWidth) tx = event.clientX - 290;
        tooltip.style.left = tx + 'px';
        tooltip.style.top = ty + 'px';
      })
      .on('mouseleave', function() {
        hoverLine.style('opacity', 0);
        tooltip.classList.remove('show');
      })
      .on('click', function(event, seriesData) {
        var idx = nearestMonthIdx(event, g.node());
        var d = monthly[idx];
        if (!d) return;
        renderDrilldown(d.date.getMonth(), d.date.getFullYear(), seriesData.key);
      });
  }

  // ---- Render treemap ----
  function renderTreemap(filtered, categories) {
    var container = document.getElementById('chart-container');
    container.innerHTML = '';

    var rect = container.getBoundingClientRect();
    var width = rect.width || 600;
    var height = rect.height || 350;

    if (width < 50 || height < 50) return;

    // Aggregate total spend per expense group
    var groupTotals = {};
    var grandTotal = 0;
    filtered.forEach(function(t) {
      var g = t.expenseGroup || 'Uncategorized';
      groupTotals[g] = (groupTotals[g] || 0) + t.amountNum;
      grandTotal += t.amountNum;
    });

    // Build hierarchy data
    var children = Object.keys(groupTotals)
      .filter(function(g) { return groupTotals[g] > 0; })
      .map(function(g) { return { name: g, value: groupTotals[g] }; })
      .sort(function(a, b) { return b.value - a.value; });

    if (children.length === 0) {
      container.innerHTML = '<div style="display:flex;align-items:center;justify-content:center;height:100%;color:var(--text-muted);font-size:0.9rem;">No data for selected filters</div>';
      return;
    }

    var root = d3.hierarchy({ children: children })
      .sum(function(d) { return d.value; })
      .sort(function(a, b) { return b.value - a.value; });

    d3.treemap()
      .size([width, height])
      .paddingInner(3)
      .paddingOuter(3)
      .round(true)(root);

    // Create container div
    var treemapDiv = document.createElement('div');
    treemapDiv.className = 'treemap-container';
    treemapDiv.style.position = 'relative';
    treemapDiv.style.width = width + 'px';
    treemapDiv.style.height = height + 'px';

    root.leaves().forEach(function(leaf) {
      var cellW = leaf.x1 - leaf.x0;
      var cellH = leaf.y1 - leaf.y0;
      var pct = grandTotal > 0 ? (leaf.data.value / grandTotal * 100) : 0;
      var color = colorMap[leaf.data.name] || '#999';

      var cell = document.createElement('div');
      cell.className = 'treemap-cell';
      cell.style.left = leaf.x0 + 'px';
      cell.style.top = leaf.y0 + 'px';
      cell.style.width = cellW + 'px';
      cell.style.height = cellH + 'px';
      cell.style.backgroundColor = color;
      cell.setAttribute('data-group', leaf.data.name);
      cell.title = leaf.data.name + ': $' + fmt(leaf.data.value) + ' (' + pct.toFixed(1) + '%)';

      // Labels — show based on cell size
      var label = document.createElement('div');
      label.className = 'treemap-label';

      if (cellW > 60 && cellH > 40) {
        label.innerHTML = '<div class="treemap-name">' + esc(leaf.data.name) + '</div>' +
          '<div class="treemap-amount">$' + fmt(leaf.data.value) + '</div>' +
          (cellH > 55 ? '<div class="treemap-pct">' + pct.toFixed(1) + '%</div>' : '');
      } else if (cellW > 40 && cellH > 20) {
        label.innerHTML = '<div class="treemap-name">' + esc(leaf.data.name) + '</div>';
      }

      cell.appendChild(label);

      // Click -> drilldown for this group (all months)
      cell.addEventListener('click', function() {
        renderDrilldown(null, null, leaf.data.name);
      });

      treemapDiv.appendChild(cell);
    });

    container.appendChild(treemapDiv);
  }

  // ---- Render waterfall chart ----
  function renderWaterfall(monthly, categories) {
    var container = document.getElementById('chart-container');
    container.innerHTML = '';

    if (monthly.length < 2) {
      container.innerHTML = '<div style="display:flex;align-items:center;justify-content:center;height:100%;color:var(--text-muted);font-size:0.9rem;">Need at least 2 months of data for waterfall comparison</div>';
      return;
    }

    var current = monthly[monthly.length - 1];
    var prior = monthly[monthly.length - 2];
    var MONTHS_SHORT = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    var currentLabel = MONTHS_SHORT[current.date.getMonth()] + ' ' + current.date.getFullYear();
    var priorLabel = MONTHS_SHORT[prior.date.getMonth()] + ' ' + prior.date.getFullYear();

    lastWaterfallCurrent = current;
    lastWaterfallPrior = prior;

    // Build change bars per group
    var changeBars = [];
    var priorTotal = 0;
    var currentTotal = 0;

    categories.forEach(function(cat) {
      var priorVal = prior[cat] || 0;
      var currentVal = current[cat] || 0;
      var change = currentVal - priorVal;
      priorTotal += priorVal;
      currentTotal += currentVal;
      if (change !== 0) {
        changeBars.push({ name: cat, change: change, priorVal: priorVal, currentVal: currentVal, isStart: false, isEnd: false });
      }
    });

    changeBars.sort(function(a, b) { return Math.abs(b.change) - Math.abs(a.change); });

    // Full bar list: START + changes + END
    var bars = [];
    bars.push({ name: priorLabel, change: 0, priorVal: priorTotal, currentVal: priorTotal, isStart: true, isEnd: false, total: priorTotal });
    changeBars.forEach(function(b) { bars.push(b); });
    bars.push({ name: currentLabel, change: 0, priorVal: currentTotal, currentVal: currentTotal, isStart: false, isEnd: true, total: currentTotal });

    // Compute waterfall positions
    var cumulative = priorTotal;
    bars.forEach(function(b) {
      if (b.isStart) {
        b.start = 0; b.end = priorTotal;
      } else if (b.isEnd) {
        b.start = 0; b.end = currentTotal;
      } else {
        b.start = cumulative;
        b.end = cumulative + b.change;
        cumulative = b.end;
      }
    });

    // Subtitle
    var subtitle = document.createElement('div');
    subtitle.className = 'waterfall-subtitle';
    var totalChange = currentTotal - priorTotal;
    var changeSign = totalChange >= 0 ? '+' : '';
    subtitle.textContent = priorLabel + ' ($' + fmt(priorTotal) + ') \u2192 ' + currentLabel + ' ($' + fmt(currentTotal) + ')  |  Net: ' + changeSign + '$' + fmt(Math.abs(totalChange));
    container.appendChild(subtitle);

    // SVG
    var rect = container.getBoundingClientRect();
    var width = rect.width || 600;
    var height = (rect.height || 350) - 30;
    var margin = { top: 30, right: 20, bottom: 80, left: 70 };
    var innerW = width - margin.left - margin.right;
    var innerH = height - margin.top - margin.bottom;

    if (innerW < 50 || innerH < 50) return;

    var svg = d3.select(container).append('svg')
      .attr('viewBox', '0 0 ' + width + ' ' + height)
      .attr('preserveAspectRatio', 'xMidYMid meet');

    var g = svg.append('g').attr('transform', 'translate(' + margin.left + ',' + margin.top + ')');

    // X scale
    var x = d3.scaleBand()
      .domain(bars.map(function(b) { return b.name; }))
      .range([0, innerW])
      .padding(0.2);

    // Y scale: zoom into the change range with padding
    var changeVals = [];
    bars.forEach(function(b) {
      if (!b.isStart && !b.isEnd) { changeVals.push(b.start, b.end); }
    });
    // Include both totals to ensure they're in range
    changeVals.push(priorTotal, currentTotal);
    var dataMin = d3.min(changeVals);
    var dataMax = d3.max(changeVals);
    var dataRange = dataMax - dataMin || 1;
    var zoomPad = dataRange * 0.25;
    var yZoomMin = dataMin - zoomPad;
    var yZoomMax = dataMax + zoomPad;

    // The break threshold — start/end bars extend below this
    var breakY = yZoomMin;
    var breakHeight = 20; // pixels for the squiggly break zone

    var y = d3.scaleLinear()
      .domain([yZoomMin, yZoomMax])
      .nice()
      .range([innerH, 0]);

    // Grid (drawn first so bars render on top)
    g.append('g')
      .attr('class', 'grid')
      .call(d3.axisLeft(y).ticks(6).tickSize(-innerW).tickFormat(''))
      .selectAll('line')
      .attr('stroke', '#e7e5e4')
      .attr('stroke-dasharray', '3,3');
    g.select('.grid .domain').remove();

    // Draw change bars (normal scale)
    bars.forEach(function(b) {
      if (b.isStart || b.isEnd) return;
      var barTop = y(Math.max(b.start, b.end));
      var barBot = y(Math.min(b.start, b.end));
      g.append('rect')
        .attr('class', 'waterfall-bar')
        .attr('x', x(b.name))
        .attr('y', barTop)
        .attr('width', x.bandwidth())
        .attr('height', Math.max(1, barBot - barTop))
        .attr('fill', b.change > 0 ? '#ef4444' : '#22c55e')
        .attr('rx', 3)
        .attr('opacity', 0.85)
        .style('cursor', 'pointer')
        .on('click', function() {
          renderWaterfallDrilldown(b.name, current, prior);
        });
    });

    // Draw start and end total bars (extend to bottom with break)
    [bars[0], bars[bars.length - 1]].forEach(function(b) {
      var barTop = y(b.total);
      var barBot = innerH;
      var color = b.isStart ? '#78716c' : '#3b82f6';

      // Main bar from top to bottom
      g.append('rect')
        .attr('x', x(b.name))
        .attr('y', barTop)
        .attr('width', x.bandwidth())
        .attr('height', Math.max(1, barBot - barTop))
        .attr('fill', color)
        .attr('rx', 3)
        .attr('opacity', 0.7);

      // Squiggly break lines
      var breakMid = barBot - breakHeight;
      var bw = x.bandwidth();
      var bx = x(b.name);
      var segments = 8;
      var segW = bw / segments;
      var amp = 4;
      var lighterColor = b.isStart ? 'rgba(120,113,108,0.35)' : 'rgba(255,255,255,0.5)';

      function buildSquiggle(yBase) {
        var d = 'M' + bx + ',' + yBase;
        for (var s = 0; s < segments; s++) {
          var cx = bx + s * segW + segW * 0.5;
          var cy = yBase + (s % 2 === 0 ? amp : -amp);
          var ex = bx + (s + 1) * segW;
          d += ' Q' + cx + ',' + cy + ' ' + ex + ',' + yBase;
        }
        return d;
      }

      // Two squiggle lines, 6px apart
      g.append('path').attr('d', buildSquiggle(breakMid)).attr('fill', 'none').attr('stroke', lighterColor).attr('stroke-width', 2.5);
      g.append('path').attr('d', buildSquiggle(breakMid + 6)).attr('fill', 'none').attr('stroke', lighterColor).attr('stroke-width', 2.5);

      // Value label on total bars
      g.append('text')
        .attr('x', x(b.name) + x.bandwidth() / 2)
        .attr('y', barTop - 6)
        .attr('text-anchor', 'middle')
        .attr('font-size', '11px')
        .attr('font-weight', '700')
        .attr('fill', color)
        .text('$' + fmt(b.total));
    });

    // Connector lines between change bars
    for (var i = 1; i < bars.length - 2; i++) {
      var b1 = bars[i];
      var b2 = bars[i + 1];
      if (!b1.isStart && !b1.isEnd && !b2.isStart && !b2.isEnd) {
        g.append('line')
          .attr('x1', x(b1.name) + x.bandwidth())
          .attr('x2', x(b2.name))
          .attr('y1', y(b1.end))
          .attr('y2', y(b1.end))
          .attr('stroke', '#a8a29e')
          .attr('stroke-width', 1)
          .attr('stroke-dasharray', '3,3');
      }
    }

    // Connector from start bar to first change bar
    if (changeBars.length > 0) {
      g.append('line')
        .attr('x1', x(bars[0].name) + x.bandwidth())
        .attr('x2', x(bars[1].name))
        .attr('y1', y(priorTotal))
        .attr('y2', y(priorTotal))
        .attr('stroke', '#a8a29e')
        .attr('stroke-width', 1)
        .attr('stroke-dasharray', '3,3');

      // Connector from last change bar to end bar
      var lastChange = bars[bars.length - 2];
      g.append('line')
        .attr('x1', x(lastChange.name) + x.bandwidth())
        .attr('x2', x(bars[bars.length - 1].name))
        .attr('y1', y(lastChange.end))
        .attr('y2', y(lastChange.end))
        .attr('stroke', '#a8a29e')
        .attr('stroke-width', 1)
        .attr('stroke-dasharray', '3,3');
    }

    // Value labels on change bars
    bars.forEach(function(b) {
      if (b.isStart || b.isEnd) return;
      var barTop = y(Math.max(b.start, b.end));
      g.append('text')
        .attr('x', x(b.name) + x.bandwidth() / 2)
        .attr('y', barTop - 6)
        .attr('text-anchor', 'middle')
        .attr('font-size', '11px')
        .attr('font-weight', '600')
        .attr('fill', b.change > 0 ? '#ef4444' : '#22c55e')
        .text((b.change > 0 ? '+' : '') + '$' + fmt(Math.abs(b.change)));
    });

    // X axis
    g.append('g')
      .attr('transform', 'translate(0,' + innerH + ')')
      .call(d3.axisBottom(x))
      .selectAll('text')
      .attr('font-size', '10px')
      .attr('fill', function(d) {
        if (d === bars[0].name) return '#78716c';
        if (d === bars[bars.length - 1].name) return '#3b82f6';
        return '#a8a29e';
      })
      .attr('font-weight', function(d) {
        return (d === bars[0].name || d === bars[bars.length - 1].name) ? '700' : '400';
      })
      .attr('transform', 'rotate(-35)')
      .attr('text-anchor', 'end');

    // Y axis
    g.append('g')
      .call(d3.axisLeft(y).ticks(6).tickFormat(function(d) { return '$' + fmtShort(d); }))
      .selectAll('text')
      .attr('font-size', '11px')
      .attr('fill', '#a8a29e');

  }

  // ---- Render scatter plot ----
  function renderScatter(filtered) {
    var container = document.getElementById('chart-container');
    container.innerHTML = '';

    if (filtered.length === 0) {
      container.innerHTML = '<div style="display:flex;align-items:center;justify-content:center;height:100%;color:var(--text-muted);font-size:0.9rem;">No data for selected filters</div>';
      return;
    }

    var rect = container.getBoundingClientRect();
    var width = rect.width || 600;
    var height = rect.height || 350;
    var margin = { top: 20, right: 20, bottom: 40, left: 70 };
    var innerW = width - margin.left - margin.right;
    var innerH = height - margin.top - margin.bottom;

    if (innerW < 50 || innerH < 50) return;

    var svg = d3.select(container).append('svg')
      .attr('viewBox', '0 0 ' + width + ' ' + height)
      .attr('preserveAspectRatio', 'xMidYMid meet');

    var g = svg.append('g').attr('transform', 'translate(' + margin.left + ',' + margin.top + ')');

    // Scales
    var xExtent = d3.extent(filtered, function(t) { return t.dateObj; });
    var x = d3.scaleTime().domain(xExtent).range([0, innerW]);

    var yMax = d3.max(filtered, function(t) { return Math.abs(t.amountNum); }) || 100;
    var y = d3.scaleLinear().domain([0, yMax * 1.1]).nice().range([innerH, 0]);

    var color = function(t) { return colorMap[t.expenseGroup] || '#999'; };

    // Grid
    g.append('g')
      .attr('class', 'grid')
      .call(d3.axisLeft(y).ticks(6).tickSize(-innerW).tickFormat(''))
      .selectAll('line')
      .attr('stroke', '#e7e5e4')
      .attr('stroke-dasharray', '3,3');
    g.select('.grid .domain').remove();

    // Tooltip
    var tooltip = document.getElementById('tooltip');

    // Dots
    g.selectAll('.scatter-dot')
      .data(filtered)
      .join('circle')
      .attr('class', 'scatter-dot')
      .attr('cx', function(t) { return x(t.dateObj); })
      .attr('cy', function(t) { return y(Math.abs(t.amountNum)); })
      .attr('r', function(t) {
        var amt = Math.abs(t.amountNum);
        return Math.max(3, Math.min(10, Math.sqrt(amt) * 0.5));
      })
      .attr('fill', function(t) { return color(t); })
      .attr('opacity', 0.7)
      .attr('stroke', '#fff')
      .attr('stroke-width', 0.5)
      .style('cursor', 'pointer')
      .on('mouseover', function(event, t) {
        d3.select(this).attr('opacity', 1).attr('r', parseFloat(d3.select(this).attr('r')) + 2);
        var html = '<div class="tooltip-title">' + esc(t.vendor) + '</div>' +
          '<div class="tooltip-row"><span>' + esc(t.date) + '</span><span class="tooltip-value">$' + fmt(Math.abs(t.amountNum)) + '</span></div>' +
          '<div class="tooltip-row"><span class="tooltip-dot" style="background:' + color(t) + '"></span><span>' + esc(t.expenseGroup) + '</span></div>' +
          (t.expenseType ? '<div class="tooltip-row"><span>' + esc(t.expenseType) + '</span></div>' : '');
        tooltip.innerHTML = html;
        tooltip.classList.add('show');
        var tx = event.clientX + 16;
        var ty = event.clientY - 10;
        if (tx + 280 > window.innerWidth) tx = event.clientX - 290;
        tooltip.style.left = tx + 'px';
        tooltip.style.top = ty + 'px';
      })
      .on('mouseout', function() {
        var dot = d3.select(this);
        dot.attr('opacity', 0.7).attr('r', parseFloat(dot.attr('r')) - 2);
        tooltip.classList.remove('show');
      })
      .on('click', function(event, t) {
        // Drill into this transaction's month and group
        renderDrilldown(t.dateObj.getMonth(), t.dateObj.getFullYear(), t.expenseGroup);
      });

    // X axis
    g.append('g')
      .attr('transform', 'translate(0,' + innerH + ')')
      .call(d3.axisBottom(x).ticks(Math.min(12, filtered.length)).tickFormat(d3.timeFormat('%b %d')))
      .selectAll('text')
      .attr('font-size', '10px')
      .attr('fill', '#a8a29e');

    // Y axis
    g.append('g')
      .call(d3.axisLeft(y).ticks(6).tickFormat(function(d) { return '$' + fmtShort(d); }))
      .selectAll('text')
      .attr('font-size', '11px')
      .attr('fill', '#a8a29e');
  }

  // ---- Render heatmap (calendar) ----
  function renderHeatmap(filtered) {
    var container = document.getElementById('chart-container');
    container.innerHTML = '';

    if (filtered.length === 0) {
      container.innerHTML = '<div style="display:flex;align-items:center;justify-content:center;height:100%;color:var(--text-muted);font-size:0.9rem;">No data for selected filters</div>';
      return;
    }

    // Aggregate spend per day
    var dayTotals = {};
    filtered.forEach(function(t) {
      var key = t.dateObj.getFullYear() + '-' +
        String(t.dateObj.getMonth() + 1).padStart(2, '0') + '-' +
        String(t.dateObj.getDate()).padStart(2, '0');
      dayTotals[key] = (dayTotals[key] || 0) + Math.abs(t.amountNum);
    });

    var dayKeys = Object.keys(dayTotals).sort();
    if (dayKeys.length === 0) return;

    // Date range
    var startDate = new Date(dayKeys[0] + 'T12:00:00');
    var endDate = new Date(dayKeys[dayKeys.length - 1] + 'T12:00:00');

    // Build weeks array
    var DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    var MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

    // Color scale
    var maxSpend = d3.max(Object.values(dayTotals)) || 1;
    var colorScale = d3.scaleSequential(d3.interpolateOranges).domain([0, maxSpend]);

    // SVG sizing
    var cellSize = 18;
    var cellPad = 3;
    var cellTotal = cellSize + cellPad;
    var labelW = 32; // day labels

    // Count weeks
    var d = new Date(startDate);
    d.setDate(d.getDate() - d.getDay()); // start from Sunday
    var weekStart = new Date(d);
    var e = new Date(endDate);
    e.setDate(e.getDate() + (6 - e.getDay())); // end on Saturday
    var numWeeks = Math.ceil((e - weekStart) / (7 * 86400000)) + 1;

    var width = labelW + numWeeks * cellTotal + 20;
    var height = 7 * cellTotal + 40; // 7 rows + month labels

    var rect = container.getBoundingClientRect();
    var svgWidth = Math.max(width, rect.width || 600);

    var svg = d3.select(container).append('svg')
      .attr('viewBox', '0 0 ' + svgWidth + ' ' + height)
      .attr('preserveAspectRatio', 'xMidYMid meet');

    var g = svg.append('g').attr('transform', 'translate(' + ((svgWidth - width) / 2 + labelW) + ',25)');

    // Day labels (left side)
    [1, 3, 5].forEach(function(dayIdx) {
      g.append('text')
        .attr('x', -8)
        .attr('y', dayIdx * cellTotal + cellSize * 0.75)
        .attr('text-anchor', 'end')
        .attr('font-size', '9px')
        .attr('fill', '#a8a29e')
        .text(DAY_NAMES[dayIdx]);
    });

    // Draw cells
    var tooltip = document.getElementById('tooltip');
    var cursor = new Date(weekStart);
    var weekIdx = 0;
    var lastMonthLabel = -1;

    while (cursor <= e) {
      var dayOfWeek = cursor.getDay();
      var dateKey = cursor.getFullYear() + '-' +
        String(cursor.getMonth() + 1).padStart(2, '0') + '-' +
        String(cursor.getDate()).padStart(2, '0');

      var inRange = cursor >= startDate && cursor <= endDate;
      var spend = dayTotals[dateKey] || 0;

      // Month label at first day of month or first visible cell
      if (cursor.getDate() === 1 || (weekIdx === 0 && dayOfWeek === 0)) {
        if (cursor.getMonth() !== lastMonthLabel) {
          g.append('text')
            .attr('x', weekIdx * cellTotal)
            .attr('y', -6)
            .attr('font-size', '10px')
            .attr('fill', '#78716c')
            .attr('font-weight', '600')
            .text(MONTH_NAMES[cursor.getMonth()]);
          lastMonthLabel = cursor.getMonth();
        }
      }

      if (inRange) {
        var cell = g.append('rect')
          .attr('x', weekIdx * cellTotal)
          .attr('y', dayOfWeek * cellTotal)
          .attr('width', cellSize)
          .attr('height', cellSize)
          .attr('rx', 3)
          .attr('fill', spend > 0 ? colorScale(spend) : '#f5f5f4')
          .attr('stroke', '#e7e5e4')
          .attr('stroke-width', 0.5)
          .style('cursor', spend > 0 ? 'pointer' : 'default')
          .datum({ dateKey: dateKey, spend: spend, date: new Date(cursor) });

        cell.on('mouseover', function(event, d) {
            d3.select(this).attr('stroke', '#f59e0b').attr('stroke-width', 2);
            if (d.spend > 0) {
              var html = '<div class="tooltip-title">' + d3.timeFormat('%B %d, %Y')(d.date) + '</div>' +
                '<div class="tooltip-row"><span>Total Spend</span><span class="tooltip-value">$' + fmt(d.spend) + '</span></div>';
              tooltip.innerHTML = html;
              tooltip.classList.add('show');
              var tx = event.clientX + 16;
              var ty = event.clientY - 10;
              if (tx + 280 > window.innerWidth) tx = event.clientX - 290;
              tooltip.style.left = tx + 'px';
              tooltip.style.top = ty + 'px';
            }
          })
          .on('mouseout', function() {
            d3.select(this).attr('stroke', '#e7e5e4').attr('stroke-width', 0.5);
            tooltip.classList.remove('show');
          })
          .on('click', function(event, d) {
            if (d.spend > 0) {
              renderDrilldown(d.date.getMonth(), d.date.getFullYear(), null);
            }
          });
      }

      // Advance
      cursor.setDate(cursor.getDate() + 1);
      if (cursor.getDay() === 0) weekIdx++;
    }

    // Legend
    var legendW = 120;
    var legendH = 10;
    var legendX = (width - labelW - legendW) / 2;
    var legendY = 7 * cellTotal + 12;

    var defs = svg.append('defs');
    var grad = defs.append('linearGradient').attr('id', 'heatmap-grad');
    grad.append('stop').attr('offset', '0%').attr('stop-color', colorScale(0));
    grad.append('stop').attr('offset', '100%').attr('stop-color', colorScale(maxSpend));

    var lg = g.append('g').attr('transform', 'translate(' + legendX + ',' + legendY + ')');
    lg.append('rect').attr('width', legendW).attr('height', legendH).attr('rx', 3).attr('fill', 'url(#heatmap-grad)');
    lg.append('text').attr('x', 0).attr('y', -3).attr('font-size', '9px').attr('fill', '#a8a29e').text('$0');
    lg.append('text').attr('x', legendW).attr('y', -3).attr('text-anchor', 'end').attr('font-size', '9px').attr('fill', '#a8a29e').text('$' + fmtShort(maxSpend));

    // Heatmap metrics
    var totalDays = 0, noSpend = 0, under50 = 0, under500 = 0, over500 = 0;
    var dc = new Date(startDate);
    while (dc <= endDate) {
      totalDays++;
      var dk = dc.getFullYear() + '-' +
        String(dc.getMonth() + 1).padStart(2, '0') + '-' +
        String(dc.getDate()).padStart(2, '0');
      var s = dayTotals[dk] || 0;
      if (s === 0) noSpend++;
      else if (s < 50) under50++;
      else if (s < 500) under500++;
      else over500++;
      dc.setDate(dc.getDate() + 1);
    }

    var avgDaily = totalDays > 0 ? d3.sum(Object.values(dayTotals)) / totalDays : 0;

    var metricsDiv = document.createElement('div');
    metricsDiv.className = 'heatmap-metrics';
    metricsDiv.innerHTML =
      '<div class="heatmap-stat"><span class="heatmap-stat-value">' + totalDays + '</span><span class="heatmap-stat-label">Total Days</span></div>' +
      '<div class="heatmap-stat"><span class="heatmap-stat-value" style="color:var(--accent-green)">' + noSpend + '</span><span class="heatmap-stat-label">No-Spend Days</span></div>' +
      '<div class="heatmap-stat"><span class="heatmap-stat-value">' + under50 + '</span><span class="heatmap-stat-label">Under $50</span></div>' +
      '<div class="heatmap-stat"><span class="heatmap-stat-value">' + under500 + '</span><span class="heatmap-stat-label">$50 &ndash; $500</span></div>' +
      '<div class="heatmap-stat"><span class="heatmap-stat-value" style="color:var(--accent-red)">' + over500 + '</span><span class="heatmap-stat-label">Over $500</span></div>' +
      '<div class="heatmap-stat"><span class="heatmap-stat-value">$' + fmt(avgDaily) + '</span><span class="heatmap-stat-label">Avg / Day</span></div>';
    container.appendChild(metricsDiv);
  }

  // ---- Waterfall drilldown (with period columns) ----
  function renderWaterfallDrilldown(groupName, currentMonth, priorMonth) {
    var MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];

    var currentM = currentMonth.date.getMonth();
    var currentY = currentMonth.date.getFullYear();
    var priorM = priorMonth.date.getMonth();
    var priorY = priorMonth.date.getFullYear();

    var currentLabel = MONTHS[currentM] + ' ' + currentY;
    var priorLabel = MONTHS[priorM] + ' ' + priorY;

    // Get transactions for both periods for this group
    var currentTxns = lastFiltered.filter(function(t) {
      return t.dateObj.getMonth() === currentM && t.dateObj.getFullYear() === currentY &&
        (t.expenseGroup || 'Uncategorized') === groupName;
    });
    var priorTxns = lastFiltered.filter(function(t) {
      return t.dateObj.getMonth() === priorM && t.dateObj.getFullYear() === priorY &&
        (t.expenseGroup || 'Uncategorized') === groupName;
    });

    // Build vendor-level comparison
    var vendorMap = {};
    currentTxns.forEach(function(t) {
      var v = t.vendor || 'Unknown';
      if (!vendorMap[v]) vendorMap[v] = { vendor: v, account: t.account, expenseType: t.expenseType, expenseGroup: t.expenseGroup, current: 0, prior: 0 };
      vendorMap[v].current += t.amountNum;
    });
    priorTxns.forEach(function(t) {
      var v = t.vendor || 'Unknown';
      if (!vendorMap[v]) vendorMap[v] = { vendor: v, account: t.account, expenseType: t.expenseType, expenseGroup: t.expenseGroup, current: 0, prior: 0 };
      vendorMap[v].prior += t.amountNum;
    });

    var rows = Object.values(vendorMap).sort(function(a, b) { return Math.abs(b.current - b.prior) - Math.abs(a.current - a.prior); });

    // Update drilldown table with extra columns
    var title = document.getElementById('drilldown-title');
    title.textContent = groupName + ' \u2014 ' + priorLabel + ' vs ' + currentLabel + ' (' + rows.length + ' vendors)';

    var thead = document.querySelector('#drilldown-table thead tr');
    thead.innerHTML =
      '<th class="sortable" data-sort="vendor">Vendor &#8645;</th>' +
      '<th class="sortable" data-sort="account">Account &#8645;</th>' +
      '<th class="sortable" data-sort="expenseType">Expense Type &#8645;</th>' +
      '<th class="sortable text-right" data-sort="prior">' + priorLabel + ' &#8645;</th>' +
      '<th class="sortable text-right" data-sort="current">' + currentLabel + ' &#8645;</th>' +
      '<th class="sortable text-right" data-sort="change">Change &#8645;</th>';

    var tbody = document.getElementById('drilldown-body');
    var html = '';
    var totalCurrent = 0, totalPrior = 0;
    rows.forEach(function(r) {
      var change = r.current - r.prior;
      totalCurrent += r.current;
      totalPrior += r.prior;
      var changeCls = change > 0 ? 'amount-out' : (change < 0 ? 'amount-in' : '');
      html += '<tr>' +
        '<td title="' + esc(r.vendor) + '">' + esc(r.vendor) + '</td>' +
        '<td>' + esc(r.account) + '</td>' +
        '<td>' + esc(r.expenseType) + '</td>' +
        '<td class="text-right">' + (r.prior > 0 ? '$' + fmt(r.prior) : '-') + '</td>' +
        '<td class="text-right">' + (r.current > 0 ? '$' + fmt(r.current) : '-') + '</td>' +
        '<td class="text-right ' + changeCls + '">' + (change > 0 ? '+' : '') + '$' + fmt(Math.abs(change)) + '</td>' +
        '</tr>';
    });
    tbody.innerHTML = html;

    // Summary
    var totalChange = totalCurrent - totalPrior;
    var changeCls = totalChange > 0 ? 'amount-out' : 'amount-in';
    document.getElementById('drilldown-summary').innerHTML =
      '<span class="stat"><span class="stat-label">' + priorLabel + '</span> <span class="stat-value">$' + fmt(totalPrior) + '</span></span>' +
      '<span class="stat"><span class="stat-label">' + currentLabel + '</span> <span class="stat-value">$' + fmt(totalCurrent) + '</span></span>' +
      '<span class="stat"><span class="stat-label">Change</span> <span class="stat-value ' + changeCls + '">' + (totalChange > 0 ? '+' : '') + '$' + fmt(Math.abs(totalChange)) + '</span></span>';

    // Store for sorting
    drilldownTxns = rows;
    drilldownSortCol = 'change';
    drilldownSortAsc = false;

    var card = document.getElementById('drilldown-card');
    card.hidden = false;
    card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  // ---- Category sidebar ----
  function renderCategorySidebar(txns, categories, numMonths) {
    var list = document.getElementById('category-list');
    var totals = {};
    txns.forEach(function(t) {
      var group = t.expenseGroup || 'Uncategorized';
      totals[group] = (totals[group] || 0) + t.amountNum;
    });

    var sorted = categories.filter(function(c) { return totals[c] > 0; });
    var html = '';
    sorted.forEach(function(c) {
      var avg = (totals[c] || 0) / Math.max(1, numMonths);
      html += '<div class="category-item">' +
        '<span class="category-dot" style="background:' + (colorMap[c] || '#999') + '"></span>' +
        '<span class="category-name" title="' + esc(c) + '">' + esc(c) + '</span>' +
        '<span class="category-amount">$' + fmt(avg) + '</span></div>';
    });
    list.innerHTML = html;
  }

  // ---- Drilldown table ----
  function renderDrilldown(month, year, expenseGroup) {
    var MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
    drilldownTxns = lastFiltered.filter(function(t) {
      // If month is null, skip month filter (treemap mode — all months)
      if (month !== null) {
        if (t.dateObj.getMonth() !== month || t.dateObj.getFullYear() !== year) return false;
      }
      if (expenseGroup) return (t.expenseGroup || 'Uncategorized') === expenseGroup;
      return true;
    });

    var title = document.getElementById('drilldown-title');
    var titleText = (month !== null) ? MONTHS[month] + ' ' + year : 'All Months';
    if (expenseGroup) titleText += ' \u2014 ' + expenseGroup;
    titleText += ' (' + drilldownTxns.length + ' transactions)';
    title.textContent = titleText;

    drilldownSortCol = 'date';
    drilldownSortAsc = false;
    renderDrilldownRows();
    renderDrilldownSummary();

    var card = document.getElementById('drilldown-card');
    card.hidden = false;
    card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function renderDrilldownRows() {
    var sorted = drilldownTxns.slice().sort(function(a, b) {
      var va, vb;
      if (drilldownSortCol === 'amount') {
        return drilldownSortAsc ? a.amountNum - b.amountNum : b.amountNum - a.amountNum;
      }
      if (drilldownSortCol === 'date') {
        return drilldownSortAsc ? a.dateObj - b.dateObj : b.dateObj - a.dateObj;
      }
      va = (a[drilldownSortCol] || '').toLowerCase();
      vb = (b[drilldownSortCol] || '').toLowerCase();
      if (va < vb) return drilldownSortAsc ? -1 : 1;
      if (va > vb) return drilldownSortAsc ? 1 : -1;
      return 0;
    });

    var html = '';
    sorted.forEach(function(t) {
      var cls = t.amountNum > 0 ? 'amount-out' : (t.amountNum < 0 ? 'amount-in' : '');
      html += '<tr>' +
        '<td>' + esc(t.date) + '</td>' +
        '<td title="' + esc(t.vendor) + '">' + esc(t.vendor) + '</td>' +
        '<td>' + esc(t.account) + '</td>' +
        '<td>' + esc(t.expenseType) + '</td>' +
        '<td>' + esc(t.expenseGroup) + '</td>' +
        '<td class="text-right ' + cls + '">$' + fmt(Math.abs(t.amountNum)) + '</td>' +
        '</tr>';
    });
    document.getElementById('drilldown-body').innerHTML = html;

    // Update header active state
    document.querySelectorAll('#drilldown-table th.sortable').forEach(function(th) {
      th.classList.toggle('sort-active', th.getAttribute('data-sort') === drilldownSortCol);
    });
  }

  function renderDrilldownSummary() {
    var total = 0;
    var groupTotals = {};
    drilldownTxns.forEach(function(t) {
      total += t.amountNum;
      var g = t.expenseGroup || 'Uncategorized';
      groupTotals[g] = (groupTotals[g] || 0) + t.amountNum;
    });
    var sumHtml = '<span class="stat"><span class="stat-label">Total</span> <span class="stat-value">$' + fmt(total) + '</span></span>';
    Object.keys(groupTotals).sort().forEach(function(g) {
      sumHtml += '<span class="stat"><span class="category-dot" style="background:' + (colorMap[g] || '#999') + ';display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:4px"></span>' +
        '<span class="stat-label">' + esc(g) + '</span> <span class="stat-value">$' + fmt(groupTotals[g]) + '</span></span>';
    });
    document.getElementById('drilldown-summary').innerHTML = sumHtml;
  }

  // ---- Filter checkboxes ----
  function renderFilterCheckboxes() {
    var accounts = uniqueValues(allTransactions, 'account');
    var types = uniqueValues(allTransactions, 'expenseType');
    var groups = uniqueValues(allTransactions, 'expenseGroup');

    renderCheckboxGroup('cat-filters', CATEGORY_OPTIONS, selectedCats, function() { render(); });
    renderCheckboxGroup('acct-filters', accounts, selectedAccounts, function() { render(); });
    renderCheckboxGroup('type-filters', types, selectedTypes, function() { render(); });
    renderCheckboxGroup('group-filters', groups, selectedGroups, function() { render(); });
  }

  function renderCheckboxGroup(containerId, values, selectedSet, onChange) {
    var container = document.getElementById(containerId);
    container.innerHTML = '';
    values.sort().forEach(function(val) {
      var label = document.createElement('label');
      label.className = 'filter-checkbox';
      var cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = selectedSet.has(val);
      cb.addEventListener('change', function() {
        if (cb.checked) selectedSet.add(val);
        else selectedSet.delete(val);
        onChange();
      });
      label.appendChild(cb);
      label.appendChild(document.createTextNode(val || 'Uncategorized'));
      container.appendChild(label);
    });
  }

  // ---- Event listeners ----
  function setupEventListeners() {
    // Time pills (clear custom start month when a pill is clicked)
    document.querySelectorAll('#time-pills .btn').forEach(function(btn) {
      btn.addEventListener('click', function() {
        var clickedWindow = btn.getAttribute('data-window');
        if (chartType === 'waterfall' || (chartType === 'area' && clickedWindow === '1m')) {
          // Shake to indicate disabled
          btn.classList.remove('shake');
          void btn.offsetWidth;
          btn.classList.add('shake');
          return;
        }
        document.querySelectorAll('#time-pills .btn').forEach(function(b) { b.classList.remove('active'); });
        btn.classList.add('active');
        timeWindow = btn.getAttribute('data-window');
        endMonth = '';
        document.getElementById('start-month').value = '';
        render();
      });
    });

    // Month picker (overrides time pills)
    document.getElementById('start-month').addEventListener('change', function() {
      endMonth = this.value;
      if (endMonth) {
        // Deactivate time pills
        document.querySelectorAll('#time-pills .btn').forEach(function(b) { b.classList.remove('active'); });
      }
      render();
    });

    // Chart type toggle
    document.querySelectorAll('#chart-type-toggle .chart-type-btn').forEach(function(btn) {
      btn.addEventListener('click', function() {
        document.querySelectorAll('#chart-type-toggle .chart-type-btn').forEach(function(b) { b.classList.remove('active'); });
        btn.classList.add('active');
        var prevType = chartType;
        chartType = btn.getAttribute('data-chart');
        document.getElementById('chart-toggle').style.display = chartType === 'area' ? '' : 'none';

        // When leaving waterfall, restore a safe time window
        if (prevType === 'waterfall' && chartType !== 'waterfall') {
          if (timeWindow === '1m' && chartType === 'area') {
            timeWindow = 'all';
          }
          endMonth = '';
          document.getElementById('start-month').value = '';
        }

        // Disable/enable time pills based on chart type
        document.querySelectorAll('#time-pills .btn').forEach(function(b) {
          var w = b.getAttribute('data-window');
          if (chartType === 'waterfall') {
            b.classList.add('disabled-pill');
            b.classList.remove('active');
          } else if (chartType === 'area' && w === '1m') {
            b.classList.add('disabled-pill');
            b.classList.remove('active');
          } else {
            b.classList.remove('disabled-pill');
          }
        });
        if (chartType !== 'waterfall') applyFilterUI();
        render();
      });
    });

    // Chart mode toggle
    document.querySelectorAll('#chart-toggle .btn').forEach(function(btn) {
      btn.addEventListener('click', function() {
        document.querySelectorAll('#chart-toggle .btn').forEach(function(b) { b.classList.remove('active'); });
        btn.classList.add('active');
        chartMode = btn.getAttribute('data-mode');
        render();
      });
    });

    // Filter panel collapse
    document.getElementById('filter-panel-toggle').addEventListener('click', function() {
      document.getElementById('filter-panel').classList.toggle('collapsed');
    });

    // Drilldown close
    document.getElementById('drilldown-close').addEventListener('click', function() {
      document.getElementById('drilldown-card').hidden = true;
    });

    // Vendor search
    var vendorInput = document.getElementById('vendor-search');
    var vendorResults = document.getElementById('vendor-results');

    vendorInput.addEventListener('input', function() {
      var q = vendorInput.value.toLowerCase().trim();
      var allVendors = uniqueValues(allTransactions, 'vendor');
      if (q.length === 0) {
        vendorResults.hidden = true;
        return;
      }
      var matches = allVendors.filter(function(v) {
        return v.toLowerCase().indexOf(q) !== -1 && !selectedVendors.has(v);
      }).slice(0, 15);

      if (matches.length === 0) {
        vendorResults.hidden = true;
        return;
      }

      vendorResults.innerHTML = '';
      matches.forEach(function(v) {
        var opt = document.createElement('div');
        opt.className = 'filter-vendor-option';
        opt.textContent = v;
        opt.addEventListener('click', function() {
          selectedVendors.add(v);
          vendorInput.value = '';
          vendorResults.hidden = true;
          renderVendorTags();
          render();
        });
        vendorResults.appendChild(opt);
      });
      vendorResults.hidden = false;
    });

    vendorInput.addEventListener('blur', function() {
      setTimeout(function() { vendorResults.hidden = true; }, 200);
    });

    renderVendorTags();

    // Drilldown sortable headers
    document.querySelectorAll('#drilldown-table th.sortable').forEach(function(th) {
      th.addEventListener('click', function() {
        var col = th.getAttribute('data-sort');
        if (drilldownSortCol === col) { drilldownSortAsc = !drilldownSortAsc; }
        else { drilldownSortCol = col; drilldownSortAsc = true; }
        renderDrilldownRows();
      });
    });

    // Select all / clear all — Categories
    document.getElementById('cat-select-all').addEventListener('click', function() {
      CATEGORY_OPTIONS.forEach(function(c) { selectedCats.add(c); });
      renderFilterCheckboxes();
      render();
    });
    document.getElementById('cat-clear-all').addEventListener('click', function() {
      selectedCats.clear();
      renderFilterCheckboxes();
      render();
    });

    // Select all / clear all — Accounts
    document.getElementById('acct-select-all').addEventListener('click', function() {
      uniqueValues(allTransactions, 'account').forEach(function(a) { selectedAccounts.add(a); });
      renderFilterCheckboxes();
      render();
    });
    document.getElementById('acct-clear-all').addEventListener('click', function() {
      selectedAccounts.clear();
      renderFilterCheckboxes();
      render();
    });

    // Select all / clear all — Types
    document.getElementById('type-select-all').addEventListener('click', function() {
      uniqueValues(allTransactions, 'expenseType').forEach(function(t) { selectedTypes.add(t); });
      renderFilterCheckboxes();
      render();
    });
    document.getElementById('type-clear-all').addEventListener('click', function() {
      selectedTypes.clear();
      renderFilterCheckboxes();
      render();
    });
    document.getElementById('group-select-all').addEventListener('click', function() {
      uniqueValues(allTransactions, 'expenseGroup').forEach(function(g) { selectedGroups.add(g); });
      renderFilterCheckboxes();
      render();
    });
    document.getElementById('group-clear-all').addEventListener('click', function() {
      selectedGroups.clear();
      renderFilterCheckboxes();
      render();
    });
  }

  // ---- Helpers ----
  function uniqueValues(arr, key) {
    var s = {};
    arr.forEach(function(r) { if (r[key]) s[r[key]] = 1; });
    return Object.keys(s);
  }

  function fmt(n) { return n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }

  function fmtShort(n) {
    if (n >= 1000000) return (n / 1000000).toFixed(1) + 'M';
    if (n >= 1000) return (n / 1000).toFixed(1) + 'k';
    return n.toFixed(0);
  }

  function esc(s) { return s ? s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;') : ''; }

  function debounce(fn, ms) {
    var timer;
    return function() {
      clearTimeout(timer);
      timer = setTimeout(fn, ms);
    };
  }

  window.FireExpensesReport = { init: init, refresh: refresh };
})();
