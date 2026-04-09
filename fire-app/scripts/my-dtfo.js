/* ============================================
   My DTFO Module — JavaScript
   SPA-compatible: wrapped in IIFE, exposes window.FireMyDTFO
   D3 is loaded by the SPA shell
   ============================================ */
(function() {
  'use strict';

  var STORAGE_KEY = 'fire-app-data';

  // ── Utilities ──────────────────────────────────────────────────────────────

  function loadAppData() {
    try { var r = localStorage.getItem(STORAGE_KEY); return r ? JSON.parse(r) : {}; }
    catch(e) { return {}; }
  }
  function loadYnabTxns() {
    try { var r = localStorage.getItem('ynab-import-transactions'); return r ? JSON.parse(r) : []; }
    catch(e) { return []; }
  }

  function fmt(n) {
    if (n === null || n === undefined || isNaN(n)) return '\u2014';
    var abs = Math.abs(n);
    var sign = n < 0 ? '-' : '';
    if (abs >= 1000000) return sign + '$' + (abs / 1000000).toFixed(2) + 'M';
    if (abs >= 1000)    return sign + '$' + Math.round(abs).toLocaleString();
    return sign + '$' + Math.round(abs);
  }
  function fmtPct(n) { return Math.round(n) + '%'; }
  function el(id) { return document.getElementById(id); }

  // Keep a reference to the resize handler so we can clean up
  var _resizeHandler = null;

  // ── Main init ──────────────────────────────────────────────────────────────

  function init() {
    // Clean up any previous resize listener (in case init is called again)
    if (_resizeHandler) {
      window.removeEventListener('resize', _resizeHandler);
      _resizeHandler = null;
    }

    runMainCalculations();
    runScenarioBuilder();
  }

  // ── Main Calculations & Rendering ──────────────────────────────────────────

  function runMainCalculations() {
    var d = loadAppData();
    var txns = loadYnabTxns();

    var hasData = d.monthlyEssentialExpenses || d.incomeGross || d.traditional401k || d.rothIRA;
    if (!hasData && el('no-data-banner')) el('no-data-banner').style.display = '';

    var currentAge     = d.currentAge || 30;
    var targetAge      = d.targetRetirementAge || 55;
    var annualReturnPct= d.annualReturn || 7;
    var r              = annualReturnPct / 100;
    var swrPct         = d.safeWithdrawalRate || 4;
    var swr            = swrPct / 100;
    var retirePct      = (d.retirementSpendingRate || 80) / 100;

    var monthlyEss  = d.monthlyEssentialExpenses || 0;
    var monthlyDisc = d.monthlyDiscretionaryExpenses || 0;
    var annualOne   = d.annualOneTimeExpenses || 0;
    var annualSpend = (monthlyEss + monthlyDisc) * 12 + annualOne;
    var retireSpend = annualSpend * retirePct;
    var fireNum     = swr > 0 && retireSpend > 0 ? retireSpend / swr : 0;

    // Net worth: prefer live fire-asset-tracker data, fall back to fire-app-data fields
    var nw = 0;
    try {
      var assetList = JSON.parse(localStorage.getItem('fire-asset-tracker') || '[]');
      if (assetList.length > 0) {
        assetList.forEach(function(a) { nw += (a.balance || 0); });
      }
    } catch(e) {}
    if (nw === 0) {
      nw = (d.traditional401k || 0) + (d.rothIRA || 0) + (d.traditionalIRA || 0) +
           (d.taxableBrokerage || 0) + (d.cashEmergencyFund || 0) +
           (d.homeEquity || 0) + (d.otherAssets || 0);
    }

    var annualIncome = d.incomeGross || 0;
    var annualSavings = annualIncome - annualSpend;

    // ── Build asset-type stacked projection first (needed for accurate fireAge) ──
    var ASSET_META_EARLY = {
      '401k': '#f59e0b', 'roth_ira': '#f97316', 'trad_ira': '#ef4444',
      'hsa': '#22c55e', 'taxable': '#3b82f6', 'savings': '#14b8a6',
      'real_estate': '#a855f7', 'crypto': '#ec4899', 'other': '#78716c'
    };
    var assetsByTypeEarly = {};
    try {
      var trackerEarly = JSON.parse(localStorage.getItem('fire-asset-tracker') || '[]');
      trackerEarly.forEach(function(a) {
        if (!assetsByTypeEarly[a.type]) assetsByTypeEarly[a.type] = { balance: 0, annualContrib: 0 };
        assetsByTypeEarly[a.type].balance += (a.balance || 0);
        assetsByTypeEarly[a.type].annualContrib += (a.monthlyContrib || 0) * 12;
      });
    } catch(e) {}
    var typeKeysEarly = Object.keys(ASSET_META_EARLY).filter(function(k) {
      return assetsByTypeEarly[k] && (assetsByTypeEarly[k].balance > 0 || assetsByTypeEarly[k].annualContrib > 0);
    });

    // Use actual tracked contributions when available
    var trackedAnnualContribTotal = typeKeysEarly.reduce(function(s, k) { return s + assetsByTypeEarly[k].annualContrib; }, 0);
    if (trackedAnnualContribTotal > 0) annualSavings = trackedAnnualContribTotal;

    // Project year-by-year
    var projData = [];
    var balance = nw;
    var fireAge = null;
    var maxAge = Math.max(targetAge + 15, currentAge + 45);

    for (var age = currentAge; age <= maxAge; age++) {
      if (age > currentAge) balance = balance * (1 + r) + annualSavings;
      projData.push({ age: age, nw: balance });
      if (fireAge === null && balance >= fireNum && fireNum > 0) fireAge = age;
    }

    // If asset tracker has data, recalculate fireAge from stacked projection
    var stackedFireNw = null;
    if (typeKeysEarly.length > 0 && fireNum > 0) {
      var earlyBalances = {};
      typeKeysEarly.forEach(function(k) { earlyBalances[k] = assetsByTypeEarly[k].balance; });
      fireAge = null;
      for (var eAge = currentAge; eAge <= maxAge; eAge++) {
        if (eAge > currentAge) {
          typeKeysEarly.forEach(function(k) {
            earlyBalances[k] = earlyBalances[k] * (1 + r) + assetsByTypeEarly[k].annualContrib;
          });
        }
        var stackTotal = typeKeysEarly.reduce(function(s, k) { return s + Math.max(0, earlyBalances[k]); }, 0);
        if (fireAge === null && stackTotal >= fireNum) {
          fireAge = eAge;
          stackedFireNw = stackTotal;
          break;
        }
      }
    }

    var yearsToFire = fireAge !== null ? fireAge - currentAge : null;
    var daysToFire  = yearsToFire !== null ? Math.round(yearsToFire * 365.25) : null;

    // Needed annual savings to hit FIRE by targetAge
    var n = targetAge - currentAge;
    var neededSavings = 0;
    if (n > 0 && swr > 0 && r > 0 && fireNum > 0) {
      var growFactor = Math.pow(1 + r, n);
      neededSavings = (fireNum - nw * growFactor) * r / (growFactor - 1);
      if (neededSavings < 0) neededSavings = 0;
    }

    var gap = annualSavings - neededSavings;
    var pct = fireNum > 0 ? Math.min(100, Math.round(nw / fireNum * 100)) : 0;

    // ── Hero ─────────────────────────────────────────────────────────────────
    if (el('hero-fire-num')) el('hero-fire-num').textContent = fmt(fireNum);

    if (fireNum <= 0) {
      if (el('countdown-num')) el('countdown-num').textContent = '?';
      if (el('countdown-years')) el('countdown-years').textContent = 'Enter expenses to calculate';
    } else if (nw >= fireNum) {
      if (el('countdown-num')) el('countdown-num').textContent = '0';
      if (el('countdown-years')) el('countdown-years').textContent = "You've already hit your FIRE number!";
      if (el('countdown-date')) el('countdown-date').textContent = 'Time to consider your next move';
      var pill = document.createElement('div');
      pill.className = 'status-pill achieved'; pill.textContent = 'FIRE Achieved';
      if (el('hero-status')) el('hero-status').appendChild(pill);
    } else if (daysToFire !== null) {
      if (el('countdown-num')) el('countdown-num').textContent = daysToFire.toLocaleString();
      var yrs = Math.floor(yearsToFire);
      var mos = Math.round((yearsToFire - yrs) * 12);
      if (mos === 12) { yrs++; mos = 0; }
      var parts = [];
      if (yrs > 0) parts.push(yrs + (yrs === 1 ? ' year' : ' years'));
      if (mos > 0) parts.push(mos + (mos === 1 ? ' month' : ' months'));
      if (el('countdown-years')) el('countdown-years').textContent = parts.join(', ') + ' \u00B7 FIRE at age ' + fireAge;
      var fireDate = new Date();
      fireDate.setDate(fireDate.getDate() + daysToFire);
      var MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
      if (el('countdown-date')) el('countdown-date').textContent = 'Est. date: ' + MONTHS[fireDate.getMonth()] + ' ' + fireDate.getDate() + ', ' + fireDate.getFullYear();

      var onTrack = (fireAge !== null && fireAge <= targetAge);
      var close   = (fireAge !== null && fireAge <= targetAge + 3);
      var pill2 = document.createElement('div');
      if (onTrack) {
        pill2.className = 'status-pill on-track'; pill2.textContent = 'On Track';
      } else if (close) {
        pill2.className = 'status-pill close'; pill2.textContent = 'Close \u2014 ' + (fireAge - targetAge) + ' yrs late';
      } else if (fireAge !== null) {
        pill2.className = 'status-pill off-track'; pill2.textContent = (fireAge - targetAge) + ' yrs behind target';
      } else {
        pill2.className = 'status-pill off-track'; pill2.textContent = 'Increase Contributions';
      }
      if (el('hero-status')) el('hero-status').appendChild(pill2);
    } else {
      if (el('countdown-num')) el('countdown-num').textContent = '\u221E';
      if (el('countdown-years')) el('countdown-years').textContent = 'Savings rate too low to reach FIRE';
      var pill3 = document.createElement('div');
      pill3.className = 'status-pill off-track'; pill3.textContent = 'Increase Savings';
      if (el('hero-status')) el('hero-status').appendChild(pill3);
    }

    // ── Stats Row ─────────────────────────────────────────────────────────────
    if (el('stat-nw')) {
      el('stat-nw').textContent = fmt(nw);
      el('stat-nw-pct').textContent = pct + '% of FIRE number';
      el('stat-nw').className = 'stat-value ' + (pct >= 75 ? 'green' : pct >= 40 ? 'amber' : '');
    }

    var monthlySavings = annualSavings / 12;
    if (el('stat-savings')) {
      el('stat-savings').textContent = fmt(monthlySavings);
      var savingsRate = annualIncome > 0 ? Math.round(annualSavings / annualIncome * 100) : 0;
      el('stat-savings-rate').textContent = savingsRate + '% savings rate';
      el('stat-savings').className = 'stat-value ' + (savingsRate >= 30 ? 'green' : savingsRate >= 15 ? 'amber' : 'red');
    }

    if (el('stat-needed')) el('stat-needed').textContent = fmt(neededSavings / 12);
    if (el('stat-gap')) {
      var monthlyGap = gap / 12;
      el('stat-gap').textContent = (monthlyGap >= 0 ? '+' : '') + fmt(monthlyGap);
      el('stat-gap').className = 'stat-value ' + (monthlyGap >= 0 ? 'green' : 'red');
      el('stat-gap-sub').textContent = monthlyGap >= 0 ? 'surplus per month' : 'shortfall per month';
    }

    // ── Progress Bar ──────────────────────────────────────────────────────────
    if (el('progress-fill')) el('progress-fill').style.width = pct + '%';
    if (el('prog-pct-label')) el('prog-pct-label').textContent = pct + '%';
    if (el('prog-fire-label')) el('prog-fire-label').textContent = fmt(fireNum);

    // ── Savings Gap Card ─────────────────────────────────────────────────────
    if (el('gr-income'))   el('gr-income').textContent   = fmt(annualIncome);
    if (el('gr-expenses')) el('gr-expenses').textContent = fmt(annualSpend);
    if (trackedAnnualContribTotal > 0 && el('gr-savings-label')) {
      el('gr-savings-label').textContent = 'Annual contributions';
    }
    var grSav = el('gr-savings');
    if (grSav) {
      grSav.textContent = fmt(annualSavings);
      grSav.className = 'gap-row-value ' + (annualSavings >= 0 ? 'green' : 'red');
    }

    if (el('gr-needed')) el('gr-needed').textContent = fmt(neededSavings);
    var grGap = el('gr-gap');
    if (grGap) {
      grGap.textContent = (gap >= 0 ? '+' : '') + fmt(gap);
      grGap.className = 'gap-row-value ' + (gap >= 0 ? 'green' : gap >= -6000 ? 'amber' : 'red');
    }

    var advBox = el('advice-box');
    if (advBox) {
      advBox.style.display = '';
      var lateByYears = (fireAge !== null && fireAge > targetAge) ? fireAge - targetAge : 0;

      if (nw >= fireNum && fireNum > 0) {
        advBox.className = 'advice-box green';
        advBox.textContent = "You've reached your FIRE number! Review your withdrawal strategy and make sure your asset allocation matches your retirement spending plan.";
      } else if (lateByYears > 0) {
        var nTarget = targetAge - currentAge;
        var extraNeeded = 0;
        if (nTarget > 0 && r > 0 && fireNum > 0) {
          var gf = Math.pow(1 + r, nTarget);
          var trackedNw = typeKeysEarly.reduce(function(s, k) { return s + (assetsByTypeEarly[k] ? assetsByTypeEarly[k].balance : 0); }, 0) || nw;
          extraNeeded = Math.max(0, ((fireNum - trackedNw * gf) * r / (gf - 1) - trackedAnnualContribTotal) / 12);
        }
        advBox.className = 'advice-box amber';
        advBox.textContent = 'At your current contribution rate, you\'ll hit FIRE at age ' + fireAge +
          ' \u2014 ' + lateByYears + ' year' + (lateByYears > 1 ? 's' : '') + ' after your target of ' + targetAge + '.' +
          (extraNeeded > 100 ? ' Adding ~$' + Math.round(extraNeeded).toLocaleString() + '/mo to your investments would get you there by age ' + targetAge + '.' : '');
      } else if (fireAge !== null) {
        advBox.className = 'advice-box green';
        advBox.textContent = 'You\'re on track to hit your FIRE number by age ' + fireAge + ', ' + (targetAge - fireAge) + ' year' + (targetAge - fireAge !== 1 ? 's' : '') + ' ahead of your target.';
      } else {
        advBox.className = 'advice-box red';
        advBox.textContent = 'Your tracked contributions aren\'t projected to reach your FIRE number. Consider increasing monthly investment contributions or reducing your target retirement spending.';
      }
    }

    // ── Retirement Budget Card ────────────────────────────────────────────────
    if (el('rb-essential')) el('rb-essential').textContent = fmt(monthlyEss * retirePct);
    if (el('rb-disc'))      el('rb-disc').textContent      = fmt(monthlyDisc * retirePct);
    if (el('rb-annual'))    el('rb-annual').textContent    = fmt(annualOne * retirePct);
    if (el('rb-rate'))      el('rb-rate').textContent      = Math.round(retirePct * 100) + '% of current spending';
    if (el('rb-total'))     el('rb-total').textContent     = fmt(retireSpend);

    // ── Expense Comparison (YNAB vs Budget) ──────────────────────────────────
    renderExpenseComparison(txns, monthlyEss, monthlyDisc, fireNum, fireAge, nw, currentAge, targetAge, maxAge, r, retirePct, typeKeysEarly, assetsByTypeEarly, trackedAnnualContribTotal);

    // ── Projection Chart (D3) ────────────────────────────────────────────────
    renderProjectionChart(projData, fireNum, fireAge, currentAge, targetAge, maxAge, r, nw, annualSavings, stackedFireNw, typeKeysEarly, assetsByTypeEarly);

    // ── Forecast Table ───────────────────────────────────────────────────────
    renderForecastTable(projData, fireNum, fireAge, currentAge, targetAge, annualSavings, nw);
  }

  // ── Expense Comparison ─────────────────────────────────────────────────────

  function renderExpenseComparison(txns, monthlyEss, monthlyDisc, fireNum, fireAge, nw, currentAge, targetAge, maxAge, r, retirePct, typeKeysEarly, assetsByTypeEarly, trackedAnnualContribTotal) {
    var wrap = el('expense-comparison-wrap');
    if (!wrap) return;

    if (!txns || !txns.length) {
      wrap.innerHTML = '<div class="no-ynab-msg">Import your YNAB transactions to compare your actual spending against your budget here.</div>';
      return;
    }

    // Calculate months spanned
    var timestamps = txns.map(function(t) {
      var p = (t.date || '').split('/');
      return p.length === 3 ? new Date(p[2], p[0]-1, p[1]).getTime() : NaN;
    }).filter(function(ts) { return !isNaN(ts); });
    var ynabMonths = 1;
    if (timestamps.length > 1) {
      ynabMonths = Math.max(1, (Math.max.apply(null,timestamps) - Math.min.apply(null,timestamps)) / (30.44*24*3600*1000));
    }

    // Load category map to exclude Income-tagged rows
    var catMap = {};
    try { catMap = JSON.parse(localStorage.getItem('ynab-expense-categories') || '{}'); } catch(e) {}

    // Load per-group budgets
    var groupBudgets = {};
    try { groupBudgets = JSON.parse(localStorage.getItem('ynab-group-budgets') || '{}'); } catch(e) {}

    // Group YNAB by expenseGroup
    var groups = {};
    txns.forEach(function(t) {
      if (!t.expenseGroup || !(t.amountNum > 0)) return;
      var cat = catMap[t.expenseType] || 'Expense';
      if (cat === 'Income' || cat === 'Asset Purchase' || cat === 'Debt Payment') return;
      if ((t.expenseGroup || '').toLowerCase() === 'inflow') return;
      groups[t.expenseGroup] = (groups[t.expenseGroup] || 0) + t.amountNum;
    });
    var rows = Object.keys(groups).map(function(k) {
      return { cat: k, actual: groups[k] / ynabMonths };
    }).sort(function(a,b) { return b.actual - a.actual; });

    var budgetMonthly = monthlyEss + monthlyDisc;
    var hasGroupBudgets = Object.keys(groupBudgets).length > 0;

    var html = '<table class="exp-table">';
    html += '<thead><tr><th>Category</th><th>Budget/mo</th><th>Actual/mo</th><th>Variance</th></tr></thead><tbody>';

    var totalActual = 0, totalBudget = 0;
    rows.forEach(function(row) {
      var budget = groupBudgets[row.cat] || 0;
      var variance = row.actual - budget;
      var varClass = !budget ? '' : (Math.abs(variance) < 10 ? 'var-zero' : variance > 0 ? 'var-over' : 'var-under');
      var varSign = variance > 0 ? '+' : '';
      totalActual += row.actual;
      totalBudget += budget;
      html += '<tr>';
      html += '<td>' + row.cat + '</td>';
      html += '<td style="color:var(--text-secondary);">' + (budget > 0 ? fmt(budget) : '<span style="color:var(--text-muted);font-size:0.75rem;">not set</span>') + '</td>';
      html += '<td style="font-weight:500;">' + fmt(row.actual) + '</td>';
      html += '<td class="' + varClass + '">' + (budget > 0 ? varSign + fmt(variance) : '\u2014') + '</td>';
      html += '</tr>';
    });

    var totalVar = totalActual - (totalBudget > 0 ? totalBudget : budgetMonthly);
    var totClass = Math.abs(totalVar) < 10 ? 'var-zero' : totalVar > 0 ? 'var-over' : 'var-under';
    html += '<tr style="border-top:2px solid var(--border);font-weight:700;">';
    html += '<td>Total</td>';
    html += '<td>' + (totalBudget > 0 ? fmt(totalBudget) : (budgetMonthly > 0 ? fmt(budgetMonthly) : '\u2014')) + '</td>';
    html += '<td>' + fmt(totalActual) + '</td>';
    html += '<td class="' + totClass + '">' + (totalVar > 0 ? '+' : '') + fmt(totalVar) + '</td>';
    html += '</tr></tbody></table>';

    if (!hasGroupBudgets) {
      html += '<div style="margin-top:10px;font-size:0.78rem;color:var(--text-secondary);padding:10px 12px;background:var(--bg-tertiary);border-radius:8px;">Set monthly budgets per group in YNAB Import \u2192 Monthly Budget by Category Group to see variance per row.</div>';
    }

    // Helper: run stacked projection with extra annual contribution
    function projFireAgeWithExtra(extraAnnual) {
      if (typeKeysEarly.length === 0 || fireNum <= 0) return null;
      var totalC = typeKeysEarly.reduce(function(s, k) { return s + assetsByTypeEarly[k].annualContrib; }, 0);
      var bals = {};
      typeKeysEarly.forEach(function(k) { bals[k] = assetsByTypeEarly[k].balance; });
      for (var a = currentAge; a <= maxAge; a++) {
        if (a > currentAge) {
          typeKeysEarly.forEach(function(k) {
            var share = totalC > 0 ? assetsByTypeEarly[k].annualContrib / totalC : 1 / typeKeysEarly.length;
            bals[k] = bals[k] * (1 + r) + assetsByTypeEarly[k].annualContrib + extraAnnual * share;
          });
        }
        var tot = typeKeysEarly.reduce(function(s, k) { return s + Math.max(0, bals[k]); }, 0);
        if (tot >= fireNum) return a;
      }
      return null;
    }

    function fmtDelay(years) {
      var wholeYrs = Math.floor(years);
      var mos = Math.round((years - wholeYrs) * 12);
      if (wholeYrs > 0 && mos > 0) return wholeYrs + ' yr' + (wholeYrs !== 1 ? 's' : '') + ' ' + mos + ' mo';
      if (wholeYrs > 0) return wholeYrs + ' year' + (wholeYrs !== 1 ? 's' : '');
      return mos + ' month' + (mos !== 1 ? 's' : '');
    }

    var note = '';
    if (budgetMonthly > 0 && Math.abs(totalVar) > 50) {
      if (totalVar > 0) {
        var extraAnnual = totalVar * 12;
        var altFireAge = projFireAgeWithExtra(extraAnnual);
        var delayStr = '';
        if (altFireAge !== null && fireAge !== null && fireAge > altFireAge) {
          delayStr = ' This is adding approximately <strong>' + fmtDelay(fireAge - altFireAge) + '</strong> to your retirement timeline.';
        }
        note = '<div style="margin-top:8px;font-size:0.78rem;color:var(--accent-red);padding:10px 12px;background:rgba(239,68,68,0.1);border-radius:8px;">You\'re spending <strong>' + fmt(totalVar) + '/mo</strong> more than your retirement budget.' + delayStr + '</div>';
      } else {
        var savedAnnual = Math.abs(totalVar) * 12;
        var earlyFireAge = projFireAgeWithExtra(savedAnnual);
        var aheadStr = '';
        if (earlyFireAge !== null && fireAge !== null && fireAge > earlyFireAge) {
          aheadStr = ' Investing it could move your FIRE date <strong>' + fmtDelay(fireAge - earlyFireAge) + ' earlier</strong>.';
        }
        note = '<div style="margin-top:8px;font-size:0.78rem;color:#4ade80;padding:10px 12px;background:rgba(34,197,94,0.1);border-radius:8px;">You\'re spending <strong>' + fmt(Math.abs(totalVar)) + '/mo less</strong> than your retirement budget.' + aheadStr + '</div>';
      }
    }
    wrap.innerHTML = html + note;
  }

  // ── Projection Chart (D3) — stacked by asset type ──────────────────────────

  function renderProjectionChart(projData, fireNum, fireAge, currentAge, targetAge, maxAge, r, nw, annualSavings, stackedFireNw, typeKeysEarly, assetsByTypeEarly) {
    var ASSET_META = {
      '401k':        { label: '401k',        color: '#f59e0b' },
      'roth_ira':    { label: 'Roth IRA',    color: '#f97316' },
      'trad_ira':    { label: 'Trad. IRA',   color: '#ef4444' },
      'hsa':         { label: 'HSA',         color: '#22c55e' },
      'taxable':     { label: 'Brokerage',   color: '#3b82f6' },
      'savings':     { label: 'Savings',     color: '#14b8a6' },
      'real_estate': { label: 'Real Estate', color: '#a855f7' },
      'crypto':      { label: 'Crypto',      color: '#ec4899' },
      'other':       { label: 'Other',       color: '#78716c' }
    };

    // Build per-type starting balances and annual contributions from asset tracker
    var assetsByType = {};
    try {
      var trackerList = JSON.parse(localStorage.getItem('fire-asset-tracker') || '[]');
      trackerList.forEach(function(a) {
        if (!assetsByType[a.type]) assetsByType[a.type] = { balance: 0, annualContrib: 0 };
        assetsByType[a.type].balance += (a.balance || 0);
        assetsByType[a.type].annualContrib += (a.monthlyContrib || 0) * 12;
      });
    } catch(e) {}

    var typeKeys = Object.keys(ASSET_META).filter(function(k) {
      return assetsByType[k] && (assetsByType[k].balance > 0 || assetsByType[k].annualContrib > 0);
    });

    // Project each asset type independently
    var stackProjData = [];
    var typeBalances = {};
    typeKeys.forEach(function(k) { typeBalances[k] = assetsByType[k].balance; });

    for (var sAge = currentAge; sAge <= maxAge; sAge++) {
      if (sAge > currentAge) {
        typeKeys.forEach(function(k) {
          typeBalances[k] = typeBalances[k] * (1 + r) + assetsByType[k].annualContrib;
        });
      }
      var sRow = { age: sAge };
      typeKeys.forEach(function(k) { sRow[k] = Math.max(0, typeBalances[k]); });
      stackProjData.push(sRow);
    }

    function renderChart() {
      var chartEl = el('projection-chart');
      if (!chartEl) return;
      var container = chartEl.parentNode;
      var W = Math.max(300, container.clientWidth - 48);
      var H = 260;
      var margin = { top: 16, right: 20, bottom: 36, left: 60 };
      var innerW = W - margin.left - margin.right;
      var innerH = H - margin.top - margin.bottom;

      var svg = d3.select('#projection-chart')
        .attr('width', W).attr('height', H)
        .attr('viewBox', '0 0 ' + W + ' ' + H);
      svg.selectAll('*').remove();

      var g = svg.append('g').attr('transform', 'translate(' + margin.left + ',' + margin.top + ')');

      // X-axis: current age to 10 years after FIRE age
      var chartMaxAge = (fireAge !== null ? fireAge : targetAge) + 10;
      var xDomain = [currentAge, chartMaxAge];

      // Filter datasets to chart range
      var chartProjData = projData.filter(function(d) { return d.age <= chartMaxAge; });
      var chartStackData = stackProjData.filter(function(d) { return d.age <= chartMaxAge; });

      // yMax from whichever dataset is taller
      var stackedMax = d3.max(chartStackData, function(d) {
        return typeKeys.reduce(function(s, k) { return s + (d[k] || 0); }, 0);
      }) || 0;
      var lastNw = chartProjData.length ? chartProjData[chartProjData.length-1].nw : 0;
      var yMax = Math.max(fireNum * 1.1, stackedMax * 1.05, lastNw * 1.05, 1000);

      var x = d3.scaleLinear().domain(xDomain).range([0, innerW]);
      var y = d3.scaleLinear().domain([0, yMax]).range([innerH, 0]);

      // Grid lines
      g.append('g').attr('class', 'grid')
        .call(d3.axisLeft(y).ticks(5).tickSize(-innerW).tickFormat(''))
        .selectAll('line').attr('stroke', 'var(--bg-tertiary)').attr('stroke-dasharray', '2,4');
      g.select('.grid .domain').remove();

      if (typeKeys.length > 0) {
        // ── Stacked areas ──
        var stack = d3.stack().keys(typeKeys);
        var series = stack(chartStackData);

        var areaGen = d3.area()
          .x(function(d) { return x(d.data.age); })
          .y0(function(d) { return y(Math.max(0, d[0])); })
          .y1(function(d) { return y(Math.max(0, d[1])); })
          .curve(d3.curveMonotoneX);

        series.forEach(function(layer) {
          var color = (ASSET_META[layer.key] || {}).color || '#94a3b8';
          var preLayer = layer.filter(function(d) { return d.data.age <= targetAge; });
          if (preLayer.length) {
            g.append('path').datum(preLayer)
              .attr('fill', color).attr('fill-opacity', 0.55).attr('d', areaGen);
          }
          var postLayer = layer.filter(function(d) { return d.data.age >= targetAge; });
          if (postLayer.length) {
            g.append('path').datum(postLayer)
              .attr('fill', color).attr('fill-opacity', 0.15).attr('d', areaGen);
          }
        });

        // Top-of-stack total line
        var totalLineGen = d3.line()
          .x(function(d) { return x(d.age); })
          .y(function(d) { return y(typeKeys.reduce(function(s, k) { return s + (d[k] || 0); }, 0)); })
          .curve(d3.curveMonotoneX);
        g.append('path').datum(chartStackData)
          .attr('fill', 'none').attr('stroke', 'var(--text-primary)').attr('stroke-width', 1.5)
          .attr('stroke-opacity', 0.25).attr('d', totalLineGen);

        // Update legend
        var legendEl = el('chart-legend');
        if (legendEl) {
          legendEl.innerHTML = typeKeys.map(function(k) {
            var m = ASSET_META[k] || { label: k, color: '#94a3b8' };
            return '<span style="display:inline-flex;align-items:center;gap:4px;margin-right:10px;white-space:nowrap;">' +
              '<span style="width:9px;height:9px;border-radius:50%;background:' + m.color + ';flex-shrink:0;display:inline-block;"></span>' +
              '<span style="font-size:0.7rem;color:var(--text-secondary);">' + m.label + '</span></span>';
          }).join('') +
          '<span style="display:inline-flex;align-items:center;gap:4px;margin-right:10px;">' +
            '<svg width="16" height="8"><line x1="0" y1="4" x2="16" y2="4" stroke="#ef4444" stroke-width="1.5" stroke-dasharray="4,3"/></svg>' +
            '<span style="font-size:0.7rem;color:var(--text-secondary);">FIRE number</span></span>';
        }

      } else {
        // ── Fallback: single-line chart ──
        var areaFn = d3.area()
          .x(function(d) { return x(d.age); })
          .y0(innerH).y1(function(d) { return y(d.nw); })
          .curve(d3.curveMonotoneX);
        var lineFn = d3.line()
          .x(function(d) { return x(d.age); })
          .y(function(d) { return y(d.nw); })
          .curve(d3.curveMonotoneX);

        var preData = chartProjData.filter(function(d) { return d.age <= targetAge; });
        var postData = chartProjData.filter(function(d) { return d.age >= targetAge; });

        if (preData.length) g.append('path').datum(preData).attr('fill', 'rgba(245,158,11,0.15)').attr('d', areaFn);
        if (postData.length) g.append('path').datum(postData).attr('fill', 'rgba(245,158,11,0.04)').attr('d', areaFn);
        g.append('path').datum(chartProjData).attr('fill', 'none').attr('stroke', '#f59e0b').attr('stroke-width', 2.5).attr('d', lineFn);
      }

      // FIRE number dashed line
      if (fireNum > 0 && fireNum < yMax) {
        g.append('line')
          .attr('x1', 0).attr('x2', innerW)
          .attr('y1', y(fireNum)).attr('y2', y(fireNum))
          .attr('stroke', '#ef4444').attr('stroke-width', 1.5)
          .attr('stroke-dasharray', '6,4');
        g.append('text')
          .attr('x', innerW - 4).attr('y', y(fireNum) - 5)
          .attr('text-anchor', 'end').attr('fill', '#ef4444')
          .style('font-size', '0.65rem').style('font-weight', '600')
          .text('FIRE');
      }

      // Target age vertical dashed line
      if (targetAge >= currentAge && targetAge <= chartMaxAge) {
        g.append('line')
          .attr('x1', x(targetAge)).attr('x2', x(targetAge))
          .attr('y1', 0).attr('y2', innerH)
          .attr('stroke', '#94a3b8').attr('stroke-width', 1)
          .attr('stroke-dasharray', '4,4');
        g.append('text')
          .attr('x', x(targetAge) + 4).attr('y', 10)
          .attr('fill', '#94a3b8').style('font-size', '0.62rem')
          .text('Target');
      }

      // FIRE crossing dot
      if (fireAge !== null && fireAge <= chartMaxAge) {
        var dotNw = stackedFireNw !== null ? stackedFireNw : (function() {
          var cp = chartProjData.find(function(d) { return d.age === fireAge; });
          return cp ? cp.nw : null;
        })();
        if (dotNw !== null) {
          var dotY = y(Math.min(dotNw, yMax));
          g.append('circle')
            .attr('cx', x(fireAge)).attr('cy', dotY)
            .attr('r', 5).attr('fill', '#22c55e').attr('stroke', 'white').attr('stroke-width', 2);
          g.append('text')
            .attr('x', x(fireAge) + 8).attr('y', dotY - 6)
            .attr('fill', '#4ade80').style('font-size', '0.65rem').style('font-weight', '700')
            .text('FIRE age ' + fireAge);
        }
      }

      // Axes
      g.append('g').attr('transform', 'translate(0,' + innerH + ')')
        .call(d3.axisBottom(x).ticks(6).tickFormat(function(d) { return 'Age ' + d; }))
        .selectAll('text').style('font-size', '0.65rem').attr('fill', 'var(--border)');
      g.select('.domain').attr('stroke', 'var(--border)');
      g.append('g').call(d3.axisLeft(y).ticks(5).tickFormat(function(d) {
        if (d >= 1000000) return '$' + (d/1000000).toFixed(1) + 'M';
        if (d >= 1000)    return '$' + Math.round(d/1000) + 'k';
        return '$' + d;
      })).selectAll('text').style('font-size', '0.65rem').attr('fill', 'var(--border)');
    }

    renderChart();
    _resizeHandler = renderChart;
    window.addEventListener('resize', _resizeHandler);
  }

  // ── Forecast Table ─────────────────────────────────────────────────────────

  function renderForecastTable(projData, fireNum, fireAge, currentAge, targetAge, annualSavings, nw) {
    var tbody = el('forecast-table-body');
    if (!tbody) return;

    var calYear = new Date().getFullYear();
    var milestones = [100000, 250000, 500000, 750000, 1000000, 2000000];
    var reachedMilestones = {};
    var rowsHtml = '';
    var prevNw = nw;

    projData.forEach(function(row, i) {
      if (i === 0) { prevNw = row.nw; return; }

      var badge = '';
      milestones.forEach(function(m) {
        if (!reachedMilestones[m] && row.nw >= m) {
          reachedMilestones[m] = true;
          badge += '<span class="badge-sm green">$' + (m >= 1000000 ? (m/1000000).toFixed(1)+'M' : Math.round(m/1000)+'k') + ' milestone</span> ';
        }
      });

      var isFire = (fireAge !== null && row.age === fireAge);
      var isTarget = row.age === targetAge;
      var showRow = (row.age % 5 === 0) || isFire || isTarget || badge;
      if (!showRow) return;

      var pctDone = fireNum > 0 ? Math.min(100, Math.round(row.nw / fireNum * 100)) : 0;
      var statusBadge = isFire
        ? '<span class="badge-sm amber">FIRE!</span>'
        : isTarget
        ? '<span class="badge-sm green">Target age</span>'
        : (pctDone + '%');

      var tr = (isFire ? 'class="fire-row"' : '');
      rowsHtml += '<tr ' + tr + '>';
      rowsHtml += '<td>' + row.age + '</td>';
      rowsHtml += '<td>' + (calYear + (row.age - currentAge)) + '</td>';
      rowsHtml += '<td>' + fmt(row.nw) + '</td>';
      rowsHtml += '<td>' + fmt(annualSavings) + '</td>';
      rowsHtml += '<td><div style="display:flex;align-items:center;gap:6px;"><div style="width:60px;height:5px;background:var(--bg-tertiary);border-radius:99px;overflow:hidden;"><div style="height:100%;width:'+pctDone+'%;background:#f59e0b;border-radius:99px;"></div></div>' + pctDone + '%</div></td>';
      rowsHtml += '<td>' + statusBadge + (badge ? ' ' + badge : '') + '</td>';
      rowsHtml += '</tr>';
    });

    tbody.innerHTML = rowsHtml || '<tr><td colspan="6" style="text-align:center;padding:24px;color:var(--text-secondary);">Not enough data to generate forecast. Add income, expenses, and assets in the FIRE Sandbox.</td></tr>';
  }

  // ── Scenario Builder ───────────────────────────────────────────────────────

  function runScenarioBuilder() {
    var d = loadAppData();

    var currentAge     = d.currentAge || 30;
    var targetAge      = d.targetRetirementAge || 55;
    var annualReturnPct= d.annualReturn || 7;
    var swrPct         = d.safeWithdrawalRate || 4;
    var retirePct      = (d.retirementSpendingRate || 80) / 100;
    var monthlyEss     = d.monthlyEssentialExpenses || 0;
    var monthlyDisc    = d.monthlyDiscretionaryExpenses || 0;
    var annualOne      = d.annualOneTimeExpenses || 0;
    var annualIncome   = d.incomeGross || 0;
    var nw = 0;
    try {
      var assetList2 = JSON.parse(localStorage.getItem('fire-asset-tracker') || '[]');
      if (assetList2.length > 0) assetList2.forEach(function(a) { nw += (a.balance || 0); });
    } catch(e) {}
    if (nw === 0) nw = (d.traditional401k||0)+(d.rothIRA||0)+(d.traditionalIRA||0)+(d.taxableBrokerage||0)+(d.cashEmergencyFund||0)+(d.homeEquity||0)+(d.otherAssets||0);

    var BASE = {
      annualSpend: (monthlyEss + monthlyDisc) * 12 + annualOne,
      annualSavings: annualIncome - ((monthlyEss + monthlyDisc) * 12 + annualOne),
      r: annualReturnPct / 100,
      swr: swrPct / 100
    };
    BASE.fireNum = BASE.swr > 0 ? (BASE.annualSpend * retirePct) / BASE.swr : 0;

    function calcYearsToFire(annualSavings, fireNum, r) {
      if (fireNum <= 0) return 0;
      if (nw >= fireNum) return 0;
      if (annualSavings <= 0) return Infinity;
      if (r === 0) return (fireNum - nw) / annualSavings;
      for (var n = 0; n <= 80; n++) {
        var fv = nw * Math.pow(1+r, n) + annualSavings * (Math.pow(1+r,n)-1)/r;
        if (fv >= fireNum) return n;
      }
      return Infinity;
    }

    var BASE_YEARS = calcYearsToFire(BASE.annualSavings, BASE.fireNum, BASE.r);

    // ── Sliders ──
    var SLIDERS = [
      { id: 'sc-spending', label: 'Monthly Spending', min: -2000, max: 2000, step: 100, val: 0, unit: '$/mo', suffix: function(v){ return (v>=0?'+':'')+v+'/mo'; } },
      { id: 'sc-income',   label: 'Monthly Income',   min: -5000, max: 5000, step: 100, val: 0, unit: '$/mo', suffix: function(v){ return (v>=0?'+':'')+v+'/mo'; } },
      { id: 'sc-return',   label: 'Return Rate',       min: 1,    max: 15,   step: 0.5, val: annualReturnPct, unit: '%', suffix: function(v){ return v+'%'; } },
      { id: 'sc-age',      label: 'Target FIRE Age',   min: 30,   max: 75,   step: 1,   val: targetAge, unit: '', suffix: function(v){ return 'Age '+v; } }
    ];

    var sliderContainer = document.getElementById('sc-sliders');
    if (!sliderContainer) return;
    sliderContainer.innerHTML = '';

    SLIDERS.forEach(function(s) {
      var d2 = document.createElement('div');
      d2.style.cssText = 'display:flex;flex-direction:column;gap:6px;';
      d2.innerHTML =
        '<div style="display:flex;justify-content:space-between;font-size:0.78rem;">' +
          '<span style="font-weight:600;color:var(--text-primary);">' + s.label + '</span>' +
          '<span id="' + s.id + '-lbl" style="color:var(--accent-amber);font-weight:700;">' + s.suffix(s.val) + '</span>' +
        '</div>' +
        '<input type="range" id="' + s.id + '" min="' + s.min + '" max="' + s.max + '" step="' + s.step + '" value="' + s.val + '" ' +
          'style="width:100%;accent-color:#f59e0b;">';
      sliderContainer.appendChild(d2);

      var input = d2.querySelector('input');
      input.addEventListener('input', function() {
        document.getElementById(s.id + '-lbl').textContent = s.suffix(parseFloat(input.value));
        clearActivePreset();
        updateResult();
      });
    });

    // ── Preset scenarios ──
    var PRESETS = [
      { emoji: '\uD83D\uDCB0', title: '$10k raise',          apply: function(p){ p.annualSavings += 10000; } },
      { emoji: '\u2702\uFE0F', title: 'Cut $300/mo',          apply: function(p){ p.annualSpend -= 3600; p.annualSavings += 3600; } },
      { emoji: '\uD83D\uDE80', title: 'Max contributions',    apply: function(p){ p.annualSavings += 10000; } },
      { emoji: '\uD83D\uDCC9', title: 'Market crash \u221230%',   apply: function(p){ p.nw *= 0.7; } },
      { emoji: '\uD83C\uDFE1', title: 'Mortgage paid off',    apply: function(p){ p.annualSavings += 18000; } },
      { emoji: '\uD83D\uDC76', title: 'Had a kid',            apply: function(p){ p.annualSpend += 14400; p.annualSavings -= 14400; } },
      { emoji: '\uD83D\uDCBC', title: 'Went part-time',       apply: function(p){ p.annualSavings -= p.annualSavings * 0.4; } },
      { emoji: '\uD83C\uDF93', title: 'Loans paid off',       apply: function(p){ p.annualSavings += 4800; } },
      { emoji: '\uD83C\uDFB0', title: 'Pessimistic returns',  apply: function(p){ p.r = 0.04; } }
    ];

    var presetsEl = document.getElementById('sc-presets');
    if (!presetsEl) return;
    presetsEl.innerHTML = '';
    var activePreset = null;

    PRESETS.forEach(function(preset, i) {
      var btn = document.createElement('button');
      btn.setAttribute('data-idx', i);
      btn.style.cssText = 'display:flex;align-items:center;gap:8px;padding:8px 12px;border:1px solid var(--border);background:var(--bg-secondary);border-radius:8px;cursor:pointer;font-size:0.8rem;font-weight:600;text-align:left;transition:all 0.15s;font-family:inherit;color:var(--text-primary);';
      btn.innerHTML = '<span style="font-size:1.1rem;">' + preset.emoji + '</span>' + preset.title;
      btn.addEventListener('mouseenter', function(){ if(activePreset!==i) btn.style.borderColor='#f59e0b'; });
      btn.addEventListener('mouseleave', function(){ if(activePreset!==i) btn.style.borderColor='var(--border)'; });
      btn.addEventListener('click', function() {
        if (activePreset === i) {
          activePreset = null;
          btn.style.background = 'var(--bg-secondary)';
          btn.style.borderColor = 'var(--border)';
          btn.style.color = 'var(--text-primary)';
          resetSliders();
          updateResult();
          return;
        }
        clearActivePreset();
        activePreset = i;
        btn.style.background = '#f59e0b';
        btn.style.borderColor = '#f59e0b';
        btn.style.color = '#000';
        resetSliders();
        updateResult();
      });
      presetsEl.appendChild(btn);
    });

    function clearActivePreset() {
      activePreset = null;
      presetsEl.querySelectorAll('button').forEach(function(b) {
        b.style.background = 'var(--bg-secondary)';
        b.style.borderColor = 'var(--border)';
        b.style.color = 'var(--text-primary)';
      });
    }

    function resetSliders() {
      SLIDERS.forEach(function(s) {
        var slider = document.getElementById(s.id);
        var label = document.getElementById(s.id + '-lbl');
        if (slider) slider.value = s.val;
        if (label) label.textContent = s.suffix(s.val);
      });
    }

    var resetBtn = document.getElementById('sc-reset-btn');
    if (resetBtn) {
      resetBtn.addEventListener('click', function() {
        clearActivePreset();
        resetSliders();
        updateResult();
      });
    }

    function scFmt(n) {
      if (!n || isNaN(n)) return '$0';
      var abs = Math.abs(n);
      var sign = n < 0 ? '-' : '';
      if (abs >= 1000000) return sign + '$' + (abs/1000000).toFixed(2) + 'M';
      if (abs >= 1000)    return sign + '$' + Math.round(abs).toLocaleString();
      return sign + '$' + Math.round(abs);
    }

    function fmtYears(y) {
      if (!isFinite(y) || isNaN(y)) return 'Never';
      var yrs = Math.floor(y);
      var mos = Math.round((y - yrs) * 12);
      if (mos === 12) { yrs++; mos = 0; }
      var parts = [];
      if (yrs > 0) parts.push(yrs + 'y');
      if (mos > 0) parts.push(mos + 'm');
      return parts.join(' ') || '0';
    }

    function updateResult() {
      var spendDelta  = parseFloat(document.getElementById('sc-spending').value) || 0;
      var incomeDelta = parseFloat(document.getElementById('sc-income').value) || 0;
      var retPct      = parseFloat(document.getElementById('sc-return').value) || annualReturnPct;
      var tgtAge      = parseFloat(document.getElementById('sc-age').value) || targetAge;

      var p = {
        annualSpend:   BASE.annualSpend + spendDelta * 12,
        annualSavings: BASE.annualSavings + incomeDelta * 12 - spendDelta * 12,
        r:             retPct / 100,
        swr:           BASE.swr,
        nw:            nw
      };

      if (activePreset !== null) PRESETS[activePreset].apply(p);

      p.fireNum = p.swr > 0 ? (p.annualSpend * retirePct) / p.swr : 0;
      var scYears = calcYearsToFireP(p);
      var diff = BASE_YEARS - scYears;
      var scAge = Math.round(currentAge + scYears);
      var scDays = isFinite(scYears) ? Math.round(scYears * 365.25) : null;

      var scDateStr = '';
      if (scDays !== null) {
        var fd = new Date();
        fd.setDate(fd.getDate() + scDays);
        var MO = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
        scDateStr = MO[fd.getMonth()] + ' ' + fd.getDate() + ', ' + fd.getFullYear();
      }

      var diffColor = Math.abs(diff) < 0.1 ? 'rgba(255,255,255,0.5)' : diff > 0 ? '#4ade80' : '#f87171';
      var diffText  = Math.abs(diff) < 0.1
        ? 'No change'
        : (diff > 0 ? '\u25B2 ' : '\u25BC ') + fmtYears(Math.abs(diff)) + (diff > 0 ? ' earlier' : ' later');

      var resultEl = document.getElementById('sc-result');
      if (!resultEl) return;
      resultEl.innerHTML =
        '<div style="font-size:0.7rem;text-transform:uppercase;letter-spacing:0.1em;color:rgba(255,255,255,0.4);margin-bottom:14px;">Scenario Impact</div>' +

        '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:14px;">' +
          metricBox('FIRE Number', scFmt(p.fireNum), '#f59e0b') +
          metricBox('Years to FIRE', fmtYears(scYears), 'white') +
          metricBox('FIRE Age', isFinite(scYears) ? scAge : '\u2014', 'white') +
          metricBox('FIRE Date', scDateStr || '\u2014', '#a3e635') +
        '</div>' +

        '<div style="padding:12px;border-radius:8px;background:rgba(255,255,255,0.05);text-align:center;">' +
          '<div style="font-size:0.7rem;color:rgba(255,255,255,0.4);margin-bottom:4px;">vs. Your Baseline</div>' +
          '<div style="font-size:1.1rem;font-weight:800;color:' + diffColor + ';">' + diffText + '</div>' +
          (scDays !== null ? '<div style="font-size:0.72rem;color:rgba(255,255,255,0.35);margin-top:3px;">' + (isFinite(scYears)?scDays.toLocaleString():'\u2014') + ' days</div>' : '') +
        '</div>';
    }

    function metricBox(label, val, color) {
      return '<div style="background:rgba(255,255,255,0.05);border-radius:8px;padding:10px 12px;">' +
        '<div style="font-size:0.65rem;color:rgba(255,255,255,0.4);margin-bottom:3px;">' + label + '</div>' +
        '<div style="font-size:0.95rem;font-weight:700;color:' + color + ';">' + val + '</div>' +
      '</div>';
    }

    function calcYearsToFireP(p) {
      if (p.fireNum <= 0) return 0;
      if ((p.nw || nw) >= p.fireNum) return 0;
      if (p.annualSavings <= 0) return Infinity;
      var nwP = p.nw || nw;
      if (p.r === 0) return (p.fireNum - nwP) / p.annualSavings;
      for (var n = 0; n <= 80; n++) {
        var fv = nwP * Math.pow(1+p.r, n) + p.annualSavings * (Math.pow(1+p.r,n)-1)/p.r;
        if (fv >= p.fireNum) return n;
      }
      return Infinity;
    }

    // Initial render
    updateResult();
  }

  // ── Expose global ──────────────────────────────────────────────────────────
  window.FireMyDTFO = { init: init };

})();
