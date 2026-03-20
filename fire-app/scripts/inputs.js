/**
 * FireInputs - Form binding, localStorage persistence, URL encode/decode
 */
(function() {
  var STORAGE_KEY = 'fire-app-data';
  var data = {};
  var changeCallbacks = [];

  // DOM id → data key mapping
  var FIELDS = {
    'input-income-gross':               { key: 'incomeGross', type: 'number' },
    'input-income-net':                  { key: 'incomeNet', type: 'number' },
    'input-income-frequency':            { key: 'incomeFrequency', type: 'select' },
    'input-income-raise':                { key: 'incomeRaise', type: 'slider', display: 'value-income-raise' },
    'input-income-other':                { key: 'incomeOther', type: 'number' },
    'input-spending-essential':          { key: 'monthlyEssentialExpenses', type: 'number' },
    'input-spending-discretionary':      { key: 'monthlyDiscretionaryExpenses', type: 'number' },
    'input-spending-annual':             { key: 'annualOneTimeExpenses', type: 'number' },
    'input-spending-retirement-rate':    { key: 'retirementSpendingRate', type: 'slider', display: 'value-spending-retirement-rate' },
    'input-assets-401k':                 { key: 'traditional401k', type: 'number' },
    'input-assets-roth':                 { key: 'rothIRA', type: 'number' },
    'input-assets-trad-ira':             { key: 'traditionalIRA', type: 'number' },
    'input-assets-taxable':              { key: 'taxableBrokerage', type: 'number' },
    'input-assets-cash':                 { key: 'cashEmergencyFund', type: 'number' },
    'input-assets-home':                 { key: 'homeEquity', type: 'number' },
    'input-assets-other':                { key: 'otherAssets', type: 'number' },
    'input-assets-contrib-401k':         { key: 'annual401kContribution', type: 'number' },
    'input-assets-contrib-roth':         { key: 'annualRothContribution', type: 'number' },
    'input-assets-contrib-taxable':      { key: 'annualBrokerageContribution', type: 'number' },
    'input-assets-employer-match':       { key: 'employerMatchPercent', type: 'number' },
    'input-liabilities-mortgage-balance':{ key: 'mortgageBalance', type: 'number' },
    'input-liabilities-mortgage-rate':   { key: 'mortgageRate', type: 'number' },
    'input-liabilities-mortgage-payment':{ key: 'mortgagePayment', type: 'number' },
    'input-liabilities-student-balance': { key: 'studentLoanBalance', type: 'number' },
    'input-liabilities-student-rate':    { key: 'studentLoanRate', type: 'number' },
    'input-liabilities-student-payment': { key: 'studentLoanPayment', type: 'number' },
    'input-liabilities-auto-balance':    { key: 'autoLoanBalance', type: 'number' },
    'input-liabilities-auto-payment':    { key: 'autoLoanPayment', type: 'number' },
    'input-liabilities-credit-card':     { key: 'creditCardBalance', type: 'number' },
    'input-liabilities-other':           { key: 'otherDebtBalance', type: 'number' },
    'input-assumptions-return':          { key: 'annualReturn', type: 'slider', display: 'value-assumptions-return' },
    'input-assumptions-swr':             { key: 'safeWithdrawalRate', type: 'slider', display: 'value-assumptions-swr' },
    'input-assumptions-inflation':       { key: 'inflation', type: 'slider', display: 'value-assumptions-inflation' },
    'input-assumptions-tax-rate':        { key: 'retirementTaxRate', type: 'slider', display: 'value-assumptions-tax-rate' },
    'input-assumptions-current-age':     { key: 'currentAge', type: 'number' },
    'input-assumptions-target-age':      { key: 'targetRetirementAge', type: 'number' }
  };

  function init() {
    if (window.location.search.includes('d=')) {
      loadFromURL();
    } else {
      load();
    }
    populateFields();
    bindListeners();
  }

  function load() {
    try {
      var saved = localStorage.getItem(STORAGE_KEY);
      if (saved) data = JSON.parse(saved);
    } catch (e) { data = {}; }
  }

  function save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(data)); } catch (e) {}
  }

  function populateFields() {
    Object.keys(FIELDS).forEach(function(id) {
      var el = document.getElementById(id);
      var f = FIELDS[id];
      if (!el) return;
      var val = data[f.key];
      if (val !== undefined && val !== null) {
        el.value = val;
        if (f.display) {
          var d = document.getElementById(f.display);
          if (d) d.textContent = val;
        }
      }
    });
    // Display mode radio
    var mode = data.displayMode || 'real';
    document.querySelectorAll('input[name="display-mode"]').forEach(function(r) {
      r.checked = r.value === mode;
    });
  }

  function bindListeners() {
    Object.keys(FIELDS).forEach(function(id) {
      var el = document.getElementById(id);
      if (!el) return;
      var f = FIELDS[id];
      var evt = f.type === 'slider' ? 'input' : 'input';
      el.addEventListener(evt, function() {
        var val = (f.type === 'number' || f.type === 'slider') ? (parseFloat(el.value) || 0) : el.value;
        data[f.key] = val;
        if (f.display) {
          var d = document.getElementById(f.display);
          if (d) d.textContent = val;
        }
        save();
        notifyChange();
      });
    });
    // Display mode
    document.querySelectorAll('input[name="display-mode"]').forEach(function(r) {
      r.addEventListener('change', function() {
        data.displayMode = r.value;
        save();
        notifyChange();
      });
    });
  }

  function getAll() {
    var swr = (data.safeWithdrawalRate || 4) / 100;
    var annualReturn = (data.annualReturn || 7) / 100;
    var inflation = (data.inflation || 3) / 100;
    var retirementTaxRate = (data.retirementTaxRate || 15) / 100;
    var retirementSpendingRate = (data.retirementSpendingRate || 80) / 100;
    var incomeRaise = (data.incomeRaise || 2) / 100;
    var incomeGross = data.incomeGross || 0;
    var employerMatchPct = data.employerMatchPercent || 0;
    var employerMatchAnnual = incomeGross * (employerMatchPct / 100);
    var annual401k = data.annual401kContribution || 0;
    var annualRoth = data.annualRothContribution || 0;
    var annualBrokerage = data.annualBrokerageContribution || 0;
    var annualSavings = annual401k + annualRoth + annualBrokerage + employerMatchAnnual;

    var assets = (data.traditional401k || 0) + (data.rothIRA || 0) + (data.traditionalIRA || 0) +
      (data.taxableBrokerage || 0) + (data.cashEmergencyFund || 0) + (data.homeEquity || 0) + (data.otherAssets || 0);
    var liabilities = (data.mortgageBalance || 0) + (data.studentLoanBalance || 0) +
      (data.autoLoanBalance || 0) + (data.creditCardBalance || 0) + (data.otherDebtBalance || 0);

    var monthlyEssential = data.monthlyEssentialExpenses || 0;
    var monthlyDiscretionary = data.monthlyDiscretionaryExpenses || 0;
    var annualOneTime = data.annualOneTimeExpenses || 0;
    var annualSpending = (monthlyEssential + monthlyDiscretionary) * 12 + annualOneTime;

    return {
      incomeGross: incomeGross,
      incomeNet: data.incomeNet || 0,
      incomeFrequency: data.incomeFrequency || 'monthly',
      incomeOther: data.incomeOther || 0,
      monthlyEssentialExpenses: monthlyEssential,
      monthlyDiscretionaryExpenses: monthlyDiscretionary,
      annualOneTimeExpenses: annualOneTime,
      traditional401k: data.traditional401k || 0,
      rothIRA: data.rothIRA || 0,
      traditionalIRA: data.traditionalIRA || 0,
      taxableBrokerage: data.taxableBrokerage || 0,
      cashEmergencyFund: data.cashEmergencyFund || 0,
      homeEquity: data.homeEquity || 0,
      otherAssets: data.otherAssets || 0,
      monthly401kContribution: annual401k / 12,
      annualRothContribution: annualRoth,
      monthlyBrokerageContribution: annualBrokerage / 12,
      employerMatch: employerMatchAnnual / 12,
      annual401kContribution: annual401k,
      annualBrokerageContribution: annualBrokerage,
      employerMatchPercent: employerMatchPct,
      mortgageBalance: data.mortgageBalance || 0,
      mortgageRate: data.mortgageRate || 0,
      mortgagePayment: data.mortgagePayment || 0,
      studentLoanBalance: data.studentLoanBalance || 0,
      studentLoanRate: data.studentLoanRate || 0,
      studentLoanPayment: data.studentLoanPayment || 0,
      autoLoanBalance: data.autoLoanBalance || 0,
      autoLoanPayment: data.autoLoanPayment || 0,
      creditCardBalance: data.creditCardBalance || 0,
      otherDebtBalance: data.otherDebtBalance || 0,
      safeWithdrawalRate: swr,
      annualReturn: annualReturn,
      inflation: inflation,
      retirementTaxRate: retirementTaxRate,
      retirementSpendingRate: retirementSpendingRate,
      currentAge: data.currentAge || 30,
      targetRetirementAge: data.targetRetirementAge || 55,
      totalAssets: assets,
      totalLiabilities: liabilities,
      netWorth: assets - liabilities,
      annualSpending: annualSpending,
      annualSavings: annualSavings,
      savingsRate: incomeGross > 0 ? annualSavings / incomeGross : 0,
      incomeRaise: incomeRaise,
      displayMode: data.displayMode || 'real',
      useRealDollars: (data.displayMode || 'real') === 'real'
    };
  }

  function onChange(cb) { changeCallbacks.push(cb); }

  var debounceTimer = null;
  function notifyChange() {
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(function() {
      var all = getAll();
      changeCallbacks.forEach(function(cb) { try { cb(all); } catch (e) { console.error(e); } });
    }, 150);
  }

  function generateURL() {
    try {
      return window.location.origin + window.location.pathname + '?d=' + btoa(encodeURIComponent(JSON.stringify(data)));
    } catch (e) { return ''; }
  }

  function loadFromURL() {
    try {
      var p = new URLSearchParams(window.location.search);
      var enc = p.get('d');
      if (enc) {
        data = JSON.parse(decodeURIComponent(atob(enc)));
        save();
        window.history.replaceState({}, '', window.location.pathname);
      }
    } catch (e) {}
  }

  function setValue(key, value) {
    data[key] = value;
    Object.keys(FIELDS).forEach(function(id) {
      if (FIELDS[id].key === key) {
        var el = document.getElementById(id);
        if (el) el.value = value;
        if (FIELDS[id].display) {
          var d = document.getElementById(FIELDS[id].display);
          if (d) d.textContent = value;
        }
      }
    });
    save();
  }

  window.FireInputs = {
    init: init,
    getAll: getAll,
    save: save,
    loadFromURL: loadFromURL,
    generateURL: generateURL,
    onChange: onChange,
    setValue: setValue
  };
})();
