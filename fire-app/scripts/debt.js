(function() {
  // ── State ──
  var STORAGE_KEY = 'fire-debt-data';
  var debts = [];

  // ── Utility functions ──
  function parseCurrency(str) {
    if (!str) return 0;
    return parseFloat(str.replace(/[^0-9.\-]/g, '')) || 0;
  }

  function formatCurrency(n) {
    return '$' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function formatCurrencyShort(n) {
    if (Math.abs(n) >= 1000) {
      return '$' + n.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 });
    }
    return '$' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function handleCurrencyInput(el) {
    var val = el.value.replace(/[^0-9.]/g, '');
    var parts = val.split('.');
    if (parts.length > 2) {
      val = parts[0] + '.' + parts.slice(1).join('');
    }
    if (val) {
      var dotIdx = val.indexOf('.');
      var intPart = dotIdx >= 0 ? val.substring(0, dotIdx) : val;
      var decPart = dotIdx >= 0 ? val.substring(dotIdx) : '';
      intPart = intPart.replace(/^0+(?=\d)/, '');
      if (intPart === '') intPart = '0';
      intPart = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
      el.value = intPart + decPart;
    }
  }

  function escapeHtml(str) {
    var div = document.createElement('div');
    div.appendChild(document.createTextNode(str));
    return div.innerHTML;
  }

  // ── Section collapse/expand ──
  function toggleSection(sectionId) {
    document.getElementById(sectionId).classList.toggle('collapsed');
  }

  // ── Persistence ──
  function saveDebts() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(debts)); } catch (e) {}
  }

  function loadDebts() {
    try {
      var saved = localStorage.getItem(STORAGE_KEY);
      if (saved) debts = JSON.parse(saved);
      if (!Array.isArray(debts)) debts = [];
    } catch (e) { debts = []; }
  }

  // Color palette for debt breakdown bar
  var COLORS = ['#ef4444', '#f97316', '#f59e0b', '#eab308', '#84cc16', '#22c55e', '#14b8a6', '#06b6d4', '#3b82f6', '#8b5cf6'];

  function getColor(i) {
    return COLORS[i % COLORS.length];
  }

  // ── Add debt ──
  function addDebt() {
    var nameEl = document.getElementById('add-name');
    var balanceEl = document.getElementById('add-balance');
    var rateEl = document.getElementById('add-rate');
    var paymentEl = document.getElementById('add-payment');

    // Clear previous errors
    nameEl.classList.remove('error');
    balanceEl.classList.remove('error');

    var name = (nameEl.value || '').trim();
    var balance = parseCurrency(balanceEl.value);
    var rate = parseFloat(rateEl.value) || 0;
    var payment = parseCurrency(paymentEl.value);

    if (!name) {
      nameEl.classList.add('error');
      nameEl.focus();
      setTimeout(function() { nameEl.classList.remove('error'); }, 1500);
      return;
    }
    if (balance <= 0) {
      balanceEl.classList.add('error');
      balanceEl.focus();
      setTimeout(function() { balanceEl.classList.remove('error'); }, 1500);
      return;
    }

    debts.push({
      id: Date.now() + '_' + Math.random().toString(36).slice(2, 7),
      name: name,
      balance: balance,
      rate: rate,
      payment: payment,
      frequency: 'monthly',
      order: null,
      nextPaymentMonth: null
    });

    saveDebts();
    renderDebts();
    recalc();

    // Clear form
    nameEl.value = '';
    balanceEl.value = '';
    rateEl.value = '';
    paymentEl.value = '';
    nameEl.focus();
  }

  // ── Remove debt ──
  function removeDebt(id) {
    debts = debts.filter(function(d) { return d.id !== id; });
    saveDebts();
    renderDebts();
    recalc();
  }

  // ── Update debt field inline ──
  function updateDebtField(id, field, rawValue) {
    for (var i = 0; i < debts.length; i++) {
      if (debts[i].id === id) {
        if (field === 'rate') {
          debts[i][field] = parseFloat(rawValue) || 0;
        } else if (field === 'order') {
          var num = parseInt(rawValue);
          debts[i][field] = (isNaN(num) || num < 1) ? null : num;
        } else if (field === 'frequency') {
          debts[i][field] = rawValue;
          // When switching to quarterly/annually, default next payment month if not set
          if ((rawValue === 'quarterly' || rawValue === 'annually') && !debts[i].nextPaymentMonth) {
            debts[i].nextPaymentMonth = new Date().getMonth() + 1; // current month (1-12)
          }
          renderDebts(); // re-render to show/hide next payment month field
        } else if (field === 'nextPaymentMonth') {
          debts[i][field] = parseInt(rawValue) || null;
        } else {
          debts[i][field] = parseCurrency(rawValue);
        }
        break;
      }
    }
    saveDebts();
    recalc();
  }

  // ── Payment frequency helpers ──
  var FREQ_MULTIPLIERS = {
    weekly: 52 / 12,
    biweekly: 26 / 12,
    monthly: 1,
    quarterly: 1 / 3,
    annually: 1 / 12
  };

  function toMonthlyPayment(amount, frequency) {
    return amount * (FREQ_MULTIPLIERS[frequency] || 1);
  }

  // ── Payoff strategies ──
  function applyAvalanche() {
    var sorted = debts.slice().sort(function(a, b) { return (b.rate || 0) - (a.rate || 0); });
    for (var i = 0; i < sorted.length; i++) {
      for (var j = 0; j < debts.length; j++) {
        if (debts[j].id === sorted[i].id) {
          debts[j].order = i + 1;
          break;
        }
      }
    }
    saveDebts();
    renderDebts();
    recalc();
  }

  function applySnowball() {
    var sorted = debts.slice().sort(function(a, b) { return (a.balance || 0) - (b.balance || 0); });
    for (var i = 0; i < sorted.length; i++) {
      for (var j = 0; j < debts.length; j++) {
        if (debts[j].id === sorted[i].id) {
          debts[j].order = i + 1;
          break;
        }
      }
    }
    saveDebts();
    renderDebts();
    recalc();
  }

  function clearOrder() {
    debts.forEach(function(d) { d.order = null; });
    saveDebts();
    renderDebts();
    recalc();
  }

  // ── Render debt entries ──
  function renderDebts() {
    var container = document.getElementById('debt-list');
    var subtotalRow = document.getElementById('subtotal-row');
    var countHint = document.getElementById('debt-count-hint');
    var strategyBar = document.getElementById('strategy-bar');

    if (debts.length === 0) {
      container.innerHTML = '<div class="debt-empty">No debts added yet. Use the form above to add your first loan or credit card.</div>';
      subtotalRow.style.display = 'none';
      strategyBar.style.display = 'none';
      countHint.textContent = '0 items';
      return;
    }

    countHint.textContent = debts.length + (debts.length === 1 ? ' item' : ' items');
    subtotalRow.style.display = 'flex';
    strategyBar.style.display = debts.length >= 2 ? 'flex' : 'none';

    var freqOptions = [
      { value: 'weekly', label: 'Weekly' },
      { value: 'biweekly', label: 'Biweekly' },
      { value: 'monthly', label: 'Monthly' },
      { value: 'quarterly', label: 'Quarterly' },
      { value: 'annually', label: 'Annually' }
    ];

    var html = '';
    debts.forEach(function(debt) {
      var orderVal = debt.order != null ? debt.order : '';
      var orderClass = debt.order != null ? ' has-order' : '';
      var freq = debt.frequency || 'monthly';

      var freqHtml = '<select class="pct-input" style="text-align:left;font-size:0.8rem;padding:7px 8px;" onchange="FireDebt._updateDebtField(\'' + debt.id + '\', \'frequency\', this.value)">';
      freqOptions.forEach(function(opt) {
        freqHtml += '<option value="' + opt.value + '"' + (freq === opt.value ? ' selected' : '') + '>' + opt.label + '</option>';
      });
      freqHtml += '</select>';

      var showNextPayment = (freq === 'quarterly' || freq === 'annually');
      var fieldsClass = 'debt-entry-fields' + (showNextPayment ? ' has-next-payment' : '');
      var nextPaymentHtml = '';
      if (showNextPayment) {
        var months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
        var selectedMonth = debt.nextPaymentMonth || (new Date().getMonth() + 1);
        nextPaymentHtml =
          '<div class="debt-field-group">' +
            '<label>Next Payment</label>' +
            '<select class="pct-input" style="text-align:left;font-size:0.8rem;padding:7px 8px;" onchange="FireDebt._updateDebtField(\'' + debt.id + '\', \'nextPaymentMonth\', this.value)">';
        months.forEach(function(m, idx) {
          nextPaymentHtml += '<option value="' + (idx + 1) + '"' + (selectedMonth === (idx + 1) ? ' selected' : '') + '>' + m + '</option>';
        });
        nextPaymentHtml += '</select></div>';
      }

      html +=
        '<div class="debt-entry">' +
          '<div class="debt-entry-header">' +
            '<div class="debt-entry-header-left">' +
              '<input type="number" class="payoff-order' + orderClass + '" value="' + orderVal + '" placeholder="#" min="1" title="Payoff order" ' +
                'oninput="FireDebt._updateDebtField(\'' + debt.id + '\', \'order\', this.value); this.classList.toggle(\'has-order\', this.value !== \'\')">' +
              '<span class="debt-entry-name">' + escapeHtml(debt.name) + '</span>' +
            '</div>' +
            '<button class="remove-btn" onclick="FireDebt._removeDebt(\'' + debt.id + '\')" title="Remove debt">' +
              '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6L6 18M6 6l12 12"/></svg>' +
            '</button>' +
          '</div>' +
          '<div class="' + fieldsClass + '">' +
            '<div class="debt-field-group">' +
              '<label>Balance</label>' +
              '<div class="currency-input-wrap">' +
                '<span class="currency-prefix">$</span>' +
                '<input type="text" class="currency-input" value="' + debt.balance.toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2}) + '" ' +
                  'oninput="FireDebt._handleCurrencyInput(this); FireDebt._updateDebtField(\'' + debt.id + '\', \'balance\', this.value)">' +
              '</div>' +
            '</div>' +
            '<div class="debt-field-group">' +
              '<label>Rate (%)</label>' +
              '<input type="number" class="pct-input" value="' + debt.rate + '" min="0" max="100" step="0.1" ' +
                'oninput="FireDebt._updateDebtField(\'' + debt.id + '\', \'rate\', this.value)">' +
            '</div>' +
            '<div class="debt-field-group">' +
              '<label>Min. Payment</label>' +
              '<div class="currency-input-wrap">' +
                '<span class="currency-prefix">$</span>' +
                '<input type="text" class="currency-input" value="' + debt.payment.toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2}) + '" ' +
                  'oninput="FireDebt._handleCurrencyInput(this); FireDebt._updateDebtField(\'' + debt.id + '\', \'payment\', this.value)">' +
              '</div>' +
            '</div>' +
            '<div class="debt-field-group">' +
              '<label>Frequency</label>' +
              freqHtml +
            '</div>' +
            nextPaymentHtml +
          '</div>' +
        '</div>';
    });

    container.innerHTML = html;
  }

  // ── Main recalculation ──
  function recalc() {
    var totalBalance = 0;
    var totalPayment = 0;
    var weightedRate = 0;

    debts.forEach(function(d) {
      totalBalance += d.balance || 0;
      totalPayment += toMonthlyPayment(d.payment || 0, d.frequency || 'monthly');
      weightedRate += (d.balance || 0) * (d.rate || 0);
    });

    var avgRate = totalBalance > 0 ? (weightedRate / totalBalance) : 0;

    // Overview card
    document.getElementById('overview-total').textContent = formatCurrency(totalBalance);
    document.getElementById('overview-monthly').textContent = formatCurrency(totalPayment);
    document.getElementById('overview-rate').textContent = avgRate.toFixed(1) + '%';
    document.getElementById('overview-count').textContent = debts.length;

    // Subtotal
    document.getElementById('subtotal-payment').textContent = formatCurrency(totalPayment);

    // Sidebar total
    document.getElementById('sidebar-total').textContent = formatCurrency(totalBalance);

    // Breakdown bar + legend
    var bar = document.getElementById('breakdown-bar');
    var legend = document.getElementById('breakdown-legend');

    if (debts.length === 0) {
      bar.innerHTML = '';
      legend.innerHTML = '<div class="debt-empty" style="padding:12px 0;">Add debts to see your breakdown</div>';
      return;
    }

    var barHtml = '';
    var legendHtml = '';

    debts.forEach(function(d, i) {
      var pct = totalBalance > 0 ? ((d.balance / totalBalance) * 100) : 0;
      var color = getColor(i);

      barHtml += '<div style="width:' + pct + '%;background:' + color + '"></div>';

      var orderTag = d.order != null ? '<span style="font-size:0.7rem;font-weight:700;color:var(--accent-orange);margin-right:2px;">#' + d.order + '</span> ' : '';
      legendHtml +=
        '<div class="legend-item">' +
          '<div class="legend-left">' +
            '<div class="legend-dot" style="background:' + color + '"></div>' +
            '<span class="legend-label">' + orderTag + escapeHtml(d.name) + '</span>' +
          '</div>' +
          '<span>' +
            '<span class="legend-amount">' + formatCurrencyShort(d.balance) + '</span>' +
            '<span class="legend-pct"> (' + pct.toFixed(1) + '%)</span>' +
          '</span>' +
        '</div>';
    });

    bar.innerHTML = barHtml;
    legend.innerHTML = legendHtml;
  }

  // ── Init ──
  function init() {
    loadDebts();
    renderDebts();
    recalc();

    // Allow Enter key to submit
    document.addEventListener('keydown', function(e) {
      if (e.key === 'Enter') {
        var active = document.activeElement;
        if (active && (active.id === 'add-name' || active.id === 'add-balance' || active.id === 'add-rate' || active.id === 'add-payment')) {
          addDebt();
        }
      }
    });
  }

  function getTotalDebt() {
    return debts.reduce(function(sum, d) { return sum + (d.balance || 0); }, 0);
  }

  // ── Public API ──
  window.FireDebt = {
    init: init,
    getTotalDebt: getTotalDebt,
    // Exposed for inline event handlers in rendered HTML
    _addDebt: addDebt,
    _removeDebt: removeDebt,
    _updateDebtField: updateDebtField,
    _handleCurrencyInput: handleCurrencyInput,
    _toggleSection: toggleSection,
    _applyAvalanche: applyAvalanche,
    _applySnowball: applySnowball,
    _clearOrder: clearOrder
  };
})();
