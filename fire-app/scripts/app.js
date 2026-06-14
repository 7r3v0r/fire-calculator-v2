/**
 * FireApp - Main controller. Wires inputs -> engine -> charts -> gamification -> sound.
 * Includes FireModuleLoader for dynamic page loading.
 * Called on DOMContentLoaded.
 */
(function() {

  // ========== MODULE LOADER ==========

  var MODULE_CONFIG = {
    income: {
      html: 'modules/income-expenses.html',
      css: 'styles/modules/income-expenses.css',
      js: ['modules/income-expenses.js'],
      init: function() { if (window.FireIncomeExpenses) window.FireIncomeExpenses.init(); }
    },
    expenses: {
      html: 'modules/expenses-report.html',
      css: ['styles/modules/expenses-report.css', 'styles/modules/ynab-import.css'],
      js: ['scripts/ynab-import.js', 'scripts/expenses-report.js'],
      init: function() {
        if (window.FireYnabImport) window.FireYnabImport.init();
        if (window.FireExpensesReport) window.FireExpensesReport.init();
      }
    },
    assets: {
      html: 'modules/portfolio.html',
      css: 'styles/modules/portfolio.css',
      js: ['scripts/portfolio.js'],
      init: function() { if (window.FirePortfolio) window.FirePortfolio.init(); }
    },
    liabilities: {
      html: 'modules/debt.html',
      css: 'styles/modules/debt.css',
      js: ['scripts/debt.js'],
      init: function() { if (window.FireDebt) window.FireDebt.init(); }
    },
    retirement: {
      html: 'modules/retirement-builder.html',
      css: 'styles/modules/retirement-builder.css',
      js: [
        'scripts/retirement-store.js',
        'scripts/retirement-engine.js',
        'scripts/retirement-scenarios.js',
        'scripts/retirement-location.js',
        'scripts/retirement-geo-compare.js',
        'scripts/retirement-wizard.js',
        'scripts/retirement-charts.js',
        'scripts/retirement-ui-advanced.js',
        'scripts/retirement-scenario-ui.js',
        'scripts/retirement-init.js'
      ],
      init: function() { if (window.FireRetirementInit) window.FireRetirementInit.init(); }
    },
    'roth-ladder': {
      html: 'modules/roth-ladder.html',
      css: 'styles/modules/roth-ladder.css',
      js: ['scripts/roth-ladder.js'],
      init: function() { if (window.FireRothLadder) window.FireRothLadder.init(); }
    },
    'my-dtfo': {
      html: 'modules/my-dtfo.html',
      css: 'styles/modules/my-dtfo.css',
      js: ['scripts/my-dtfo.js'],
      init: function() { if (window.FireMyDTFO) window.FireMyDTFO.init(); }
    },
    // DEPRECATED — superseded by the Portfolio Tracker ('assets'). Kept on disk, no nav button.
    'my-assets': {
      html: 'modules/DEPRECATED_my-assets.html',
      css: 'styles/modules/DEPRECATED_my-assets.css',
      js: ['scripts/DEPRECATED_my-assets.js'],
      init: function() { if (window.FireMyAssets) window.FireMyAssets.init(); }
    }
  };

  var loadedModules = {};
  var loadingModules = {};

  function loadScript(src) {
    return new Promise(function(resolve, reject) {
      // Check if already loaded
      var existing = document.querySelector('script[src="' + src + '"]');
      if (existing) { resolve(); return; }
      var script = document.createElement('script');
      script.src = src;
      script.onload = resolve;
      script.onerror = function() { reject(new Error('Failed to load script: ' + src)); };
      document.body.appendChild(script);
    });
  }

  function loadCSS(href) {
    var existing = document.querySelector('link[href="' + href + '"]');
    if (existing) return;
    var link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    document.head.appendChild(link);
  }

  function loadModule(pageName) {
    if (loadedModules[pageName]) return Promise.resolve();
    if (loadingModules[pageName]) return loadingModules[pageName];

    var config = MODULE_CONFIG[pageName];
    if (!config) return Promise.resolve();

    var container = document.getElementById('page-' + pageName);
    if (!container) return Promise.resolve();

    // Show loading state
    container.innerHTML = '<div class="module-loading"><div class="module-spinner"></div><p>Loading...</p></div>';

    var promise = fetch(config.html)
      .then(function(res) {
        if (!res.ok) throw new Error('Failed to fetch ' + config.html);
        return res.text();
      })
      .then(function(html) {
        // Inject HTML
        container.innerHTML = html;

        // Load CSS (supports string or array)
        var cssFiles = Array.isArray(config.css) ? config.css : [config.css];
        cssFiles.forEach(function(href) { loadCSS(href); });

        // Load JS files sequentially (order matters)
        var chain = Promise.resolve();
        config.js.forEach(function(src) {
          chain = chain.then(function() { return loadScript(src); });
        });
        return chain;
      })
      .then(function() {
        // Initialize the module
        config.init();
        loadedModules[pageName] = true;
        delete loadingModules[pageName];
      })
      .catch(function(err) {
        console.error('Error loading module ' + pageName + ':', err);
        container.innerHTML = '<div class="module-error"><p>Failed to load module. Please refresh.</p></div>';
        delete loadingModules[pageName];
      });

    loadingModules[pageName] = promise;
    return promise;
  }

  window.FireModuleLoader = { load: loadModule, MODULE_CONFIG: MODULE_CONFIG };

  // ========== APP INIT ==========

  function safeInit(name, fn) {
    try { fn(); }
    catch (e) { console.warn('Init failed for ' + name + ':', e.message); }
  }

  function init() {
    // Theme & Audio
    safeInit('FireTheme', function() { window.FireTheme.init(); });
    safeInit('FireSound', function() { window.FireSound.init(); });

    // Inputs & Charts (sandbox)
    safeInit('FireInputs', function() { window.FireInputs.init(); });
    safeInit('FireCharts', function() { window.FireCharts.init(); });

    // Features
    safeInit('FireQuiz', function() { window.FireQuiz.init(); });
    safeInit('FireGamification', function() { window.FireGamification.init(); });
    safeInit('FireScore', function() { window.FireScore.init(); });
    safeInit('FireStory', function() { window.FireStory.init(); });

    // Playground & Parser
    safeInit('FirePlayground', function() { window.FirePlayground.init(); });
    safeInit('FireParser', function() { window.FireParser.init(); });

    // Location comparison
    safeInit('FireLocation', function() { window.FireLocation.init(); });

    // YNAB sync indicator
    safeInit('YnabSync', function() { initYnabSyncCard(); });

    // Header "Days-to-F*ck-Off" live countdown
    safeInit('FireCountdown', function() { initCountdown(); });

    // Wire UI
    initPageNav();

    // Deep-link: if URL hash matches a page, activate it
    if (window.location.hash) {
      var hashPage = window.location.hash.replace('#', '');
      var hashBtn = document.querySelector('.nav-btn[data-page="' + hashPage + '"]');
      if (hashBtn) hashBtn.click();
    } else {
      // Load the default module (My DTFO)
      loadModule('my-dtfo');
    }

    initTabs();
    initVariantCards();
    initFooterActions();
    initQuestFilters();

    // Connect inputs to everything
    window.FireInputs.onChange(onInputChange);

    // Initial render with current data
    onInputChange(window.FireInputs.getAll());

    // Award XP for daily visit
    window.FireGamification.awardXP(10, 'Daily visit', 'visit_' + new Date().toISOString().slice(0, 10));

    // Auto-launch of the FIRE Type quiz on load is disabled for now.
    // To re-enable, uncomment the block below.
    // if (!window.FireQuiz.getResult()) {
    //   setTimeout(function() { window.FireQuiz.show(); }, 1500);
    // }

    // Onboarding banner -- show once to new users
    var ONBOARDING_KEY = 'fire-onboarding-dismissed';
    if (!localStorage.getItem(ONBOARDING_KEY)) {
      var banner = document.getElementById('onboarding-banner');
      if (banner) {
        banner.hidden = false;
        document.getElementById('onboarding-close').addEventListener('click', function() {
          banner.hidden = true;
          localStorage.setItem(ONBOARDING_KEY, '1');
        });
        banner.querySelectorAll('.onboarding-link').forEach(function(btn) {
          btn.addEventListener('click', function() {
            var target = btn.getAttribute('data-page');
            var navBtn = document.querySelector('.nav-btn[data-page="' + target + '"]');
            if (navBtn) navBtn.click();
            banner.hidden = true;
            localStorage.setItem(ONBOARDING_KEY, '1');
          });
        });
      }
    }
  }

  function onInputChange(inputs) {
    // Refresh the header countdown when sandbox inputs change
    syncCountdown();

    // Update dashboard metrics
    updateDashboard(inputs);

    // Run projection & update charts
    var projection = window.FireCharts.update(inputs);

    // Update readiness score
    var scoreResult = window.FireScore.calculate(inputs);
    window.FireScore.renderFlame(scoreResult.score);

    // Update story
    window.FireStory.generate(inputs, projection);

    // Update FIRE variant comparison
    updateVariantComparison(inputs);

    // Set playground baseline
    window.FirePlayground.setBaseline(inputs);

    // Check badges and milestones
    window.FireGamification.checkBadges(inputs);
    if (projection && projection.length > 0) {
      var maxNetWorth = Math.max.apply(null, projection.map(function(p) { return p.netWorth; }));
      window.FireGamification.checkMilestones(maxNetWorth);
    }

    // Generate quests
    window.FireGamification.generateQuests(inputs);

    // Award XP for filling inputs
    if (inputs.incomeGross > 0) window.FireGamification.awardXP(30, 'Income entered', 'income_filled');
    if (inputs.annualSpending > 0) window.FireGamification.awardXP(30, 'Spending entered', 'spending_filled');
    if (inputs.totalAssets > 0) window.FireGamification.awardXP(30, 'Assets entered', 'assets_filled');

    // Know Your Number badge
    if (inputs.annualSpending > 0) window.FireGamification.awardXP(0, '', 'view_fire_number_done');
  }

  function updateDashboard(inputs) {
    var fireNumber = 0;
    var yearsToFire = Infinity;

    if (inputs.annualSpending > 0) {
      fireNumber = window.FireEngine.calculateFireNumber(
        inputs.annualSpending * inputs.retirementSpendingRate,
        inputs.safeWithdrawalRate
      );
      yearsToFire = window.FireEngine.calculateYearsToFire(
        inputs.netWorth, inputs.annualSavings, fireNumber, inputs.annualReturn
      );
    }

    // Years to FIRE
    var timeEl = document.getElementById('metric-time-to-fire');
    if (timeEl) {
      if (yearsToFire === Infinity || yearsToFire > 100) {
        timeEl.textContent = '--';
      } else if (yearsToFire <= 0) {
        timeEl.textContent = 'NOW!';
        timeEl.style.color = 'var(--accent-green)';
      } else {
        timeEl.textContent = formatYearsShort(yearsToFire);
      }
    }

    var dateEl = document.getElementById('metric-fire-date');
    if (dateEl) {
      if (yearsToFire < 100 && yearsToFire > 0) {
        var fireYear = new Date().getFullYear() + Math.ceil(yearsToFire);
        dateEl.textContent = 'Target: ~' + fireYear + ' (age ' + Math.round(inputs.currentAge + yearsToFire) + ')';
      } else if (yearsToFire <= 0) {
        dateEl.textContent = "You've reached FIRE!";
      } else {
        dateEl.textContent = 'Target: --';
      }
    }

    // Assets
    var assetsEl = document.getElementById('metric-total-assets');
    if (assetsEl) assetsEl.textContent = fmtCurrency(inputs.totalAssets);
    var assetsDetail = document.getElementById('metric-assets-detail');
    if (assetsDetail) assetsDetail.textContent = 'Across all accounts';

    // Liabilities
    var liabEl = document.getElementById('metric-total-liabilities');
    if (liabEl) liabEl.textContent = fmtCurrency(inputs.totalLiabilities);
    var liabDetail = document.getElementById('metric-liabilities-detail');
    if (liabDetail) liabDetail.textContent = inputs.totalLiabilities === 0 ? 'Debt free!' : 'Outstanding';

    // Net Worth
    var nwEl = document.getElementById('metric-net-worth');
    if (nwEl) {
      nwEl.textContent = fmtCurrency(inputs.netWorth);
      nwEl.style.color = inputs.netWorth >= 0 ? 'var(--accent-green)' : 'var(--accent-red)';
    }
    var nwDetail = document.getElementById('metric-net-worth-detail');
    if (nwDetail && fireNumber > 0) {
      var pct = Math.round(inputs.netWorth / fireNumber * 100);
      nwDetail.textContent = pct + '% of FIRE number';
    }
  }

  function updateVariantComparison(inputs) {
    var grid = document.getElementById('variants-comparison-grid');
    if (!grid || !inputs.annualSpending) return;

    var variants = window.FireEngine.calculateFireVariants(inputs);
    var variantInfo = [
      { key: 'lean',    icon: '🍃', name: 'Lean FIRE' },
      { key: 'regular', icon: '📊', name: 'Regular FIRE' },
      { key: 'fat',     icon: '🎯', name: 'Fat FIRE' },
      { key: 'barista', icon: '☕', name: 'Barista FIRE' },
      { key: 'coast',   icon: '🌊', name: 'Coast FIRE' }
    ];

    grid.innerHTML = '';
    variantInfo.forEach(function(v) {
      var fireNum = variants[v.key];
      var years = window.FireEngine.calculateYearsToFire(inputs.netWorth, inputs.annualSavings, fireNum, inputs.annualReturn);
      var card = document.createElement('div');
      card.className = 'variant-comparison-card';
      card.innerHTML =
        '<div class="variant-comparison-icon">' + v.icon + '</div>' +
        '<div class="variant-comparison-name">' + v.name + '</div>' +
        '<div class="variant-comparison-stat">Target: ' + fmtCurrency(fireNum) + '</div>' +
        '<div class="variant-comparison-stat">Timeline: ' + formatYearsShort(years) + '</div>' +
        '<div class="variant-comparison-stat">Age: ' + (years < 100 ? Math.round(inputs.currentAge + years) : '--') + '</div>';
      grid.appendChild(card);
    });
  }

  // ========== UI WIRING ==========

  function initPageNav() {
    document.querySelectorAll('.nav-btn').forEach(function(btn) {
      btn.addEventListener('click', function() {
        var target = btn.getAttribute('data-page');
        // Update nav buttons
        document.querySelectorAll('.nav-btn').forEach(function(b) { b.classList.remove('active'); });
        btn.classList.add('active');
        // Update pages
        document.querySelectorAll('.page').forEach(function(p) { p.classList.remove('active'); });
        var page = document.getElementById('page-' + target);
        if (page) page.classList.add('active');
        // Load module if needed
        if (MODULE_CONFIG[target]) {
          loadModule(target);
        }
        // Re-render charts when switching to sandbox (they need visible container)
        if (target === 'sandbox') {
          var inputs = window.FireInputs.getAll();
          window.FireCharts.update(inputs);
        }
        // Scroll main content to top
        var main = document.querySelector('.main-content');
        if (main) main.scrollTop = 0;
        // Data may have changed on the page we just left
        syncCountdown();
      });
    });
  }

  function initTabs() {
    // Chart tabs
    document.querySelectorAll('.chart-tabs .tab').forEach(function(tab) {
      tab.addEventListener('click', function() {
        var target = tab.getAttribute('data-tab');
        document.querySelectorAll('.chart-tabs .tab').forEach(function(t) { t.classList.remove('tab-active'); });
        tab.classList.add('tab-active');
        document.querySelectorAll('.tab-content[data-tab]').forEach(function(c) {
          c.classList.toggle('tab-content-active', c.getAttribute('data-tab') === target);
        });
        // Trigger chart re-render for the newly visible tab
        var inputs = window.FireInputs.getAll();
        window.FireCharts.update(inputs);
      });
    });
  }

  function initVariantCards() {
    document.querySelectorAll('.variant-card').forEach(function(card) {
      card.addEventListener('click', function() {
        document.querySelectorAll('.variant-card').forEach(function(c) { c.classList.remove('active'); });
        card.classList.add('active');
      });
    });
  }

  function initFooterActions() {
    var shareBtn = document.getElementById('btn-share-url');
    if (shareBtn) {
      shareBtn.addEventListener('click', function() {
        var url = window.FireInputs.generateURL();
        if (navigator.clipboard) {
          navigator.clipboard.writeText(url).then(function() {
            window.FireGamification.showToast('Share URL copied to clipboard!', 'success');
            window.FireGamification.awardXP(20, 'Shared URL', 'share_url');
          });
        } else {
          prompt('Copy this URL:', url);
        }
      });
    }

    var exportPdfBtn = document.getElementById('btn-export-pdf');
    if (exportPdfBtn) {
      exportPdfBtn.addEventListener('click', function() {
        window.print();
        window.FireGamification.awardXP(20, 'Exported PDF', 'export_pdf');
        window.FireGamification.showToast('Use your browser\'s print dialog to save as PDF.', 'info');
      });
    }

    var exportCsvBtn = document.getElementById('btn-export-csv');
    if (exportCsvBtn) {
      exportCsvBtn.addEventListener('click', function() {
        var inputs = window.FireInputs.getAll();
        var projYears = Math.max(10, (inputs.targetRetirementAge || 65) - (inputs.currentAge || 30) + 10);
        var projection = window.FireEngine.projectNetWorth(
          inputs.currentAge, inputs.netWorth, inputs.annualSavings,
          inputs.annualReturn, projYears, inputs.incomeRaise,
          inputs.inflation, inputs.useRealDollars
        );
        var csv = 'Year,Age,Net Worth,Passive Income,Savings\n';
        projection.forEach(function(p) {
          csv += p.year + ',' + p.age + ',' + p.netWorth + ',' + p.passiveIncome + ',' + p.savings + '\n';
        });
        var blob = new Blob([csv], { type: 'text/csv' });
        var a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'fire-projection.csv';
        a.click();
        window.FireGamification.awardXP(20, 'Exported CSV', 'export_csv');
        window.FireGamification.showToast('CSV downloaded!', 'success');
      });
    }
  }

  function initQuestFilters() {
    document.querySelectorAll('[data-quest-filter]').forEach(function(btn) {
      btn.addEventListener('click', function() {
        document.querySelectorAll('[data-quest-filter]').forEach(function(b) { b.classList.remove('active'); });
        btn.classList.add('active');
      });
    });
  }

  // ========== HELPERS ==========

  function fmtCurrency(n) {
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3).toLocaleString() + 'k';
    return '$' + Math.round(n).toLocaleString();
  }

  function formatYearsShort(y) {
    if (y === Infinity || isNaN(y) || y > 100) return '--';
    if (y <= 0) return 'NOW';
    var yrs = Math.floor(y);
    var mos = Math.round((y - yrs) * 12);
    if (mos === 12) { yrs++; mos = 0; }
    if (yrs === 0) return mos + 'mo';
    if (mos === 0) return yrs + 'y';
    return yrs + 'y ' + mos + 'm';
  }

  // ── YNAB Sync Card ──────────────────────────────────────────────────────
  function initYnabSyncCard() {
    var raw = localStorage.getItem('ynab-import-transactions');
    if (!raw) return;
    var txns;
    try { txns = JSON.parse(raw); } catch(e) { return; }
    if (!Array.isArray(txns) || !txns.length) return;

    var card = document.getElementById('ynab-sync-card');
    if (!card) return;
    card.style.display = 'flex';

    // Show most recent transaction date
    var dateEl = document.getElementById('ynab-sync-date');
    if (dateEl) {
      var dates = txns.map(function(t) { return t.date || ''; }).filter(Boolean).sort();
      if (dates.length) {
        var parts = dates[dates.length - 1].split('/');
        if (parts.length === 3) {
          var MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
          dateEl.textContent = (MONTHS[parseInt(parts[0], 10) - 1] || parts[0]) + ' ' + parts[1];
        } else {
          dateEl.textContent = dates[dates.length - 1];
        }
      }
    }

    // Wire Sync now button
    var btn = document.getElementById('ynab-sync-now-btn');
    if (btn) btn.addEventListener('click', function() { syncYnabToSandbox(txns); });
  }

  function syncYnabToSandbox(txns) {
    // Calculate months spanned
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

    // Sum all outgoing transaction amounts as monthly average (skip Income)
    var totalMonthly = 0;
    txns.forEach(function(t) {
      var tCat = catMap[t.expenseType] || 'Expense';
      if (t.amountNum > 0 && tCat !== 'Income' && tCat !== 'Asset Purchase' && tCat !== 'Debt Payment') {
        totalMonthly += t.amountNum / months;
      }
    });

    var essential = Math.round(totalMonthly);

    // Update DOM -- inputs.js event listeners will save + trigger recalculation
    var essEl = document.getElementById('input-spending-essential');
    if (essEl) {
      essEl.value = essential;
      essEl.dispatchEvent(new Event('input'));
    }

    // Visual feedback
    var btn = document.getElementById('ynab-sync-now-btn');
    if (btn) {
      btn.textContent = 'Synced!';
      btn.style.color = '#22c55e';
      btn.style.borderColor = '#22c55e';
      setTimeout(function() {
        btn.textContent = 'Sync now';
        btn.style.color = '#f59e0b';
        btn.style.borderColor = '#f59e0b';
      }, 2500);
    }
  }

  // ── Header "Days-to-F*ck-Off" countdown ─────────────────────────────────
  // Mirrors the FIRE-date math in my-dtfo.js so the header agrees with the
  // My DTFO hero. We anchor a fixed target timestamp once and tick toward it,
  // re-anchoring only when the underlying day-count actually changes.

  var DAY_MS = 86400000;
  var _cdTargetMs = null;   // fixed wall-clock instant we're counting down to
  var _cdDays = null;       // last computed whole days-to-FIRE (re-anchor trigger)
  var _cdState = null;      // 'ok' | 'nodata' | 'achieved' | 'never'

  // Compute days-to-FIRE from stored data, matching my-dtfo.js's projection.
  function computeFireDays() {
    var d;
    try { d = JSON.parse(localStorage.getItem('fire-app-data') || '{}'); } catch (e) { d = {}; }

    var currentAge = d.currentAge || 30;
    var targetAge  = d.targetRetirementAge || 55;
    var r          = (d.annualReturn || 7) / 100;
    var swr        = (d.safeWithdrawalRate || 4) / 100;
    var retirePct  = (d.retirementSpendingRate || 80) / 100;

    var annualSpend = ((d.monthlyEssentialExpenses || 0) + (d.monthlyDiscretionaryExpenses || 0)) * 12 +
                      (d.annualOneTimeExpenses || 0);
    var retireSpend = annualSpend * retirePct;
    var fireNum     = swr > 0 && retireSpend > 0 ? retireSpend / swr : 0;

    // Per-type assets from the live tracker (preferred), else flat fields.
    var byType = {};
    var tracker = [];
    try { tracker = JSON.parse(localStorage.getItem('fire-asset-tracker') || '[]'); } catch (e) {}
    var nw = 0;
    tracker.forEach(function (a) {
      nw += (a.balance || 0);
      if (!byType[a.type]) byType[a.type] = { balance: 0, annualContrib: 0 };
      byType[a.type].balance += (a.balance || 0);
      byType[a.type].annualContrib += (a.monthlyContrib || 0) * 12;
    });
    if (nw === 0) {
      nw = (d.traditional401k || 0) + (d.rothIRA || 0) + (d.traditionalIRA || 0) +
           (d.taxableBrokerage || 0) + (d.cashEmergencyFund || 0) +
           (d.homeEquity || 0) + (d.otherAssets || 0);
    }

    if (fireNum <= 0) return { state: 'nodata' };
    if (nw >= fireNum) return { state: 'achieved' };

    var annualSavings = (d.incomeGross || 0) - annualSpend;
    var typeKeys = Object.keys(byType).filter(function (k) {
      return byType[k].balance > 0 || byType[k].annualContrib > 0;
    });
    var trackedContrib = typeKeys.reduce(function (s, k) { return s + byType[k].annualContrib; }, 0);
    if (trackedContrib > 0) annualSavings = trackedContrib;

    var maxAge = Math.max(targetAge + 15, currentAge + 45);
    var fireAge = null;

    if (typeKeys.length > 0) {
      // Stacked per-type projection (matches the tracker-driven path in my-dtfo).
      var bals = {};
      typeKeys.forEach(function (k) { bals[k] = byType[k].balance; });
      for (var a = currentAge; a <= maxAge; a++) {
        if (a > currentAge) {
          typeKeys.forEach(function (k) { bals[k] = bals[k] * (1 + r) + byType[k].annualContrib; });
        }
        var tot = typeKeys.reduce(function (s, k) { return s + Math.max(0, bals[k]); }, 0);
        if (tot >= fireNum) { fireAge = a; break; }
      }
    } else {
      // Flat single-balance projection.
      var bal = nw;
      for (var ag = currentAge; ag <= maxAge; ag++) {
        if (ag > currentAge) bal = bal * (1 + r) + annualSavings;
        if (bal >= fireNum) { fireAge = ag; break; }
      }
    }

    if (fireAge === null) return { state: 'never' };
    return { state: 'ok', days: Math.round((fireAge - currentAge) * 365.25) };
  }

  // Recompute and re-anchor the target only when the estimate changes, so the
  // per-second tick stays smooth between data edits.
  function syncCountdown() {
    var res = computeFireDays();
    if (res.state !== _cdState || res.days !== _cdDays) {
      _cdState = res.state;
      _cdDays = res.days != null ? res.days : null;
      _cdTargetMs = res.state === 'ok' ? Date.now() + res.days * DAY_MS : null;
      if (res.state === 'ok') renderCountdown(); else renderStatic();
    }
  }

  function plural(n, unit) { return n + ' ' + unit + (n === 1 ? '' : 's'); }

  // Static (non-ticking) header states. Rendered once on state change rather
  // than every second so the "update finances" link isn't rebuilt under the
  // user's cursor.
  function renderStatic() {
    var elc = document.getElementById('dtfo-countdown');
    if (!elc) return;
    if (_cdState === 'achieved') { elc.textContent = "you're free — go F off! 🎉"; return; }
    // nodata / never → no countdown yet: show infinity + a link to My DTFO
    elc.innerHTML = '<span class="dtfo-static"><span class="dtfo-infinity">∞</span><a href="#my-dtfo" class="dtfo-link">update finances</a></span>';
    var link = elc.querySelector('.dtfo-link');
    if (link) link.addEventListener('click', function (e) {
      e.preventDefault();
      var btn = document.querySelector('.nav-btn[data-page="my-dtfo"]');
      if (btn) btn.click();
    });
  }

  function renderCountdown() {
    if (_cdState !== 'ok' || _cdTargetMs === null) return;  // static states set on change
    var elc = document.getElementById('dtfo-countdown');
    if (!elc) return;

    var remain = _cdTargetMs - Date.now();
    if (remain <= 0) { elc.textContent = "T-minus 0 — you're free! 🎉"; return; }

    var totalDays = Math.floor(remain / DAY_MS);
    var years = Math.floor(totalDays / 365);
    var days  = totalDays - years * 365;
    var rem   = remain - totalDays * DAY_MS;
    var hours = Math.floor(rem / 3600000);
    rem -= hours * 3600000;
    var minutes = Math.floor(rem / 60000);
    var seconds = Math.floor((rem - minutes * 60000) / 1000);

    elc.textContent = 'T-minus ' +
      plural(years, 'Year') + ', ' +
      plural(days, 'Day') + ', ' +
      plural(hours, 'Hour') + ', ' +
      plural(minutes, 'Minute') + ', ' +
      plural(seconds, 'Second');
  }

  function initCountdown() {
    syncCountdown();
    setInterval(renderCountdown, 1000);  // smooth per-second tick toward a fixed target
    setInterval(syncCountdown, 20000);   // pick up cross-module data edits
  }

  // Boot — wait for BOTH the DOM and server-state hydration before init, so
  // every module reads already-restored data from localStorage. If the sync
  // layer is absent or the server is down, hydrate() resolves immediately and
  // the app runs on plain localStorage.
  function boot() {
    var hydration = (window.StorageSync && window.StorageSync.hydrate)
      ? window.StorageSync.hydrate()
      : Promise.resolve();
    hydration.then(init);
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }

  window.FireApp = { init: init };
})();
