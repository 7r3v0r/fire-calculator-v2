/**
 * FirePlayground - Sliders, scenarios, challenges
 */
(function() {
  var scenarios = [];
  var challenges = [];
  var activeScenarios = [];
  var baselineInputs = null;

  var PLAYGROUND_SLIDERS = [
    { id: 'pg-spending', label: 'Monthly Spending Change', min: -2000, max: 2000, step: 100, value: 0, unit: '$/mo', field: 'spending' },
    { id: 'pg-savings', label: 'Monthly Savings Change', min: -2000, max: 2000, step: 100, value: 0, unit: '$/mo', field: 'savings' },
    { id: 'pg-return', label: 'Investment Return', min: 3, max: 12, step: 0.5, value: 7, unit: '%', field: 'return' },
    { id: 'pg-retire-age', label: 'Target Retirement Age', min: 30, max: 70, step: 1, value: 55, unit: '', field: 'retireAge' }
  ];

  function init() {
    loadData();
    renderSliders();
    renderScenarios();
    renderChallenges();
    bindTabs();
  }

  function loadData() {
    try {
      var xhr1 = new XMLHttpRequest();
      xhr1.open('GET', 'data/scenarios.json', false);
      xhr1.send();
      if (xhr1.status === 200) scenarios = JSON.parse(xhr1.responseText);
    } catch (e) { scenarios = []; }

    try {
      var xhr2 = new XMLHttpRequest();
      xhr2.open('GET', 'data/challenges.json', false);
      xhr2.send();
      if (xhr2.status === 200) challenges = JSON.parse(xhr2.responseText);
    } catch (e) { challenges = []; }
  }

  function setBaseline(inputs) {
    baselineInputs = inputs;
    // Sync slider defaults
    PLAYGROUND_SLIDERS.forEach(function(s) {
      if (s.field === 'return') s.value = Math.round((inputs.annualReturn || 0.07) * 100 * 2) / 2;
      if (s.field === 'retireAge') s.value = inputs.targetRetirementAge || 55;
    });
    var returnSlider = document.getElementById('pg-return');
    if (returnSlider) returnSlider.value = PLAYGROUND_SLIDERS.find(function(s) { return s.field === 'return'; }).value;
    var ageSlider = document.getElementById('pg-retire-age');
    if (ageSlider) ageSlider.value = PLAYGROUND_SLIDERS.find(function(s) { return s.field === 'retireAge'; }).value;
  }

  function renderSliders() {
    var container = document.getElementById('playground-sliders');
    if (!container) return;
    container.innerHTML = '';

    PLAYGROUND_SLIDERS.forEach(function(s) {
      var div = document.createElement('div');
      div.className = 'slider-group';
      div.innerHTML =
        '<label for="' + s.id + '">' + s.label + '</label>' +
        '<div class="slider-with-value">' +
          '<input type="range" id="' + s.id + '" class="slider-field" min="' + s.min + '" max="' + s.max + '" step="' + s.step + '" value="' + s.value + '">' +
          '<span class="slider-value"><span id="' + s.id + '-val">' + s.value + '</span>' + s.unit + '</span>' +
        '</div>';
      container.appendChild(div);

      var slider = div.querySelector('input');
      slider.addEventListener('input', function() {
        document.getElementById(s.id + '-val').textContent = slider.value;
        updateFeedback();
      });
    });
  }

  function updateFeedback() {
    var feedbackEl = document.getElementById('playground-feedback');
    if (!feedbackEl || !baselineInputs) return;

    if (window.FireGamification) window.FireGamification.recordPlaygroundUse();

    var spendingDelta = parseFloat(document.getElementById('pg-spending').value) || 0;
    var savingsDelta = parseFloat(document.getElementById('pg-savings').value) || 0;
    var returnRate = (parseFloat(document.getElementById('pg-return').value) || 7) / 100;
    var retireAge = parseFloat(document.getElementById('pg-retire-age').value) || 55;

    var adjustedSpending = baselineInputs.annualSpending + spendingDelta * 12;
    var adjustedSavings = baselineInputs.annualSavings + savingsDelta * 12;
    var fireNumber = window.FireEngine.calculateFireNumber(adjustedSpending * baselineInputs.retirementSpendingRate, baselineInputs.safeWithdrawalRate);
    var yearsToFire = window.FireEngine.calculateYearsToFire(baselineInputs.netWorth, adjustedSavings, fireNumber, returnRate);

    var baseFireNumber = window.FireEngine.calculateFireNumber(baselineInputs.annualSpending * baselineInputs.retirementSpendingRate, baselineInputs.safeWithdrawalRate);
    var baseYears = window.FireEngine.calculateYearsToFire(baselineInputs.netWorth, baselineInputs.annualSavings, baseFireNumber, baselineInputs.annualReturn);

    var diff = baseYears - yearsToFire;
    var diffText = '';
    if (Math.abs(diff) < 0.1) {
      diffText = 'No change from baseline';
    } else if (diff > 0) {
      diffText = '<span style="color:var(--accent-green)">Retire ' + formatYears(Math.abs(diff)) + ' earlier!</span>';
    } else {
      diffText = '<span style="color:var(--accent-red)">Retire ' + formatYears(Math.abs(diff)) + ' later</span>';
    }

    feedbackEl.innerHTML =
      '<div class="feedback-heading">Playground Results</div>' +
      '<div class="feedback-metric"><span>FIRE Number</span><span>' + fmtCurrency(fireNumber) + '</span></div>' +
      '<div class="feedback-metric"><span>Years to FIRE</span><span>' + formatYears(yearsToFire) + '</span></div>' +
      '<div class="feedback-metric"><span>vs. Baseline</span><span>' + diffText + '</span></div>' +
      '<div class="feedback-metric"><span>FIRE Age</span><span>' + Math.round(baselineInputs.currentAge + yearsToFire) + '</span></div>';
  }

  function renderScenarios() {
    var grid = document.getElementById('scenarios-grid');
    if (!grid) return;
    grid.innerHTML = '';

    scenarios.forEach(function(s) {
      var card = document.createElement('div');
      card.className = 'scenario-card';
      card.innerHTML =
        '<div class="scenario-emoji">' + s.emoji + '</div>' +
        '<div class="scenario-title">' + s.title + '</div>' +
        '<div class="scenario-desc">' + s.description + '</div>' +
        '<div class="scenario-action"><button class="btn-secondary btn-sm">Try it</button></div>';
      card.querySelector('button').addEventListener('click', function() { applyScenario(s.id); });
      grid.appendChild(card);
    });
  }

  function applyScenario(id) {
    var scenario = scenarios.find(function(s) { return s.id === id; });
    if (!scenario || !baselineInputs) return;
    if (window.FireGamification) {
      window.FireGamification.recordPlaygroundUse();
      window.FireGamification.awardXP(15, 'Playground scenario', 'playground_daily');
    }
    if (window.FireGamification) window.FireGamification.showToast('Scenario applied: ' + scenario.title, 'info');
  }

  function renderChallenges() {
    var grid = document.getElementById('challenges-grid');
    if (!grid) return;
    grid.innerHTML = '';

    // Show 2 challenges based on current week
    var weekOfYear = Math.floor((Date.now() - new Date(new Date().getFullYear(), 0, 1)) / (7 * 24 * 60 * 60 * 1000));
    var gamState = window.FireGamification ? window.FireGamification.getState() : {};

    for (var i = 0; i < Math.min(2, challenges.length); i++) {
      var idx = (weekOfYear + i) % challenges.length;
      var c = challenges[idx];
      var completed = gamState.completedChallenges && gamState.completedChallenges[c.id];
      var card = document.createElement('div');
      card.className = 'challenge-card' + (completed ? ' completed' : '');
      card.innerHTML =
        '<div class="challenge-emoji">' + c.emoji + '</div>' +
        '<div class="challenge-title">' + c.title + '</div>' +
        '<div class="challenge-desc">' + c.prompt + '</div>' +
        '<div class="challenge-action"><span style="color:var(--accent-amber);font-weight:700">⭐ ' + c.reward + ' XP</span></div>';
      grid.appendChild(card);
    }
  }

  function resetAll() {
    PLAYGROUND_SLIDERS.forEach(function(s) {
      var el = document.getElementById(s.id);
      if (el) {
        el.value = s.value;
        var valEl = document.getElementById(s.id + '-val');
        if (valEl) valEl.textContent = s.value;
      }
    });
    activeScenarios = [];
    updateFeedback();
  }

  function bindTabs() {
    document.querySelectorAll('[data-playground-tab]').forEach(function(tab) {
      if (tab.tagName === 'BUTTON') {
        tab.addEventListener('click', function() {
          var target = tab.getAttribute('data-playground-tab');
          document.querySelectorAll('[data-playground-tab]').forEach(function(t) {
            if (t.tagName === 'BUTTON') t.classList.remove('tab-active');
            else t.classList.remove('tab-content-active');
          });
          tab.classList.add('tab-active');
          var content = document.querySelector('.playground-content[data-playground-tab="' + target + '"]');
          if (content) content.classList.add('tab-content-active');
        });
      }
    });
  }

  function fmtCurrency(n) {
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (n >= 1e3) return '$' + Math.round(n / 1e3).toLocaleString() + 'k';
    return '$' + Math.round(n).toLocaleString();
  }

  function formatYears(y) {
    if (y === Infinity || isNaN(y)) return 'Never';
    var yrs = Math.floor(y);
    var mos = Math.round((y - yrs) * 12);
    if (mos === 12) { yrs++; mos = 0; }
    if (yrs === 0) return mos + ' months';
    if (mos === 0) return yrs + 'y';
    return yrs + 'y ' + mos + 'm';
  }

  window.FirePlayground = {
    init: init,
    applyScenario: applyScenario,
    resetAll: resetAll,
    setBaseline: setBaseline
  };
})();
