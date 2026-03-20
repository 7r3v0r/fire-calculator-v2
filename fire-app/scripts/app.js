/**
 * FireApp - Main controller. Wires inputs → engine → charts → gamification → sound.
 * Called on DOMContentLoaded.
 */
(function() {
  function init() {
    // Phase 3: Theme & Audio
    window.FireTheme.init();
    window.FireSound.init();

    // Phase 4: Inputs & Charts
    window.FireInputs.init();
    window.FireCharts.init();

    // Phase 5: Features
    window.FireQuiz.init();
    window.FireGamification.init();
    window.FireScore.init();
    window.FireStory.init();

    // Phase 6: Playground & Parser
    window.FirePlayground.init();
    window.FireParser.init();

    // Phase 6b: Location comparison
    window.FireLocation.init();

    // Wire page navigation
    initPageNav();

    // Wire chart tabs
    initTabs();

    // Wire variant cards
    initVariantCards();

    // Wire footer actions
    initFooterActions();

    // Wire quest filters
    initQuestFilters();

    // Connect inputs to everything
    window.FireInputs.onChange(onInputChange);

    // Initial render with current data
    onInputChange(window.FireInputs.getAll());

    // Award XP for daily visit
    window.FireGamification.awardXP(10, 'Daily visit', 'visit_' + new Date().toISOString().slice(0, 10));

    // Check for first-time visitor quiz prompt
    if (!window.FireQuiz.getResult()) {
      setTimeout(function() { window.FireQuiz.show(); }, 1500);
    }
  }

  function onInputChange(inputs) {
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
        // Re-render charts when switching to sandbox (they need visible container)
        if (target === 'sandbox') {
          var inputs = window.FireInputs.getAll();
          window.FireCharts.update(inputs);
        }
        // Scroll main content to top
        var main = document.querySelector('.main-content');
        if (main) main.scrollTop = 0;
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

  // Boot
  document.addEventListener('DOMContentLoaded', init);

  window.FireApp = { init: init };
})();
