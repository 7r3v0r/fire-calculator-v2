/**
 * RetirementCharts - D3.js chart rendering for the Retirement Builder.
 *
 * Renders three charts:
 *   1. Portfolio Projection (area chart with accumulation/retirement phases)
 *   2. Monte Carlo Fan Chart (percentile bands with median line)
 *   3. Income Sources (stacked area during retirement years)
 *
 * Depends on:
 *   - D3.js v7.8.5 (loaded from CDN or dynamically)
 *   - window.RetirementEngine (for projection + simulation data)
 *   - window.RetirementStore (for inputs)
 */
window.RetirementCharts = (function () {

  // Private chart instances for cleanup on re-render
  var charts = {};

  // Color palette matching the app's design system
  var COLORS = {
    portfolio: '#f59e0b',
    contributions: '#22c55e',
    withdrawals: '#ef4444',
    retirement: '#f97316',
    fireNumber: '#3b82f6',
    ss: '#a855f7',
    barista: '#06b6d4',
    p25_75: 'rgba(245,158,11,0.2)',
    p10_90: 'rgba(245,158,11,0.08)',
    median: '#f59e0b',
    gridLine: '#e7e5e4',
    text: '#57534e',
    goGo: 'rgba(34,197,94,0.04)',
    slowGo: 'rgba(249,115,22,0.04)',
    noGo: 'rgba(239,68,68,0.04)',
    danger: 'rgba(239,68,68,0.15)'
  };

  var margin = { top: 20, right: 30, bottom: 35, left: 55 };

  // Shared tooltip element
  var tooltip = null;

  // -----------------------------------------------------------------------
  // HELPERS
  // -----------------------------------------------------------------------

  function fmt(n) {
    if (n == null || isNaN(n)) return '$0';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + (n / 1e3).toFixed(0) + 'k';
    return '$' + Math.round(n);
  }

  function getSize(containerId) {
    var el = document.getElementById(containerId);
    if (!el) return { w: 500, h: 200 };
    var rect = el.getBoundingClientRect();
    return {
      w: Math.max(260, rect.width),
      h: Math.max(160, rect.height)
    };
  }

  function ensureTooltip() {
    if (tooltip) return;
    tooltip = d3.select('body').append('div')
      .attr('class', 'rc-tooltip')
      .style('position', 'fixed')
      .style('pointer-events', 'none')
      .style('background', '#ffffff')
      .style('border', '1px solid #e7e5e4')
      .style('border-radius', '8px')
      .style('padding', '8px 12px')
      .style('font-family', "'Inter', sans-serif")
      .style('font-size', '0.8rem')
      .style('line-height', '1.4')
      .style('color', '#1c1917')
      .style('box-shadow', '0 4px 12px rgba(0,0,0,0.12)')
      .style('z-index', '9999')
      .style('opacity', 0)
      .style('max-width', '220px');
  }

  function showTooltip(html, event) {
    ensureTooltip();
    var x = event.clientX + 14;
    var y = event.clientY - 10;
    // Keep tooltip on screen
    if (x + 220 > window.innerWidth) x = event.clientX - 230;
    if (y < 10) y = 10;
    tooltip.html(html)
      .style('left', x + 'px')
      .style('top', y + 'px')
      .style('opacity', 1);
  }

  function hideTooltip() {
    if (tooltip) tooltip.style('opacity', 0);
  }

  function clearContainer(containerId) {
    var el = document.getElementById(containerId);
    if (el) el.innerHTML = '';
  }

  function showEmptyMessage(containerId, msg) {
    var el = document.getElementById(containerId);
    if (!el) return;
    el.innerHTML = '';
    var div = document.createElement('div');
    div.style.cssText = 'display:flex;align-items:center;justify-content:center;height:100%;color:#a8a29e;font-size:0.85rem;font-family:Inter,sans-serif;';
    div.textContent = msg || 'Enter data to see projections';
    el.appendChild(div);
  }

  // -----------------------------------------------------------------------
  // MONTE CARLO FAN SIMULATION (year-by-year percentiles)
  // -----------------------------------------------------------------------

  function runFanSimulation(inputs, locationData, runs) {
    runs = runs || 200;
    var RE = window.RetirementEngine;
    if (!RE) return [];

    var currentAge = Number(inputs.currentAge) || 30;
    var retirementAge = Number(inputs.targetRetirementAge) || 55;
    var lifeExpectancy = Number(inputs.lifeExpectancy) || 90;
    var totalYears = lifeExpectancy - currentAge;
    if (totalYears <= 0) return [];

    var startingPortfolio = RE.calculateTotalInvested(inputs);
    var annualSavings = (Number(inputs.monthlySavings) || 0) * 12;
    var annualIncome = Number(inputs.annualIncome) || 0;
    var employerMatchPct = Number(inputs.employerMatchPct) || 0;
    var employerMatch = annualIncome * employerMatchPct;
    var salaryGrowthRate = Number(inputs.salaryGrowthRate) || 0;
    var inflationRate = Number(inputs.inflationRate) || Number(inputs.inflation) || 0.03;
    var fireType = inputs.fireType || 'regular';
    var fireTypeMult = RE.getFireTypeMultiplier(fireType);
    var baseExpenses = Number(inputs.annualExpensesRetirement) || Number(inputs.annualExpenses) || 40000;
    var colFactor = 1.0;
    if (locationData && locationData.cost_of_living_plus_rent_index) {
      colFactor = locationData.cost_of_living_plus_rent_index / 100;
    }
    var includeSS = !!inputs.includeSocialSecurity;
    var ssClaimingAge = Number(inputs.ssClaimingAge) || 67;
    var ssMonthlyBenefit = Number(inputs.ssMonthlyBenefit) || 0;
    var partTimeIncome = Number(inputs.partTimeIncome) || 0;
    var baristaIncomeDuration = 10;

    var historicalMean = 0.105;
    var historicalStdDev = 0.175;

    // Initialize: array of arrays, one per year
    var yearlyValues = [];
    for (var y = 0; y <= totalYears; y++) yearlyValues.push([]);

    var successes = 0;

    for (var r = 0; r < runs; r++) {
      var portfolio = startingPortfolio;
      var survived = true;

      for (var y = 0; y <= totalYears; y++) {
        yearlyValues[y].push(Math.max(0, portfolio));
        if (y === totalYears) break; // last year, just record

        var age = currentAge + y;
        var randomReturn = RE.generateNormalReturn(historicalMean, historicalStdDev) - inflationRate;

        if (age < retirementAge) {
          // Accumulation
          var salaryMult = Math.pow(1 + salaryGrowthRate, y);
          var totalSav = (annualSavings + employerMatch) * salaryMult;
          portfolio = portfolio * (1 + randomReturn) + totalSav;
        } else {
          // Decumulation
          var phase = RE.getSpendingPhase(age, inputs);
          var phaseMult = phase ? phase.multiplier : 1.0;
          var expenses = baseExpenses * fireTypeMult * colFactor * phaseMult;

          var ssInc = 0;
          if (includeSS && ssMonthlyBenefit > 0 && age >= ssClaimingAge) {
            ssInc = ssMonthlyBenefit * 12; // simplified
          }
          var ptInc = 0;
          if (fireType === 'barista' && partTimeIncome > 0 && (age - retirementAge) < baristaIncomeDuration) {
            ptInc = partTimeIncome;
          }

          var withdrawal = Math.max(0, expenses - ssInc - ptInc);
          portfolio = portfolio * (1 + randomReturn) - withdrawal;
        }

        if (portfolio <= 0) {
          portfolio = 0;
          survived = false;
          // Fill remaining years with 0
          for (var ry = y + 1; ry <= totalYears; ry++) {
            yearlyValues[ry].push(0);
          }
          break;
        }
      }

      if (survived && portfolio > 0) successes++;
    }

    // Compute percentiles for each year
    var percentileData = yearlyValues.map(function (values, y) {
      values.sort(function (a, b) { return a - b; });
      return {
        age: currentAge + y,
        p10: values[Math.floor(runs * 0.10)] || 0,
        p25: values[Math.floor(runs * 0.25)] || 0,
        p50: values[Math.floor(runs * 0.50)] || 0,
        p75: values[Math.floor(runs * 0.75)] || 0,
        p90: values[Math.floor(runs * 0.90)] || 0
      };
    });

    return {
      percentiles: percentileData,
      successRate: successes / runs
    };
  }

  // -----------------------------------------------------------------------
  // CHART 1: Portfolio Projection
  // -----------------------------------------------------------------------

  function renderProjection(containerId, projection, inputs) {
    clearContainer(containerId);
    if (!projection || projection.length === 0) {
      showEmptyMessage(containerId, 'Enter data to see portfolio projection');
      return;
    }

    var size = getSize(containerId);
    var W = size.w;
    var H = size.h;
    var w = W - margin.left - margin.right;
    var h = H - margin.top - margin.bottom;

    var svg = d3.select('#' + containerId).append('svg')
      .attr('width', '100%')
      .attr('height', '100%')
      .attr('viewBox', '0 0 ' + W + ' ' + H)
      .attr('preserveAspectRatio', 'xMidYMid meet');

    var g = svg.append('g')
      .attr('transform', 'translate(' + margin.left + ',' + margin.top + ')');

    var defs = svg.append('defs');

    // Data ranges
    var currentAge = Number(inputs.currentAge) || 30;
    var retirementAge = Number(inputs.targetRetirementAge) || 55;
    var lifeExpectancy = Number(inputs.lifeExpectancy) || 90;

    var fireNumber = 0;
    if (window.RetirementEngine) {
      fireNumber = window.RetirementEngine.calculateFIRENumber(inputs, null);
    }

    var x = d3.scaleLinear()
      .domain([d3.min(projection, function (d) { return d.age; }), d3.max(projection, function (d) { return d.age; })])
      .range([0, w]);

    var yMax = Math.max(
      d3.max(projection, function (d) { return d.portfolioValue; }),
      fireNumber * 1.1,
      100000
    );
    var y = d3.scaleLinear().domain([0, yMax]).range([h, 0]);

    // Grid lines (horizontal only)
    g.append('g')
      .attr('class', 'grid-lines')
      .selectAll('line')
      .data(y.ticks(5))
      .enter().append('line')
      .attr('x1', 0).attr('x2', w)
      .attr('y1', function (d) { return y(d); })
      .attr('y2', function (d) { return y(d); })
      .attr('stroke', COLORS.gridLine)
      .attr('stroke-width', 0.5);

    // Spending phase background bands
    var retirementData = projection.filter(function (d) { return d.isRetired; });
    if (retirementData.length > 0) {
      var phaseColors = { 'go-go': COLORS.goGo, 'slow-go': COLORS.slowGo, 'no-go': COLORS.noGo };
      var currentPhase = null;
      var phaseStart = null;
      retirementData.forEach(function (d, i) {
        if (d.phase !== currentPhase) {
          if (currentPhase && phaseStart !== null) {
            g.append('rect')
              .attr('x', x(phaseStart))
              .attr('y', 0)
              .attr('width', Math.max(0, x(d.age) - x(phaseStart)))
              .attr('height', h)
              .attr('fill', phaseColors[currentPhase] || 'transparent');
          }
          currentPhase = d.phase;
          phaseStart = d.age;
        }
        if (i === retirementData.length - 1 && currentPhase) {
          g.append('rect')
            .attr('x', x(phaseStart))
            .attr('y', 0)
            .attr('width', Math.max(0, x(d.age) - x(phaseStart) + (w / projection.length)))
            .attr('height', h)
            .attr('fill', phaseColors[currentPhase] || 'transparent');
        }
      });
    }

    // Accumulation area (green gradient)
    var accumGrad = defs.append('linearGradient')
      .attr('id', 'rc-accum-grad').attr('x1', 0).attr('y1', 0).attr('x2', 0).attr('y2', 1);
    accumGrad.append('stop').attr('offset', '0%').attr('stop-color', COLORS.contributions).attr('stop-opacity', 0.35);
    accumGrad.append('stop').attr('offset', '100%').attr('stop-color', COLORS.contributions).attr('stop-opacity', 0.02);

    // Retirement area (amber gradient)
    var retGrad = defs.append('linearGradient')
      .attr('id', 'rc-ret-grad').attr('x1', 0).attr('y1', 0).attr('x2', 0).attr('y2', 1);
    retGrad.append('stop').attr('offset', '0%').attr('stop-color', COLORS.portfolio).attr('stop-opacity', 0.3);
    retGrad.append('stop').attr('offset', '100%').attr('stop-color', COLORS.portfolio).attr('stop-opacity', 0.02);

    var areaGen = d3.area()
      .x(function (d) { return x(d.age); })
      .y0(h)
      .y1(function (d) { return y(Math.max(0, d.portfolioValue)); })
      .curve(d3.curveMonotoneX);

    // Split data into accumulation and retirement
    var accumData = projection.filter(function (d) { return !d.isRetired; });
    var retData = projection.filter(function (d) { return d.isRetired; });

    // Include the transition point in both sets for continuity
    if (accumData.length > 0 && retData.length > 0) {
      retData = [accumData[accumData.length - 1]].concat(retData);
    }

    if (accumData.length > 0) {
      g.append('path').datum(accumData).attr('d', areaGen).attr('fill', 'url(#rc-accum-grad)');
    }
    if (retData.length > 0) {
      g.append('path').datum(retData).attr('d', areaGen).attr('fill', 'url(#rc-ret-grad)');
    }

    // Danger zone: if portfolio hits $0
    var dangerData = projection.filter(function (d) { return d.portfolioValue <= 0; });
    if (dangerData.length > 0) {
      var firstZero = dangerData[0].age;
      g.append('rect')
        .attr('x', x(firstZero))
        .attr('y', 0)
        .attr('width', Math.max(0, w - x(firstZero)))
        .attr('height', h)
        .attr('fill', COLORS.danger);
    }

    // Portfolio line
    var lineGen = d3.line()
      .x(function (d) { return x(d.age); })
      .y(function (d) { return y(Math.max(0, d.portfolioValue)); })
      .curve(d3.curveMonotoneX);

    g.append('path').datum(projection).attr('d', lineGen)
      .attr('fill', 'none').attr('stroke', COLORS.portfolio).attr('stroke-width', 2.5);

    // Retirement age vertical dashed line
    if (retirementAge >= currentAge && retirementAge <= lifeExpectancy) {
      g.append('line')
        .attr('x1', x(retirementAge)).attr('x2', x(retirementAge))
        .attr('y1', 0).attr('y2', h)
        .attr('stroke', COLORS.retirement).attr('stroke-dasharray', '5,4').attr('stroke-width', 1.5).attr('opacity', 0.7);
      g.append('text')
        .attr('x', x(retirementAge) + 4).attr('y', 12)
        .attr('fill', COLORS.retirement).attr('font-size', '10px').attr('font-weight', '600')
        .attr('font-family', 'Inter, sans-serif')
        .text('Retirement');
    }

    // FIRE number horizontal dashed line
    if (fireNumber > 0 && fireNumber <= yMax) {
      g.append('line')
        .attr('x1', 0).attr('x2', w)
        .attr('y1', y(fireNumber)).attr('y2', y(fireNumber))
        .attr('stroke', COLORS.fireNumber).attr('stroke-dasharray', '6,4').attr('stroke-width', 1.5).attr('opacity', 0.6);
      g.append('text')
        .attr('x', w - 4).attr('y', y(fireNumber) - 5)
        .attr('text-anchor', 'end')
        .attr('fill', COLORS.fireNumber).attr('font-size', '10px').attr('font-weight', '600')
        .attr('font-family', 'Inter, sans-serif')
        .text('FIRE: ' + fmt(fireNumber));
    }

    // X axis
    g.append('g')
      .attr('transform', 'translate(0,' + h + ')')
      .call(d3.axisBottom(x).ticks(Math.min(8, projection.length)).tickFormat(function (d) { return d; }))
      .call(function (g) { g.select('.domain').attr('stroke', COLORS.gridLine); })
      .selectAll('text')
      .attr('fill', COLORS.text).attr('font-size', '11px').attr('font-family', 'Inter, sans-serif');

    // Y axis
    g.append('g')
      .call(d3.axisLeft(y).ticks(5).tickFormat(function (d) { return fmt(d); }))
      .call(function (g) { g.select('.domain').attr('stroke', COLORS.gridLine); })
      .selectAll('text')
      .attr('fill', COLORS.text).attr('font-size', '11px').attr('font-family', 'Inter, sans-serif');

    // Remove tick lines
    g.selectAll('.tick line').attr('stroke', COLORS.gridLine).attr('opacity', 0.3);

    // Tooltip hover overlay
    var focus = g.append('g').style('display', 'none');
    focus.append('circle').attr('r', 4.5).attr('fill', COLORS.portfolio).attr('stroke', '#fff').attr('stroke-width', 2);
    focus.append('line').attr('class', 'focus-vline')
      .attr('stroke', COLORS.gridLine).attr('stroke-dasharray', '3,3').attr('stroke-width', 1);

    g.append('rect')
      .attr('width', w).attr('height', h)
      .attr('fill', 'none').attr('pointer-events', 'all')
      .on('mousemove', function (event) {
        var bisect = d3.bisector(function (d) { return d.age; }).left;
        var x0 = x.invert(d3.pointer(event, this)[0]);
        var i = bisect(projection, x0, 1);
        i = Math.min(i, projection.length - 1);
        var d0 = i > 0 ? projection[i - 1] : projection[0];
        var d1 = projection[i];
        var d = (x0 - d0.age > d1.age - x0) ? d1 : d0;

        focus.style('display', null);
        focus.select('circle').attr('cx', x(d.age)).attr('cy', y(Math.max(0, d.portfolioValue)));
        focus.select('.focus-vline')
          .attr('x1', x(d.age)).attr('x2', x(d.age))
          .attr('y1', h).attr('y2', y(Math.max(0, d.portfolioValue)));

        var tipHtml = '<strong>Age ' + d.age + '</strong><br>' +
          'Portfolio: ' + fmt(d.portfolioValue);
        if (d.contributions > 0) tipHtml += '<br>Contributions: ' + fmt(d.contributions);
        if (d.withdrawals > 0) tipHtml += '<br>Withdrawals: ' + fmt(d.withdrawals);
        if (d.socialSecurityIncome > 0) tipHtml += '<br>Social Security: ' + fmt(d.socialSecurityIncome);
        if (d.partTimeIncome > 0) tipHtml += '<br>Part-time: ' + fmt(d.partTimeIncome);
        showTooltip(tipHtml, event);
      })
      .on('mouseout', function () {
        focus.style('display', 'none');
        hideTooltip();
      });

    charts.projection = svg;
  }

  // -----------------------------------------------------------------------
  // CHART 2: Monte Carlo Fan Chart
  // -----------------------------------------------------------------------

  function renderMonteCarlo(containerId, monteCarloData, inputs) {
    clearContainer(containerId);
    if (!monteCarloData || !monteCarloData.percentiles || monteCarloData.percentiles.length === 0) {
      showEmptyMessage(containerId, 'Monte Carlo simulation will appear here');
      return;
    }

    var data = monteCarloData.percentiles;
    var successRate = monteCarloData.successRate;

    var size = getSize(containerId);
    var W = size.w;
    var H = size.h;
    var w = W - margin.left - margin.right;
    var h = H - margin.top - margin.bottom;

    var svg = d3.select('#' + containerId).append('svg')
      .attr('width', '100%')
      .attr('height', '100%')
      .attr('viewBox', '0 0 ' + W + ' ' + H)
      .attr('preserveAspectRatio', 'xMidYMid meet');

    var g = svg.append('g')
      .attr('transform', 'translate(' + margin.left + ',' + margin.top + ')');

    var retirementAge = Number(inputs.targetRetirementAge) || 55;

    var x = d3.scaleLinear()
      .domain([data[0].age, data[data.length - 1].age])
      .range([0, w]);

    var yMax = d3.max(data, function (d) { return d.p90; }) * 1.05;
    if (yMax <= 0) yMax = 100000;
    var y = d3.scaleLinear().domain([0, yMax]).range([h, 0]);

    // Grid lines
    g.append('g')
      .selectAll('line')
      .data(y.ticks(4))
      .enter().append('line')
      .attr('x1', 0).attr('x2', w)
      .attr('y1', function (d) { return y(d); })
      .attr('y2', function (d) { return y(d); })
      .attr('stroke', COLORS.gridLine)
      .attr('stroke-width', 0.5);

    // 10th-90th percentile band
    var area10_90 = d3.area()
      .x(function (d) { return x(d.age); })
      .y0(function (d) { return y(d.p10); })
      .y1(function (d) { return y(d.p90); })
      .curve(d3.curveMonotoneX);

    g.append('path').datum(data).attr('d', area10_90)
      .attr('fill', COLORS.p10_90);

    // 25th-75th percentile band
    var area25_75 = d3.area()
      .x(function (d) { return x(d.age); })
      .y0(function (d) { return y(d.p25); })
      .y1(function (d) { return y(d.p75); })
      .curve(d3.curveMonotoneX);

    g.append('path').datum(data).attr('d', area25_75)
      .attr('fill', COLORS.p25_75);

    // Median line
    var medianLine = d3.line()
      .x(function (d) { return x(d.age); })
      .y(function (d) { return y(d.p50); })
      .curve(d3.curveMonotoneX);

    g.append('path').datum(data).attr('d', medianLine)
      .attr('fill', 'none').attr('stroke', COLORS.median).attr('stroke-width', 2.5);

    // Retirement age vertical line
    if (retirementAge >= data[0].age && retirementAge <= data[data.length - 1].age) {
      g.append('line')
        .attr('x1', x(retirementAge)).attr('x2', x(retirementAge))
        .attr('y1', 0).attr('y2', h)
        .attr('stroke', COLORS.retirement).attr('stroke-dasharray', '5,4').attr('stroke-width', 1.2).attr('opacity', 0.6);
    }

    // Axes
    g.append('g')
      .attr('transform', 'translate(0,' + h + ')')
      .call(d3.axisBottom(x).ticks(Math.min(7, data.length)).tickFormat(function (d) { return d; }))
      .call(function (g) { g.select('.domain').attr('stroke', COLORS.gridLine); })
      .selectAll('text')
      .attr('fill', COLORS.text).attr('font-size', '11px').attr('font-family', 'Inter, sans-serif');

    g.append('g')
      .call(d3.axisLeft(y).ticks(4).tickFormat(function (d) { return fmt(d); }))
      .call(function (g) { g.select('.domain').attr('stroke', COLORS.gridLine); })
      .selectAll('text')
      .attr('fill', COLORS.text).attr('font-size', '11px').attr('font-family', 'Inter, sans-serif');

    g.selectAll('.tick line').attr('stroke', COLORS.gridLine).attr('opacity', 0.3);

    // Success rate badge
    var successPct = Math.round(successRate * 100);
    var badgeColor = successPct >= 90 ? COLORS.contributions : successPct >= 75 ? COLORS.portfolio : COLORS.withdrawals;
    g.append('text')
      .attr('x', w - 4).attr('y', 14)
      .attr('text-anchor', 'end')
      .attr('fill', badgeColor).attr('font-size', '11px').attr('font-weight', '700')
      .attr('font-family', 'Inter, sans-serif')
      .text(successPct + '% success rate');

    // Legend
    var legendG = g.append('g')
      .attr('transform', 'translate(4,' + (h - 36) + ')');

    // Median
    legendG.append('line').attr('x1', 0).attr('x2', 14).attr('y1', 0).attr('y2', 0)
      .attr('stroke', COLORS.median).attr('stroke-width', 2);
    legendG.append('text').attr('x', 18).attr('y', 4)
      .attr('fill', COLORS.text).attr('font-size', '9px').attr('font-family', 'Inter, sans-serif')
      .text('Median');

    // 25-75%
    legendG.append('rect').attr('x', 0).attr('y', 8).attr('width', 14).attr('height', 8)
      .attr('fill', COLORS.p25_75).attr('rx', 1);
    legendG.append('text').attr('x', 18).attr('y', 16)
      .attr('fill', COLORS.text).attr('font-size', '9px').attr('font-family', 'Inter, sans-serif')
      .text('25-75%');

    // 10-90%
    legendG.append('rect').attr('x', 0).attr('y', 20).attr('width', 14).attr('height', 8)
      .attr('fill', COLORS.p10_90).attr('rx', 1);
    legendG.append('text').attr('x', 18).attr('y', 28)
      .attr('fill', COLORS.text).attr('font-size', '9px').attr('font-family', 'Inter, sans-serif')
      .text('10-90%');

    charts.monteCarlo = svg;
  }

  // -----------------------------------------------------------------------
  // CHART 3: Income Sources Stacked Area
  // -----------------------------------------------------------------------

  function renderIncomeSources(containerId, projection, inputs) {
    clearContainer(containerId);

    // Filter to retirement years only
    var retData = projection ? projection.filter(function (d) { return d.isRetired; }) : [];
    if (retData.length === 0) {
      showEmptyMessage(containerId, 'Income sources appear after retirement age');
      return;
    }

    var size = getSize(containerId);
    var W = size.w;
    var H = size.h;
    var w = W - margin.left - margin.right;
    var h = H - margin.top - margin.bottom;

    var svg = d3.select('#' + containerId).append('svg')
      .attr('width', '100%')
      .attr('height', '100%')
      .attr('viewBox', '0 0 ' + W + ' ' + H)
      .attr('preserveAspectRatio', 'xMidYMid meet');

    var g = svg.append('g')
      .attr('transform', 'translate(' + margin.left + ',' + margin.top + ')');

    // Prepare stacked data
    var stackKeys = ['withdrawals', 'socialSecurityIncome', 'partTimeIncome'];
    var stackLabels = {
      withdrawals: 'Portfolio Withdrawals',
      socialSecurityIncome: 'Social Security',
      partTimeIncome: 'Part-time Income'
    };
    var stackColors = {
      withdrawals: COLORS.portfolio,
      socialSecurityIncome: COLORS.ss,
      partTimeIncome: COLORS.barista
    };

    // Filter out keys that are always zero
    var activeKeys = stackKeys.filter(function (key) {
      return retData.some(function (d) { return (d[key] || 0) > 0; });
    });

    if (activeKeys.length === 0) {
      showEmptyMessage(containerId, 'No income sources found in retirement');
      return;
    }

    var stack = d3.stack()
      .keys(activeKeys)
      .value(function (d, key) { return d[key] || 0; })
      .order(d3.stackOrderNone)
      .offset(d3.stackOffsetNone);

    var stackedData = stack(retData);

    var x = d3.scaleLinear()
      .domain([d3.min(retData, function (d) { return d.age; }), d3.max(retData, function (d) { return d.age; })])
      .range([0, w]);

    var yMax = d3.max(stackedData[stackedData.length - 1], function (d) { return d[1]; }) || 10000;
    var y = d3.scaleLinear().domain([0, yMax * 1.05]).range([h, 0]);

    // Grid lines
    g.append('g')
      .selectAll('line')
      .data(y.ticks(4))
      .enter().append('line')
      .attr('x1', 0).attr('x2', w)
      .attr('y1', function (d) { return y(d); })
      .attr('y2', function (d) { return y(d); })
      .attr('stroke', COLORS.gridLine)
      .attr('stroke-width', 0.5);

    // Stacked areas
    var areaGen = d3.area()
      .x(function (d) { return x(d.data.age); })
      .y0(function (d) { return y(d[0]); })
      .y1(function (d) { return y(d[1]); })
      .curve(d3.curveMonotoneX);

    stackedData.forEach(function (layer) {
      g.append('path').datum(layer)
        .attr('d', areaGen)
        .attr('fill', stackColors[layer.key] || '#999')
        .attr('opacity', 0.7);
    });

    // Axes
    g.append('g')
      .attr('transform', 'translate(0,' + h + ')')
      .call(d3.axisBottom(x).ticks(Math.min(7, retData.length)).tickFormat(function (d) { return d; }))
      .call(function (g) { g.select('.domain').attr('stroke', COLORS.gridLine); })
      .selectAll('text')
      .attr('fill', COLORS.text).attr('font-size', '11px').attr('font-family', 'Inter, sans-serif');

    g.append('g')
      .call(d3.axisLeft(y).ticks(4).tickFormat(function (d) { return fmt(d); }))
      .call(function (g) { g.select('.domain').attr('stroke', COLORS.gridLine); })
      .selectAll('text')
      .attr('fill', COLORS.text).attr('font-size', '11px').attr('font-family', 'Inter, sans-serif');

    g.selectAll('.tick line').attr('stroke', COLORS.gridLine).attr('opacity', 0.3);

    // Legend
    var legendG = g.append('g')
      .attr('transform', 'translate(4, 2)');

    activeKeys.forEach(function (key, i) {
      var item = legendG.append('g')
        .attr('transform', 'translate(' + (i * 110) + ', 0)');
      item.append('rect')
        .attr('width', 10).attr('height', 10)
        .attr('rx', 2)
        .attr('fill', stackColors[key]).attr('opacity', 0.7);
      item.append('text')
        .attr('x', 14).attr('y', 9)
        .attr('fill', COLORS.text).attr('font-size', '9px').attr('font-family', 'Inter, sans-serif')
        .text(stackLabels[key] || key);
    });

    // Tooltip
    g.append('rect')
      .attr('width', w).attr('height', h)
      .attr('fill', 'none').attr('pointer-events', 'all')
      .on('mousemove', function (event) {
        var bisect = d3.bisector(function (d) { return d.age; }).left;
        var x0 = x.invert(d3.pointer(event, this)[0]);
        var i = bisect(retData, x0, 1);
        i = Math.min(i, retData.length - 1);
        var d0 = i > 0 ? retData[i - 1] : retData[0];
        var d1 = retData[i];
        var d = (x0 - d0.age > d1.age - x0) ? d1 : d0;

        var tipHtml = '<strong>Age ' + d.age + '</strong>';
        if (d.withdrawals > 0) tipHtml += '<br>Withdrawals: ' + fmt(d.withdrawals);
        if (d.socialSecurityIncome > 0) tipHtml += '<br>Social Security: ' + fmt(d.socialSecurityIncome);
        if (d.partTimeIncome > 0) tipHtml += '<br>Part-time: ' + fmt(d.partTimeIncome);
        var total = (d.withdrawals || 0) + (d.socialSecurityIncome || 0) + (d.partTimeIncome || 0);
        tipHtml += '<br><strong>Total: ' + fmt(total) + '</strong>';
        showTooltip(tipHtml, event);
      })
      .on('mouseout', function () { hideTooltip(); });

    charts.incomeSources = svg;
  }

  // -----------------------------------------------------------------------
  // PUBLIC API
  // -----------------------------------------------------------------------

  return {
    renderProjection: function (containerId, projection, inputs) {
      renderProjection(containerId, projection, inputs);
    },

    renderMonteCarlo: function (containerId, monteCarloData, inputs) {
      renderMonteCarlo(containerId, monteCarloData, inputs);
    },

    renderIncomeSources: function (containerId, projection, inputs) {
      renderIncomeSources(containerId, projection, inputs);
    },

    updateAll: function (inputs, locationData) {
      // Guard: check if D3 and RetirementEngine are available
      if (typeof d3 === 'undefined') {
        console.warn('RetirementCharts: D3.js not loaded, skipping chart render.');
        return;
      }
      if (!window.RetirementEngine) {
        console.warn('RetirementCharts: RetirementEngine not available.');
        return;
      }

      ensureTooltip();

      try {
        // 1. Get projection data
        var projection = window.RetirementEngine.projectPortfolio(inputs, locationData);

        if (!projection || projection.length === 0) {
          showEmptyMessage('chart-projection', 'Enter data to see projections');
          showEmptyMessage('chart-montecarlo', 'Monte Carlo simulation will appear here');
          showEmptyMessage('chart-income-sources', 'Income sources appear after retirement age');
          return;
        }

        // 2. Render portfolio projection
        renderProjection('chart-projection', projection, inputs);

        // 3. Render income sources
        renderIncomeSources('chart-income-sources', projection, inputs);

        // 4. Run Monte Carlo fan simulation (deferred for non-blocking UI)
        setTimeout(function () {
          try {
            var mcData = runFanSimulation(inputs, locationData, 200);
            renderMonteCarlo('chart-montecarlo', mcData, inputs);
          } catch (e) {
            console.warn('RetirementCharts: Monte Carlo error:', e);
            showEmptyMessage('chart-montecarlo', 'Monte Carlo simulation error');
          }
        }, 50);

      } catch (e) {
        console.warn('RetirementCharts: render error:', e);
      }
    },

    clear: function () {
      clearContainer('chart-projection');
      clearContainer('chart-montecarlo');
      clearContainer('chart-income-sources');
      charts = {};
    }
  };
})();
