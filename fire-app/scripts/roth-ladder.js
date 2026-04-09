/* roth-ladder.js — Roth Ladder Simulator module (SPA-compatible)
   Exposes window.FireRothLadder = { init }
   D3 dependency is loaded by the SPA shell.
   Reads fire-app-data from localStorage.
*/
(function() {
  var STORAGE_KEY = 'fire-app-data';

  // 2024 federal tax brackets
  var BRACKETS = {
    single: {
      standardDeduction: 14600,
      brackets: [
        { rate: 0.10, upTo: 11600 },
        { rate: 0.12, upTo: 47150 },
        { rate: 0.22, upTo: 100525 },
        { rate: 0.24, upTo: 191950 },
        { rate: 0.32, upTo: 243725 },
        { rate: 0.35, upTo: 609350 },
        { rate: 0.37, upTo: Infinity }
      ]
    },
    married: {
      standardDeduction: 29200,
      brackets: [
        { rate: 0.10, upTo: 23200 },
        { rate: 0.12, upTo: 94300 },
        { rate: 0.22, upTo: 201050 },
        { rate: 0.24, upTo: 383900 },
        { rate: 0.32, upTo: 487450 },
        { rate: 0.35, upTo: 731200 },
        { rate: 0.37, upTo: Infinity }
      ]
    }
  };

  var FIRE_TYPES = {
    lean:    { emoji: '\ud83c\udf43', name: 'Lean FIRE',    color: '#22c55e', advice: 'Your low expenses are a superpower here. You\'ll likely fit your entire conversion inside the 12% bracket \u2014 or even lower \u2014 meaning you pay minimal tax on every dollar you convert. Focus on filling the 12% bracket ceiling each year to maximize tax-free future income.', tip: '\ud83d\udca1 Lean FIRE tip: Consider converting slightly more than you need each year to clear out Traditional accounts faster and lock in today\'s low rates.' },
    regular: { emoji: '\ud83d\udcca', name: 'Regular FIRE', color: '#f59e0b', advice: 'Regular FIRE expenses typically land right in the sweet spot of the 12% bracket. Your ladder will cover most of your annual needs, and you may supplement with taxable dividends or capital gains at 0% (if income stays low enough).', tip: '\ud83d\udca1 Regular FIRE tip: Track your total income (conversion + any dividends) to avoid accidentally crossing into the 22% bracket.' },
    fat:     { emoji: '\ud83c\udfaf', name: 'Fat FIRE',     color: '#f97316', advice: 'Higher expenses mean larger conversions \u2014 you\'ll likely push into the 22% bracket. That\'s still a great deal compared to ordinary income taxes during your working years. Consider spreading large balances across Roth conversions over 10-15 years to manage bracket creep.', tip: '\ud83d\udca1 Fat FIRE tip: A portion of your spending can come from taxable brokerage accounts (long-term capital gains taxed at 0-15%), reducing how much you need to convert.' },
    barista: { emoji: '\u2615', name: 'Barista FIRE', color: '#a855f7', advice: 'Your part-time income reduces the amount you need to withdraw from the ladder each year \u2014 and also reduces your conversion amount. Be careful: earned income + Roth conversion income combined could push you into a higher bracket than expected.', tip: '\ud83d\udca1 Barista FIRE tip: Subtract your part-time income from annual expenses to find your true conversion target. Your ladder may be smaller and simpler than you think.' },
    coast:   { emoji: '\ud83c\udf0a', name: 'Coast FIRE',   color: '#3b82f6', advice: 'Coast FIRE means you\'ve already saved enough \u2014 you\'re just letting it grow until traditional retirement age (59\u00bd). You likely won\'t need a full Roth ladder since you\'ll have penalty-free access to accounts by then. But conversions during low-income years between coasting and 59\u00bd can still be a smart tax move.', tip: '\ud83d\udca1 Coast FIRE tip: Even a few years of Roth conversions during low-income coasting years can meaningfully reduce your future RMDs (Required Minimum Distributions).' }
  };

  // --- Load from localStorage ---
  function loadAppData() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch (e) { return {}; }
  }

  // --- Tax calculation ---
  function calcTax(income, filing) {
    var config = BRACKETS[filing] || BRACKETS.single;
    var taxable = Math.max(0, income - config.standardDeduction);
    var tax = 0;
    var prev = 0;
    for (var i = 0; i < config.brackets.length; i++) {
      var b = config.brackets[i];
      if (taxable <= prev) break;
      var chunk = Math.min(taxable, b.upTo) - prev;
      if (chunk <= 0) break;
      tax += chunk * b.rate;
      prev = b.upTo;
    }
    return tax;
  }

  function effectiveRate(income, filing) {
    var tax = calcTax(income, filing);
    return income > 0 ? tax / income : 0;
  }

  // Top marginal bracket for a given taxable income
  function topBracket(taxableIncome, filing) {
    var config = BRACKETS[filing] || BRACKETS.single;
    var rate = 0;
    var prev = 0;
    for (var i = 0; i < config.brackets.length; i++) {
      var b = config.brackets[i];
      if (taxableIncome > prev) rate = b.rate;
      else break;
      prev = b.upTo;
    }
    return rate;
  }

  // Max conversion to stay within a given bracket ceiling
  function maxConversionForBracket(targetRate, filing, partTimeIncome) {
    var config = BRACKETS[filing] || BRACKETS.single;
    var ceiling = 0;
    for (var i = 0; i < config.brackets.length; i++) {
      if (config.brackets[i].rate <= targetRate) ceiling = config.brackets[i].upTo;
      else break;
    }
    // ceiling is max taxable income; gross = ceiling + standardDeduction - partTimeIncome
    return Math.max(0, ceiling + config.standardDeduction - (partTimeIncome || 0));
  }

  // --- Read inputs ---
  function getInputs() {
    return {
      tradIRA:     parseFloat(document.getElementById('in-trad-ira').value) || 0,
      k401:        parseFloat(document.getElementById('in-401k').value) || 0,
      roth:        parseFloat(document.getElementById('in-roth').value) || 0,
      taxable:     parseFloat(document.getElementById('in-taxable').value) || 0,
      cash:        parseFloat(document.getElementById('in-cash').value) || 0,
      age:         parseFloat(document.getElementById('in-age').value) || 35,
      retAge:      parseFloat(document.getElementById('in-ret-age').value) || 45,
      expenses:    parseFloat(document.getElementById('in-expenses').value) || 50000,
      fireType:    document.getElementById('in-fire-type').value,
      filing:      document.getElementById('in-filing').value,
      returnRate:  (parseFloat(document.getElementById('in-return').value) || 7) / 100,
      partTime:    parseFloat(document.getElementById('in-parttime').value) || 0
    };
  }

  // --- Build ladder data ---
  function buildLadder(inp) {
    var trad = inp.tradIRA + inp.k401;
    var bridge = inp.taxable + inp.cash;
    var netExpenses = Math.max(0, inp.expenses - inp.partTime);
    var filing = inp.filing;

    // Annual conversion = net annual expenses (we target to replace our spending)
    var annualConversion = netExpenses;

    // Tax on conversion (conversion is your "income" each year)
    var conversionTax = calcTax(annualConversion + inp.partTime, filing);
    var effRate = annualConversion > 0 ? effectiveRate(annualConversion + inp.partTime, filing) : 0;

    // Bridge: how many years can taxable/cash cover expenses (accounting for growth on remaining)
    // Simple: just divide. Could model growth but keep it simple.
    var bridgeYears = netExpenses > 0 ? bridge / netExpenses : Infinity;
    var bridgeShortfall = Math.max(0, 5 * netExpenses - bridge); // need 5 years of bridge

    // Years 0..19 post retirement
    var rows = [];
    var bridgeRemaining = bridge;
    var tradRemaining = trad;
    // Track conversions: {year: amount} -> accessible in year+5
    var conversions = {};

    for (var yr = 0; yr < 20; yr++) {
      var age = inp.retAge + yr;
      var phase, withdrawFrom, conversion, taxOwed, accessible;

      // Accessible ladder = conversion made 5 years ago
      accessible = conversions[yr - 5] || 0;

      // Determine conversion amount (can't convert more than trad balance)
      conversion = Math.min(annualConversion, tradRemaining);
      tradRemaining = Math.max(0, tradRemaining - conversion);
      // Apply growth to remaining trad
      tradRemaining = tradRemaining * (1 + inp.returnRate);

      taxOwed = conversion > 0 ? calcTax(conversion + inp.partTime, filing) : 0;
      conversions[yr] = conversion;

      // Determine phase & withdraw source
      if (bridgeRemaining >= netExpenses && yr < 5) {
        phase = 'Bridge';
        withdrawFrom = 'Taxable / Cash';
        bridgeRemaining -= netExpenses;
        bridgeRemaining = Math.max(0, bridgeRemaining);
      } else if (accessible >= netExpenses) {
        phase = 'Ladder';
        withdrawFrom = 'Roth Ladder';
        bridgeRemaining -= Math.max(0, netExpenses - accessible);
        bridgeRemaining = Math.max(0, bridgeRemaining);
      } else if (accessible > 0 && bridgeRemaining > 0) {
        phase = 'Both';
        withdrawFrom = 'Ladder + Bridge';
        bridgeRemaining -= Math.max(0, netExpenses - accessible);
        bridgeRemaining = Math.max(0, bridgeRemaining);
      } else if (accessible > 0) {
        phase = 'Ladder';
        withdrawFrom = 'Roth Ladder';
      } else {
        // Fallback: bridge only even if low
        phase = 'Bridge';
        withdrawFrom = 'Taxable / Cash';
        bridgeRemaining -= netExpenses;
        bridgeRemaining = Math.max(0, bridgeRemaining);
      }

      rows.push({
        yr: yr, age: age, phase: phase, withdrawFrom: withdrawFrom,
        conversion: conversion, taxOwed: taxOwed,
        bridgeRemaining: bridgeRemaining, tradRemaining: tradRemaining,
        accessible: accessible,
        pendingConversions: Object.keys(conversions)
          .filter(function(k) { return k > yr - 5 && k <= yr; })
          .reduce(function(sum, k) { return sum + (conversions[k] || 0); }, 0)
      });
    }

    return {
      rows: rows, trad: trad, bridge: bridge, netExpenses: netExpenses,
      annualConversion: annualConversion,
      conversionTax: conversionTax, effRate: effRate,
      bridgeYears: bridgeYears, bridgeShortfall: bridgeShortfall
    };
  }

  // --- Render metrics ---
  function fmt(n) {
    if (!isFinite(n)) return '\u221e';
    return '$' + Math.round(n).toLocaleString();
  }
  function fmtPct(n) {
    return (n * 100).toFixed(1) + '%';
  }

  function renderMetrics(inp, data) {
    // Annual conversion
    document.getElementById('m-conversion').textContent = fmt(data.annualConversion);
    // Tax
    var taxEl = document.getElementById('m-tax');
    taxEl.textContent = fmt(data.conversionTax);
    taxEl.className = 'metric-value ' + (data.effRate > 0.22 ? 'red' : data.effRate > 0.12 ? 'amber' : 'green');
    document.getElementById('m-tax-rate').textContent = 'Effective rate: ' + fmtPct(data.effRate);
    // Bridge
    document.getElementById('m-bridge').textContent = fmt(data.bridge);
    var bridgeYrsText = isFinite(data.bridgeYears) ? data.bridgeYears.toFixed(1) + ' years' : '\u221e years';
    document.getElementById('m-bridge-years').textContent = 'Covers ' + bridgeYrsText;
    // Shortfall
    var shortEl = document.getElementById('m-shortfall');
    if (data.bridgeShortfall > 0) {
      shortEl.textContent = fmt(data.bridgeShortfall);
      shortEl.className = 'metric-value red';
    } else {
      shortEl.textContent = 'None';
      shortEl.className = 'metric-value green';
    }
    // Trad total
    document.getElementById('m-trad-total').textContent = fmt(data.trad);
    var tradYrs = data.annualConversion > 0 ? (data.trad / data.annualConversion).toFixed(0) : '\u221e';
    document.getElementById('m-trad-years').textContent = 'Funds ~' + tradYrs + ' years of conversions';
  }

  // --- Render alerts ---
  function renderAlerts(inp, data) {
    var zone = document.getElementById('alert-zone');
    var html = '';
    if (data.bridgeShortfall > 0) {
      html += '<div class="alert danger"><span class="alert-icon">\u26a0\ufe0f</span><div>Your taxable + cash bridge covers only <strong>' + data.bridgeYears.toFixed(1) + ' years</strong> \u2014 you need 5. Consider saving an extra <strong>' + fmt(data.bridgeShortfall) + '</strong> before retiring, or plan to convert more in Year 1 using a 72(t) distribution.</div></div>';
    }
    if (data.bridge >= 5 * data.netExpenses) {
      html += '<div class="alert success"><span class="alert-icon">\u2705</span><div>Your bridge funds fully cover the 5-year waiting period. You\'re ready to start the ladder on Day 1 of retirement.</div></div>';
    }
    if (data.annualConversion > 0 && topBracket(data.annualConversion + inp.partTime - (BRACKETS[inp.filing].standardDeduction || 14600), inp.filing) >= 0.22) {
      html += '<div class="alert warning"><span class="alert-icon">\ud83d\udcb0</span><div>Your conversion amount pushes into the <strong>22%+ bracket</strong>. Consider splitting conversions or supplementing with taxable brokerage withdrawals (taxed at lower capital gains rates) to reduce the annual conversion needed.</div></div>';
    }
    if (inp.retAge >= 59.5) {
      html += '<div class="alert warning"><span class="alert-icon">\u2139\ufe0f</span><div>You\'re retiring at 59\u00bd or later \u2014 you already have penalty-free access to Traditional accounts. A Roth ladder is less critical, but Roth conversions can still reduce future Required Minimum Distributions (RMDs).</div></div>';
    }
    zone.innerHTML = html;
  }

  // --- Render bracket strategy ---
  function renderBracketStrategy(inp, data) {
    var filing = inp.filing;
    var config = BRACKETS[filing];
    var sd = config.standardDeduction;
    var max12 = maxConversionForBracket(0.12, filing, inp.partTime);
    var max22 = maxConversionForBracket(0.22, filing, inp.partTime);
    var conversion = data.annualConversion;
    var topRate = topBracket(Math.max(0, conversion + inp.partTime - sd), filing);
    var bracketClass = topRate <= 0.10 ? 'bracket-10' : topRate <= 0.12 ? 'bracket-12' : topRate <= 0.22 ? 'bracket-22' : 'bracket-24';
    var bracketLabel = Math.round(topRate * 100) + '%';

    var html = '<div style="margin-bottom:12px;">';
    html += '<div style="display:flex; align-items:center; gap:8px; margin-bottom:8px;">';
    html += '<span style="font-size:0.8rem; color:var(--text-secondary);">Your top bracket:</span>';
    html += '<span class="bracket-chip ' + bracketClass + '">' + bracketLabel + '</span>';
    html += '</div>';

    // Visual bracket bar
    html += '<div style="margin:12px 0 16px;">';
    var thresholds = [
      { label: '10%', max: sd + 11600, color: '#22c55e' },
      { label: '12%', max: max12, color: '#3b82f6' },
      { label: '22%', max: max22, color: '#f59e0b' }
    ];
    thresholds.forEach(function(t) {
      var pct = Math.min(100, (conversion / t.max) * 100);
      html += '<div style="margin-bottom:8px;">';
      html += '<div style="display:flex; justify-content:space-between; font-size:0.72rem; color:var(--text-secondary); margin-bottom:3px;">';
      html += '<span>' + t.label + ' bracket ceiling: ' + fmt(t.max) + '</span>';
      html += '<span>' + (conversion <= t.max ? 'Under limit' : 'Over') + '</span>';
      html += '</div>';
      html += '<div style="height:6px; background:var(--border); border-radius:3px; overflow:hidden;">';
      html += '<div style="height:100%; width:' + Math.min(100, pct) + '%; background:' + t.color + '; border-radius:3px; transition:width 0.4s ease;"></div>';
      html += '</div>';
      html += '</div>';
    });
    html += '</div>';

    html += '<p style="font-size:0.8rem; color:var(--text-secondary); line-height:1.5;">';
    if (conversion <= sd + config.brackets[0].upTo) {
      html += 'Excellent \u2014 your conversion is fully within the <strong style="color:#15803d;">10% bracket</strong>. Almost free money.';
    } else if (conversion <= max12) {
      html += 'Great \u2014 your entire conversion fits inside the <strong style="color:#1d4ed8;">12% bracket</strong>. This is the target sweet spot for most early retirees.';
    } else if (conversion <= max22) {
      html += 'Your conversion enters the <strong style="color:#b45309;">22% bracket</strong>. Still a solid deal if your working-years rate was higher. Consider reducing expenses or supplementing with taxable brokerage to stay in 12%.';
    } else {
      html += 'Your conversion reaches into <strong style="color:#dc2626;">24%+</strong>. Look for ways to reduce the annual conversion needed \u2014 taxable brokerage drawdowns or part-time income can offset how much you need from the ladder.';
    }
    html += '</p>';
    html += '</div>';

    document.getElementById('bracket-strategy').innerHTML = html;
  }

  // --- Render FIRE strategy ---
  function renderFireStrategy(fireType) {
    var ft = FIRE_TYPES[fireType] || FIRE_TYPES.regular;
    var html = '<div class="strategy-box" style="border-color:' + ft.color + '20;">';
    html += '<div class="strategy-box-title" style="color:' + ft.color + ';">' + ft.emoji + ' ' + ft.name + '</div>';
    html += '<p>' + ft.advice + '</p>';
    html += '<div class="strategy-tip">' + ft.tip + '</div>';
    html += '</div>';
    document.getElementById('fire-strategy').innerHTML = html;

    // Update badge
    var badge = document.getElementById('fire-type-badge');
    badge.textContent = ft.emoji + ' ' + ft.name;
    badge.style.background = ft.color + '18';
    badge.style.color = ft.color;
    badge.style.borderColor = ft.color + '40';
  }

  // --- Render table ---
  function renderTable(rows, netExpenses) {
    var tbody = document.getElementById('ladder-table-body');
    var html = '';
    rows.forEach(function(r) {
      var phaseClass = r.phase === 'Bridge' ? 'bridge' : r.phase === 'Ladder' ? 'ladder' : 'both';
      html += '<tr>';
      html += '<td class="td-year">Year ' + (r.yr + 1) + '</td>';
      html += '<td>' + r.age + '</td>';
      html += '<td><span class="td-phase ' + phaseClass + '">' + r.phase + '</span></td>';
      html += '<td style="font-size:0.78rem;">' + r.withdrawFrom + '</td>';
      html += '<td class="td-pos">' + (r.conversion > 0 ? fmt(r.conversion) : '<span class="td-muted">\u2014</span>') + '</td>';
      html += '<td class="' + (r.taxOwed > 0 ? 'td-neg' : 'td-muted') + '">' + (r.taxOwed > 0 ? fmt(r.taxOwed) : '\u2014') + '</td>';
      html += '<td>' + (r.bridgeRemaining > 0 ? fmt(r.bridgeRemaining) : '<span class="td-muted">$0</span>') + '</td>';
      html += '<td>' + fmt(r.tradRemaining) + '</td>';
      html += '<td>' + (r.accessible > 0 ? '<span class="td-accessible">' + fmt(r.accessible) + '</span>' : '<span class="td-waiting">Seasoning\u2026</span>') + '</td>';
      html += '</tr>';
    });
    tbody.innerHTML = html;
  }

  // --- Render pipeline chart (D3) ---
  function renderChart(rows, data) {
    var container = document.getElementById('pipeline-chart').parentElement;
    var W = Math.max(600, container.clientWidth - 2);
    var H = 320;
    var margin = { top: 20, right: 20, bottom: 40, left: 60 };
    var innerW = W - margin.left - margin.right;
    var innerH = H - margin.top - margin.bottom;

    d3.select('#pipeline-chart').selectAll('*').remove();
    var svg = d3.select('#pipeline-chart')
      .attr('width', W)
      .attr('height', H);
    var g = svg.append('g').attr('transform', 'translate(' + margin.left + ',' + margin.top + ')');

    var years = rows.map(function(r) { return 'Yr ' + (r.yr + 1); });
    var xScale = d3.scaleBand().domain(years).range([0, innerW]).padding(0.2);

    // Stack: bridge spend, conversion (seasoning), conversion (accessible)
    var maxVal = d3.max(rows, function(r) {
      return Math.max(data.netExpenses, r.conversion, r.accessible, r.bridgeRemaining / 5);
    });
    var yScale = d3.scaleLinear().domain([0, maxVal * 1.1]).range([innerH, 0]).nice();

    // Grid lines
    g.append('g')
      .attr('class', 'grid')
      .call(d3.axisLeft(yScale).tickSize(-innerW).tickFormat(''))
      .call(function(g) {
        g.select('.domain').remove();
        g.selectAll('.tick line').attr('stroke', '#e7e5e4').attr('stroke-dasharray', '3,3');
      });

    // X axis
    g.append('g')
      .attr('transform', 'translate(0,' + innerH + ')')
      .call(d3.axisBottom(xScale).tickSize(0))
      .call(function(g) {
        g.select('.domain').attr('stroke', '#e7e5e4');
        g.selectAll('text').attr('font-size', '11').attr('fill', '#57534e').attr('dy', '1.2em');
      });

    // Y axis
    g.append('g')
      .call(d3.axisLeft(yScale).ticks(5).tickFormat(function(d) {
        return d >= 1000 ? '$' + (d / 1000).toFixed(0) + 'k' : '$' + d;
      }))
      .call(function(g) {
        g.select('.domain').remove();
        g.selectAll('text').attr('font-size', '11').attr('fill', '#57534e');
        g.selectAll('.tick line').remove();
      });

    var bw = xScale.bandwidth();

    rows.forEach(function(r, i) {
      var x = xScale('Yr ' + (r.yr + 1));
      var yr = r.yr;

      // Split bar into thirds for readability
      var thirdW = bw / 3;

      // Bar 1: Bridge spend (blue) - what you pulled from bridge this year
      if (r.phase === 'Bridge' || r.phase === 'Both') {
        var bh = innerH - yScale(data.netExpenses);
        g.append('rect')
          .attr('x', x)
          .attr('y', yScale(data.netExpenses))
          .attr('width', thirdW)
          .attr('height', bh)
          .attr('fill', '#3b82f6')
          .attr('opacity', 0.65)
          .attr('rx', 3);
      }

      // Bar 2: Conversion (amber = seasoning, green = past 5 yrs already accessible)
      if (r.conversion > 0) {
        var ch = innerH - yScale(r.conversion);
        g.append('rect')
          .attr('x', x + thirdW + 2)
          .attr('y', yScale(r.conversion))
          .attr('width', thirdW)
          .attr('height', ch)
          .attr('fill', '#f59e0b')
          .attr('opacity', 0.9)
          .attr('rx', 3);

        // Label amount on bar if wide enough
        if (bw > 40 && r.conversion > maxVal * 0.15) {
          g.append('text')
            .attr('x', x + thirdW + 2 + thirdW / 2)
            .attr('y', yScale(r.conversion) - 4)
            .attr('text-anchor', 'middle')
            .attr('font-size', '9')
            .attr('fill', '#92400e')
            .text('$' + Math.round(r.conversion / 1000) + 'k');
        }
      }

      // Bar 3: Accessible ladder (green)
      if (r.accessible > 0) {
        var ah = innerH - yScale(r.accessible);
        g.append('rect')
          .attr('x', x + 2 * (thirdW + 2))
          .attr('y', yScale(r.accessible))
          .attr('width', thirdW)
          .attr('height', ah)
          .attr('fill', '#22c55e')
          .attr('opacity', 0.85)
          .attr('rx', 3);
      }
    });

    // "Ladder live" annotation at year 5
    var xYear6 = xScale('Yr 6');
    if (xYear6 !== undefined) {
      g.append('line')
        .attr('x1', xYear6 - 6)
        .attr('x2', xYear6 - 6)
        .attr('y1', 0)
        .attr('y2', innerH)
        .attr('stroke', '#22c55e')
        .attr('stroke-width', 1.5)
        .attr('stroke-dasharray', '4,3')
        .attr('opacity', 0.7);
      g.append('text')
        .attr('x', xYear6 - 10)
        .attr('y', 14)
        .attr('text-anchor', 'end')
        .attr('font-size', '10')
        .attr('font-weight', '600')
        .attr('fill', '#15803d')
        .text('Ladder live \u2192');
    }
  }

  // --- Main render ---
  function render() {
    var inp = getInputs();
    var data = buildLadder(inp);
    renderMetrics(inp, data);
    renderAlerts(inp, data);
    renderBracketStrategy(inp, data);
    renderFireStrategy(inp.fireType);
    renderTable(data.rows, data.netExpenses);
    renderChart(data.rows, data);
  }

  // --- Populate from localStorage ---
  function populateFromApp() {
    var d = loadAppData();
    var hasData = Object.keys(d).length > 0;
    var banner = document.getElementById('data-source-banner');

    if (!hasData) {
      banner.className = 'data-source-banner no-data';
      banner.textContent = '\u26a0 No saved data found \u2014 enter your numbers manually or fill in the main FIRE Calculator first.';
    }

    // Map fields
    if (d.traditionalIRA) document.getElementById('in-trad-ira').value = d.traditionalIRA;
    if (d.traditional401k) document.getElementById('in-401k').value = d.traditional401k;
    if (d.rothIRA) document.getElementById('in-roth').value = d.rothIRA;
    if (d.taxableBrokerage) document.getElementById('in-taxable').value = d.taxableBrokerage;
    if (d.cashEmergencyFund) document.getElementById('in-cash').value = d.cashEmergencyFund;
    if (d.currentAge) document.getElementById('in-age').value = d.currentAge;
    if (d.targetRetirementAge) document.getElementById('in-ret-age').value = d.targetRetirementAge;
    if (d.annualReturn) document.getElementById('in-return').value = (d.annualReturn * 100).toFixed(1);

    // Annual expenses from monthly spending
    var monthly = (d.monthlyEssentialExpenses || 0) + (d.monthlyDiscretionaryExpenses || 0);
    if (monthly > 0) document.getElementById('in-expenses').value = Math.round(monthly * 12);

    // FIRE type from quiz result if stored
    if (d.fireType) {
      var sel = document.getElementById('in-fire-type');
      for (var i = 0; i < sel.options.length; i++) {
        if (sel.options[i].value === d.fireType) { sel.selectedIndex = i; break; }
      }
    }
  }

  // --- Wire up listeners (called inside init to avoid duplicates) ---
  function bindListeners() {
    var inputs = document.querySelectorAll('input, select');
    inputs.forEach(function(el) {
      el.addEventListener('input', render);
    });
    window.addEventListener('resize', function() { render(); });
  }

  // --- Init (called by SPA module loader) ---
  function init() {
    populateFromApp();
    bindListeners();
    render();
  }

  // Expose namespaced global
  window.FireRothLadder = {
    init: init
  };
})();
