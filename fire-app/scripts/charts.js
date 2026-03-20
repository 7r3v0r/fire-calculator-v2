/**
 * FireCharts - D3.js chart rendering
 */
(function() {
  var tooltip;
  var margin = { top: 20, right: 30, bottom: 40, left: 70 };

  function fmt(n) {
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + (n / 1e3).toFixed(0) + 'k';
    return '$' + Math.round(n);
  }

  function fmtYears(y) {
    if (y === Infinity || isNaN(y)) return 'Never';
    var yrs = Math.floor(y);
    var mos = Math.round((y - yrs) * 12);
    if (mos === 12) { yrs++; mos = 0; }
    if (yrs === 0) return mos + ' months';
    if (mos === 0) return yrs + (yrs === 1 ? ' year' : ' years');
    return yrs + 'y ' + mos + 'm';
  }

  function getSize(containerId) {
    var el = document.getElementById(containerId);
    if (!el) return { w: 600, h: 350 };
    var rect = el.getBoundingClientRect();
    return {
      w: Math.max(300, rect.width - margin.left - margin.right),
      h: Math.max(200, rect.height - margin.top - margin.bottom)
    };
  }

  function clearChart(containerId) {
    var svg = d3.select('#' + containerId + ' svg');
    svg.selectAll('*').remove();
    return svg;
  }

  function createTooltip() {
    if (tooltip) return;
    tooltip = d3.select('body').append('div')
      .style('position', 'fixed')
      .style('pointer-events', 'none')
      .style('background', 'var(--bg-secondary)')
      .style('border', '1px solid var(--border)')
      .style('border-radius', '8px')
      .style('padding', '8px 12px')
      .style('font-size', '0.85rem')
      .style('box-shadow', '0 4px 12px rgba(0,0,0,0.15)')
      .style('z-index', '5000')
      .style('opacity', 0);
  }

  function showTooltip(html, event) {
    tooltip.html(html)
      .style('left', (event.clientX + 15) + 'px')
      .style('top', (event.clientY - 10) + 'px')
      .style('opacity', 1);
  }

  function hideTooltip() {
    tooltip.style('opacity', 0);
  }

  // ========================
  // NET WORTH PROJECTION
  // ========================
  function renderProjection(inputs, projection) {
    var id = 'chart-projection';
    var svg = clearChart(id);
    var size = getSize(id);
    var w = size.w, h = size.h;
    svg.attr('viewBox', '0 0 ' + (w + margin.left + margin.right) + ' ' + (h + margin.top + margin.bottom));
    var g = svg.append('g').attr('transform', 'translate(' + margin.left + ',' + margin.top + ')');

    if (!projection || projection.length === 0) {
      g.append('text').attr('x', w / 2).attr('y', h / 2)
        .attr('text-anchor', 'middle').attr('fill', 'var(--text-muted)')
        .text('Enter your financial details to see projections');
      return;
    }

    var fireNumber = window.FireEngine.calculateFireNumber(
      inputs.annualSpending * inputs.retirementSpendingRate,
      inputs.safeWithdrawalRate
    );

    var x = d3.scaleLinear().domain(d3.extent(projection, function(d) { return d.age; })).range([0, w]);
    var yMax = Math.max(d3.max(projection, function(d) { return d.netWorth; }), fireNumber * 1.1);
    var y = d3.scaleLinear().domain([0, yMax]).range([h, 0]);

    // Axes
    g.append('g').attr('transform', 'translate(0,' + h + ')')
      .call(d3.axisBottom(x).ticks(8).tickFormat(function(d) { return d; }))
      .selectAll('text').attr('fill', 'var(--text-secondary)');
    g.append('g')
      .call(d3.axisLeft(y).ticks(6).tickFormat(function(d) { return fmt(d); }))
      .selectAll('text').attr('fill', 'var(--text-secondary)');

    // Axis labels
    g.append('text').attr('x', w / 2).attr('y', h + 35).attr('text-anchor', 'middle')
      .attr('fill', 'var(--text-muted)').attr('font-size', '0.8rem').text('Age');
    g.append('text').attr('transform', 'rotate(-90)').attr('x', -h / 2).attr('y', -55)
      .attr('text-anchor', 'middle').attr('fill', 'var(--text-muted)').attr('font-size', '0.8rem').text('Net Worth');

    // FIRE number line
    if (fireNumber > 0 && fireNumber <= yMax) {
      g.append('line').attr('x1', 0).attr('x2', w)
        .attr('y1', y(fireNumber)).attr('y2', y(fireNumber))
        .attr('stroke', 'var(--accent-orange)').attr('stroke-dasharray', '6,4').attr('stroke-width', 1.5).attr('opacity', 0.7);
      g.append('text').attr('x', w - 5).attr('y', y(fireNumber) - 6)
        .attr('text-anchor', 'end').attr('fill', 'var(--accent-orange)').attr('font-size', '0.75rem').attr('font-weight', '600')
        .text('FIRE: ' + fmt(fireNumber));
    }

    // Gradient fill under line
    var defs = svg.append('defs');
    var grad = defs.append('linearGradient').attr('id', 'proj-grad').attr('x1', 0).attr('y1', 0).attr('x2', 0).attr('y2', 1);
    grad.append('stop').attr('offset', '0%').attr('stop-color', 'var(--accent-green)').attr('stop-opacity', 0.3);
    grad.append('stop').attr('offset', '100%').attr('stop-color', 'var(--accent-green)').attr('stop-opacity', 0.02);

    var area = d3.area()
      .x(function(d) { return x(d.age); })
      .y0(h)
      .y1(function(d) { return y(Math.max(0, d.netWorth)); });
    g.append('path').datum(projection).attr('d', area).attr('fill', 'url(#proj-grad)');

    // Line
    var line = d3.line()
      .x(function(d) { return x(d.age); })
      .y(function(d) { return y(d.netWorth); });
    g.append('path').datum(projection).attr('d', line)
      .attr('fill', 'none').attr('stroke', 'var(--accent-green)').attr('stroke-width', 2.5);

    // Crossover point
    var crossover = projection.find(function(d) { return d.netWorth >= fireNumber; });
    if (crossover) {
      g.append('circle')
        .attr('cx', x(crossover.age)).attr('cy', y(crossover.netWorth))
        .attr('r', 6).attr('fill', 'var(--accent-orange)')
        .attr('class', 'crossover-dot');
      g.append('text').attr('x', x(crossover.age)).attr('y', y(crossover.netWorth) - 14)
        .attr('text-anchor', 'middle').attr('fill', 'var(--accent-orange)')
        .attr('font-size', '0.75rem').attr('font-weight', '700')
        .text('FIRE at ' + crossover.age);
    }

    // Hover dots
    var focus = g.append('g').style('display', 'none');
    focus.append('circle').attr('r', 5).attr('fill', 'var(--accent-green)').attr('stroke', 'var(--bg-secondary)').attr('stroke-width', 2);
    focus.append('line').attr('class', 'focus-line').attr('stroke', 'var(--border)').attr('stroke-dasharray', '3,3');

    g.append('rect').attr('width', w).attr('height', h).attr('fill', 'none').attr('pointer-events', 'all')
      .on('mousemove', function(event) {
        var bisect = d3.bisector(function(d) { return d.age; }).left;
        var x0 = x.invert(d3.pointer(event, this)[0]);
        var i = bisect(projection, x0, 1);
        var d = i < projection.length ? projection[i] : projection[projection.length - 1];
        focus.style('display', null);
        focus.select('circle').attr('cx', x(d.age)).attr('cy', y(d.netWorth));
        focus.select('.focus-line').attr('x1', x(d.age)).attr('x2', x(d.age)).attr('y1', h).attr('y2', y(d.netWorth));
        showTooltip('<strong>Age ' + d.age + '</strong><br>Net Worth: ' + fmt(d.netWorth) +
          '<br>Passive Income: ' + fmt(d.passiveIncome), event);
      })
      .on('mouseout', function() { focus.style('display', 'none'); hideTooltip(); });
  }

  // ========================
  // MONTE CARLO FAN CHART
  // ========================
  function renderMonteCarlo(mcData) {
    var id = 'chart-monte-carlo';
    var svg = clearChart(id);
    var size = getSize(id);
    var w = size.w, h = size.h;
    svg.attr('viewBox', '0 0 ' + (w + margin.left + margin.right) + ' ' + (h + margin.top + margin.bottom));
    var g = svg.append('g').attr('transform', 'translate(' + margin.left + ',' + margin.top + ')');

    if (!mcData || !mcData.percentiles) {
      g.append('text').attr('x', w / 2).attr('y', h / 2)
        .attr('text-anchor', 'middle').attr('fill', 'var(--text-muted)')
        .text('Monte Carlo simulation will appear here');
      return;
    }

    var years = mcData.percentiles.p50.length;
    var x = d3.scaleLinear().domain([0, years]).range([0, w]);
    var allVals = mcData.percentiles.p10.concat(mcData.percentiles.p90);
    var y = d3.scaleLinear().domain([0, d3.max(allVals) * 1.05]).range([h, 0]);

    g.append('g').attr('transform', 'translate(0,' + h + ')')
      .call(d3.axisBottom(x).ticks(6).tickFormat(function(d) { return 'Y' + d; }))
      .selectAll('text').attr('fill', 'var(--text-secondary)');
    g.append('g').call(d3.axisLeft(y).ticks(5).tickFormat(fmt))
      .selectAll('text').attr('fill', 'var(--text-secondary)');

    // Bands
    var bands = [
      { upper: 'p90', lower: 'p10', opacity: 0.08 },
      { upper: 'p75', lower: 'p25', opacity: 0.15 }
    ];
    bands.forEach(function(band) {
      var area = d3.area()
        .x(function(d, i) { return x(i); })
        .y0(function(d, i) { return y(mcData.percentiles[band.lower][i]); })
        .y1(function(d, i) { return y(mcData.percentiles[band.upper][i]); });
      g.append('path')
        .datum(d3.range(years))
        .attr('d', area)
        .attr('fill', 'var(--accent-amber)')
        .attr('opacity', band.opacity);
    });

    // Median line
    var line = d3.line().x(function(d, i) { return x(i); }).y(function(d) { return y(d); });
    g.append('path').datum(mcData.percentiles.p50).attr('d', line)
      .attr('fill', 'none').attr('stroke', 'var(--accent-amber)').attr('stroke-width', 2.5);

    // Success rate label
    g.append('text').attr('x', w).attr('y', 0).attr('text-anchor', 'end')
      .attr('fill', 'var(--accent-green)').attr('font-size', '0.9rem').attr('font-weight', '700')
      .text('Success: ' + Math.round(mcData.successRate * 100) + '%');
  }

  // ========================
  // SAVINGS SENSITIVITY
  // ========================
  function renderSensitivity(inputs) {
    var id = 'chart-savings-sensitivity';
    var svg = clearChart(id);
    var size = getSize(id);
    var w = size.w, h = size.h;
    svg.attr('viewBox', '0 0 ' + (w + margin.left + margin.right) + ' ' + (h + margin.top + margin.bottom));
    var g = svg.append('g').attr('transform', 'translate(' + margin.left + ',' + margin.top + ')');

    if (!inputs.annualSpending) {
      g.append('text').attr('x', w / 2).attr('y', h / 2).attr('text-anchor', 'middle')
        .attr('fill', 'var(--text-muted)').text('Enter spending data to see sensitivity analysis');
      return;
    }

    var fireNumber = window.FireEngine.calculateFireNumber(
      inputs.annualSpending * inputs.retirementSpendingRate, inputs.safeWithdrawalRate);
    var deltas = [-200, -100, 0, 100, 200, 500, 1000];
    var bars = deltas.map(function(d) {
      var extra = d * 12;
      var yrs = window.FireEngine.calculateYearsToFire(inputs.netWorth, inputs.annualSavings + extra, fireNumber, inputs.annualReturn);
      return { label: (d >= 0 ? '+' : '') + '$' + d + '/mo', years: Math.min(yrs, 60), delta: d };
    });

    var x = d3.scaleBand().domain(bars.map(function(b) { return b.label; })).range([0, w]).padding(0.3);
    var y = d3.scaleLinear().domain([0, d3.max(bars, function(b) { return b.years; }) * 1.1]).range([h, 0]);

    g.append('g').attr('transform', 'translate(0,' + h + ')')
      .call(d3.axisBottom(x)).selectAll('text').attr('fill', 'var(--text-secondary)').attr('font-size', '0.7rem');
    g.append('g').call(d3.axisLeft(y).ticks(5).tickFormat(function(d) { return d + 'y'; }))
      .selectAll('text').attr('fill', 'var(--text-secondary)');

    g.selectAll('.bar').data(bars).enter().append('rect')
      .attr('x', function(b) { return x(b.label); })
      .attr('y', function(b) { return y(b.years); })
      .attr('width', x.bandwidth())
      .attr('height', function(b) { return h - y(b.years); })
      .attr('rx', 4)
      .attr('fill', function(b) { return b.delta === 0 ? 'var(--accent-amber)' : b.delta > 0 ? 'var(--accent-green)' : 'var(--accent-blue)'; })
      .attr('opacity', 0.8);

    g.selectAll('.bar-label').data(bars).enter().append('text')
      .attr('x', function(b) { return x(b.label) + x.bandwidth() / 2; })
      .attr('y', function(b) { return y(b.years) - 6; })
      .attr('text-anchor', 'middle').attr('fill', 'var(--text-primary)').attr('font-size', '0.75rem').attr('font-weight', '600')
      .text(function(b) { return fmtYears(b.years); });
  }

  // ========================
  // SPENDING IMPACT
  // ========================
  function renderSpendingImpact(inputs) {
    var id = 'chart-spending-impact';
    var svg = clearChart(id);
    var size = getSize(id);
    var w = size.w, h = size.h;
    svg.attr('viewBox', '0 0 ' + (w + margin.left + margin.right) + ' ' + (h + margin.top + margin.bottom));
    var g = svg.append('g').attr('transform', 'translate(' + margin.left + ',' + margin.top + ')');

    if (!inputs.annualSpending) {
      g.append('text').attr('x', w / 2).attr('y', h / 2).attr('text-anchor', 'middle')
        .attr('fill', 'var(--text-muted)').text('Enter spending data to see impact analysis');
      return;
    }

    var deltas = [-500, -300, -100, 0, 100, 300, 500];
    var points = deltas.map(function(d) {
      var adjustedSpending = inputs.annualSpending + d * 12;
      var fireNum = window.FireEngine.calculateFireNumber(adjustedSpending * inputs.retirementSpendingRate, inputs.safeWithdrawalRate);
      var yrs = window.FireEngine.calculateYearsToFire(inputs.netWorth, inputs.annualSavings, fireNum, inputs.annualReturn);
      return { delta: d, years: Math.min(yrs, 60) };
    });

    var x = d3.scaleLinear().domain(d3.extent(deltas)).range([0, w]);
    var y = d3.scaleLinear().domain([0, d3.max(points, function(p) { return p.years; }) * 1.1]).range([h, 0]);

    g.append('g').attr('transform', 'translate(0,' + h + ')')
      .call(d3.axisBottom(x).ticks(7).tickFormat(function(d) { return (d >= 0 ? '+' : '') + '$' + d; }))
      .selectAll('text').attr('fill', 'var(--text-secondary)');
    g.append('g').call(d3.axisLeft(y).ticks(5).tickFormat(function(d) { return d + 'y'; }))
      .selectAll('text').attr('fill', 'var(--text-secondary)');

    var line = d3.line().x(function(p) { return x(p.delta); }).y(function(p) { return y(p.years); }).curve(d3.curveMonotoneX);
    g.append('path').datum(points).attr('d', line)
      .attr('fill', 'none').attr('stroke', 'var(--accent-blue)').attr('stroke-width', 2.5);

    g.selectAll('.dot').data(points).enter().append('circle')
      .attr('cx', function(p) { return x(p.delta); }).attr('cy', function(p) { return y(p.years); })
      .attr('r', function(p) { return p.delta === 0 ? 6 : 4; })
      .attr('fill', function(p) { return p.delta === 0 ? 'var(--accent-amber)' : 'var(--accent-blue)'; });

    g.append('text').attr('x', w / 2).attr('y', h + 35).attr('text-anchor', 'middle')
      .attr('fill', 'var(--text-muted)').attr('font-size', '0.8rem').text('Monthly Spending Change');
  }

  // ========================
  // MILESTONE TIMELINE
  // ========================
  function renderMilestones(inputs, projection) {
    var id = 'chart-milestones';
    var svg = clearChart(id);
    var size = getSize(id);
    var w = size.w, h = size.h;
    svg.attr('viewBox', '0 0 ' + (w + margin.left + margin.right) + ' ' + (h + margin.top + margin.bottom));
    var g = svg.append('g').attr('transform', 'translate(' + margin.left + ',' + margin.top + ')');

    if (!projection || projection.length === 0) {
      g.append('text').attr('x', w / 2).attr('y', h / 2).attr('text-anchor', 'middle')
        .attr('fill', 'var(--text-muted)').text('Milestones will appear as you add data');
      return;
    }

    var fireNumber = window.FireEngine.calculateFireNumber(
      inputs.annualSpending * inputs.retirementSpendingRate, inputs.safeWithdrawalRate);
    var thresholds = [
      { val: 100000, label: '$100k', icon: '💯' },
      { val: 250000, label: '$250k', icon: '💰' },
      { val: 500000, label: '$500k', icon: '🏔️' },
      { val: 750000, label: '$750k', icon: '⭐' },
      { val: 1000000, label: '$1M', icon: '🎉' }
    ];
    if (fireNumber > 0) thresholds.push({ val: fireNumber, label: 'FIRE', icon: '🔥' });
    thresholds.sort(function(a, b) { return a.val - b.val; });

    var milestones = [];
    thresholds.forEach(function(t) {
      var entry = projection.find(function(p) { return p.netWorth >= t.val; });
      if (entry) milestones.push({ age: entry.age, label: t.label, icon: t.icon, val: t.val });
    });

    if (milestones.length === 0) {
      g.append('text').attr('x', w / 2).attr('y', h / 2).attr('text-anchor', 'middle')
        .attr('fill', 'var(--text-muted)').text('No milestones reached in projection');
      return;
    }

    var x = d3.scaleLinear()
      .domain([inputs.currentAge, Math.max(milestones[milestones.length - 1].age + 2, inputs.currentAge + 5)])
      .range([0, w]);

    // Timeline bar
    g.append('line').attr('x1', 0).attr('x2', w).attr('y1', h / 2).attr('y2', h / 2)
      .attr('stroke', 'var(--border)').attr('stroke-width', 3).attr('stroke-linecap', 'round');

    // Milestone markers
    milestones.forEach(function(m, i) {
      var cx = x(m.age);
      var above = i % 2 === 0;
      g.append('circle').attr('cx', cx).attr('cy', h / 2).attr('r', 8)
        .attr('fill', m.label === 'FIRE' ? 'var(--accent-orange)' : 'var(--accent-green)')
        .attr('stroke', 'var(--bg-secondary)').attr('stroke-width', 2);
      g.append('text').attr('x', cx).attr('y', above ? h / 2 - 40 : h / 2 + 50)
        .attr('text-anchor', 'middle').attr('font-size', '1.5rem').text(m.icon);
      g.append('text').attr('x', cx).attr('y', above ? h / 2 - 18 : h / 2 + 30)
        .attr('text-anchor', 'middle').attr('fill', 'var(--text-primary)').attr('font-size', '0.8rem').attr('font-weight', '700')
        .text(m.label);
      g.append('text').attr('x', cx).attr('y', above ? h / 2 - 55 : h / 2 + 68)
        .attr('text-anchor', 'middle').attr('fill', 'var(--text-muted)').attr('font-size', '0.7rem')
        .text('Age ' + m.age);
    });
  }

  // ========================
  // ASSET ALLOCATION
  // ========================
  function renderAllocation(inputs) {
    var id = 'chart-allocation';
    var svg = clearChart(id);
    var size = getSize(id);
    var w = size.w, h = size.h;
    svg.attr('viewBox', '0 0 ' + (w + margin.left + margin.right) + ' ' + (h + margin.top + margin.bottom));
    var g = svg.append('g').attr('transform', 'translate(' + ((w + margin.left + margin.right) / 2) + ',' + ((h + margin.top + margin.bottom) / 2) + ')');

    var slices = [
      { label: '401(k)', value: inputs.traditional401k, color: '#22c55e' },
      { label: 'Roth IRA', value: inputs.rothIRA, color: '#3b82f6' },
      { label: 'Trad IRA', value: inputs.traditionalIRA, color: '#a855f7' },
      { label: 'Brokerage', value: inputs.taxableBrokerage, color: '#f59e0b' },
      { label: 'Cash', value: inputs.cashEmergencyFund, color: '#6b7280' },
      { label: 'Home', value: inputs.homeEquity, color: '#f97316' },
      { label: 'Other', value: inputs.otherAssets, color: '#ec4899' }
    ].filter(function(s) { return s.value > 0; });

    if (slices.length === 0) {
      g.append('text').attr('text-anchor', 'middle').attr('fill', 'var(--text-muted)')
        .text('Your future empire starts here. Add your first account.');
      return;
    }

    var radius = Math.min(w, h) / 2 - 20;
    var pie = d3.pie().value(function(d) { return d.value; }).sort(null);
    var arc = d3.arc().innerRadius(radius * 0.55).outerRadius(radius);
    var labelArc = d3.arc().innerRadius(radius * 0.8).outerRadius(radius * 0.8);

    var arcs = g.selectAll('.arc').data(pie(slices)).enter().append('g');
    arcs.append('path').attr('d', arc).attr('fill', function(d) { return d.data.color; }).attr('opacity', 0.85)
      .attr('stroke', 'var(--bg-secondary)').attr('stroke-width', 2);

    arcs.filter(function(d) { return d.endAngle - d.startAngle > 0.3; })
      .append('text').attr('transform', function(d) { return 'translate(' + labelArc.centroid(d) + ')'; })
      .attr('text-anchor', 'middle').attr('fill', 'var(--text-primary)').attr('font-size', '0.7rem').attr('font-weight', '600')
      .text(function(d) { return d.data.label; });

    // Center total
    g.append('text').attr('text-anchor', 'middle').attr('dy', '-0.3em')
      .attr('fill', 'var(--text-muted)').attr('font-size', '0.75rem').text('Total Assets');
    g.append('text').attr('text-anchor', 'middle').attr('dy', '1.1em')
      .attr('fill', 'var(--text-primary)').attr('font-size', '1.2rem').attr('font-weight', '800')
      .text(fmt(inputs.totalAssets));
  }

  // ========================
  // DEBT PAYOFF
  // ========================
  function renderDebtPayoff(inputs) {
    var id = 'chart-debt-payoff';
    var svg = clearChart(id);
    var size = getSize(id);
    var w = size.w, h = size.h;
    svg.attr('viewBox', '0 0 ' + (w + margin.left + margin.right) + ' ' + (h + margin.top + margin.bottom));
    var g = svg.append('g').attr('transform', 'translate(' + margin.left + ',' + margin.top + ')');

    var debts = [
      { name: 'Mortgage', balance: inputs.mortgageBalance, rate: inputs.mortgageRate / 100, payment: inputs.mortgagePayment, color: '#ef4444' },
      { name: 'Student', balance: inputs.studentLoanBalance, rate: inputs.studentLoanRate / 100, payment: inputs.studentLoanPayment, color: '#f59e0b' },
      { name: 'Auto', balance: inputs.autoLoanBalance, rate: 0.06, payment: inputs.autoLoanPayment, color: '#3b82f6' },
      { name: 'Credit Card', balance: inputs.creditCardBalance, rate: 0.20, payment: Math.max(inputs.creditCardBalance * 0.03, 50), color: '#a855f7' }
    ].filter(function(d) { return d.balance > 0 && d.payment > 0; });

    if (debts.length === 0) {
      g.append('text').attr('x', w / 2).attr('y', h / 2).attr('text-anchor', 'middle')
        .attr('fill', 'var(--text-muted)').text("Nothing here \u2014 and that's a beautiful thing.");
      return;
    }

    // Simulate payoff paths
    var maxMonths = 360;
    var paths = debts.map(function(debt) {
      var pts = [{ month: 0, balance: debt.balance }];
      var bal = debt.balance;
      for (var m = 1; m <= maxMonths && bal > 0; m++) {
        var interest = bal * debt.rate / 12;
        bal = Math.max(0, bal + interest - debt.payment);
        pts.push({ month: m, balance: bal });
      }
      return { name: debt.name, color: debt.color, points: pts };
    });

    var maxMonth = d3.max(paths, function(p) { return p.points.length; });
    var x = d3.scaleLinear().domain([0, maxMonth]).range([0, w]);
    var y = d3.scaleLinear().domain([0, d3.max(debts, function(d) { return d.balance; })]).range([h, 0]);

    g.append('g').attr('transform', 'translate(0,' + h + ')')
      .call(d3.axisBottom(x).ticks(6).tickFormat(function(d) { return Math.floor(d / 12) + 'y'; }))
      .selectAll('text').attr('fill', 'var(--text-secondary)');
    g.append('g').call(d3.axisLeft(y).ticks(5).tickFormat(fmt))
      .selectAll('text').attr('fill', 'var(--text-secondary)');

    var line = d3.line().x(function(d) { return x(d.month); }).y(function(d) { return y(d.balance); });
    paths.forEach(function(p) {
      g.append('path').datum(p.points).attr('d', line)
        .attr('fill', 'none').attr('stroke', p.color).attr('stroke-width', 2);
    });

    // Legend
    var legend = g.append('g').attr('transform', 'translate(' + (w - 100) + ',10)');
    paths.forEach(function(p, i) {
      legend.append('rect').attr('x', 0).attr('y', i * 20).attr('width', 12).attr('height', 12).attr('rx', 2).attr('fill', p.color);
      legend.append('text').attr('x', 18).attr('y', i * 20 + 10).attr('fill', 'var(--text-secondary)')
        .attr('font-size', '0.75rem').text(p.name);
    });
  }

  // ========================
  // PUBLIC API
  // ========================
  function init() {
    createTooltip();
  }

  function update(inputs) {
    if (!inputs) return;
    var projYears = Math.max(10, (inputs.targetRetirementAge || 65) - (inputs.currentAge || 30) + 10);
    var projection = window.FireEngine.projectNetWorth(
      inputs.currentAge, inputs.netWorth, inputs.annualSavings,
      inputs.annualReturn, projYears, inputs.incomeRaise,
      inputs.inflation, inputs.useRealDollars
    );
    renderProjection(inputs, projection);
    renderSensitivity(inputs);
    renderSpendingImpact(inputs);
    renderMilestones(inputs, projection);
    renderAllocation(inputs);
    renderDebtPayoff(inputs);

    // Monte Carlo
    if (inputs.annualSpending > 0) {
      var fireNumber = window.FireEngine.calculateFireNumber(
        inputs.annualSpending * inputs.retirementSpendingRate, inputs.safeWithdrawalRate);
      var mcData = window.FireEngine.runMonteCarlo(fireNumber, fireNumber * inputs.safeWithdrawalRate, 30, 500);
      renderMonteCarlo(mcData);
    }

    return projection;
  }

  window.FireCharts = {
    init: init,
    update: update,
    renderMonteCarlo: renderMonteCarlo
  };
})();
