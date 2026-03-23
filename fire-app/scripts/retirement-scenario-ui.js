/**
 * RetirementScenarioUI - Wires up scenario management buttons in the
 * Retirement Builder scenario bar.
 *
 * Handles: New, Duplicate, Compare, Import, Export buttons.
 * Provides modal overlay, toast notification, and comparison table systems.
 *
 * Depends on: RetirementScenarios, RetirementEngine, RetirementStore,
 *             RetirementLocation (optional, for comparison location display).
 *
 * Exposed as window.RetirementScenarioUI (IIFE, no DOM until init()).
 */
window.RetirementScenarioUI = (function () {

  // ---------------------------------------------------------------------------
  // CSS injection
  // ---------------------------------------------------------------------------

  var CSS = [
    /* Modal overlay */
    '.scenario-modal-overlay {',
    '  position: fixed;',
    '  inset: 0;',
    '  background: rgba(0,0,0,0.4);',
    '  display: flex;',
    '  align-items: center;',
    '  justify-content: center;',
    '  z-index: 1000;',
    '}',

    /* Modal box */
    '.scenario-modal {',
    '  background: var(--card, #fff);',
    '  border-radius: 12px;',
    '  padding: 24px;',
    '  max-width: 560px;',
    '  width: 90%;',
    '  max-height: 80vh;',
    '  overflow-y: auto;',
    '  box-shadow: 0 20px 60px rgba(0,0,0,0.2);',
    '}',
    '.scenario-modal h3 {',
    '  font-size: 1.1rem;',
    '  font-weight: 700;',
    '  margin-bottom: 16px;',
    '}',
    '.scenario-modal-actions {',
    '  display: flex;',
    '  justify-content: flex-end;',
    '  gap: 8px;',
    '  margin-top: 20px;',
    '}',

    /* Modal buttons */
    '.modal-btn {',
    '  font-family: inherit;',
    '  font-size: 0.85rem;',
    '  font-weight: 500;',
    '  padding: 8px 20px;',
    '  border-radius: 8px;',
    '  cursor: pointer;',
    '  transition: all 0.2s;',
    '}',
    '.modal-btn-primary {',
    '  background: #f59e0b;',
    '  color: white;',
    '  border: none;',
    '}',
    '.modal-btn-primary:hover {',
    '  background: #d97706;',
    '}',
    '.modal-btn-secondary {',
    '  background: transparent;',
    '  color: #57534e;',
    '  border: 1px solid #e7e5e4;',
    '}',
    '.modal-btn-secondary:hover {',
    '  background: #faf9f7;',
    '}',

    /* Modal form elements */
    '.modal-input {',
    '  font-family: inherit;',
    '  font-size: 0.9rem;',
    '  padding: 8px 12px;',
    '  border: 1px solid #d6d3d1;',
    '  border-radius: 8px;',
    '  width: 100%;',
    '  box-sizing: border-box;',
    '  outline: none;',
    '  transition: border-color 0.2s;',
    '  background: var(--card, #fff);',
    '  color: inherit;',
    '}',
    '.modal-input:focus {',
    '  border-color: #f59e0b;',
    '}',

    /* Comparison table */
    '.compare-table {',
    '  width: 100%;',
    '  border-collapse: collapse;',
    '  font-size: 0.85rem;',
    '  margin-top: 12px;',
    '}',
    '.compare-table th, .compare-table td {',
    '  padding: 8px 10px;',
    '  text-align: left;',
    '  border-bottom: 1px solid var(--border, #e7e5e4);',
    '}',
    '.compare-table th {',
    '  font-weight: 600;',
    '  font-size: 0.8rem;',
    '  color: var(--text-muted, #78716c);',
    '  white-space: nowrap;',
    '}',
    '.compare-table td {',
    '  font-variant-numeric: tabular-nums;',
    '}',
    '.compare-best {',
    '  font-weight: 700;',
    '  color: var(--accent-green, #16a34a);',
    '}',

    /* Checkbox list in compare modal */
    '.compare-list {',
    '  list-style: none;',
    '  padding: 0;',
    '  margin: 0;',
    '}',
    '.compare-list li {',
    '  display: flex;',
    '  align-items: center;',
    '  gap: 10px;',
    '  padding: 8px 0;',
    '  border-bottom: 1px solid var(--border, #e7e5e4);',
    '}',
    '.compare-list li:last-child {',
    '  border-bottom: none;',
    '}',
    '.compare-list label {',
    '  display: flex;',
    '  align-items: center;',
    '  gap: 8px;',
    '  cursor: pointer;',
    '  flex: 1;',
    '  font-size: 0.9rem;',
    '}',
    '.compare-badge {',
    '  display: inline-block;',
    '  font-size: 0.7rem;',
    '  font-weight: 600;',
    '  padding: 2px 8px;',
    '  border-radius: 4px;',
    '  background: var(--section-bg-alt, #f5f5f4);',
    '  color: var(--text-muted, #78716c);',
    '  text-transform: capitalize;',
    '}',
    '.compare-fire-num {',
    '  font-size: 0.8rem;',
    '  color: var(--text-muted, #78716c);',
    '  margin-left: auto;',
    '  font-variant-numeric: tabular-nums;',
    '}',
    '.compare-max-msg {',
    '  font-size: 0.78rem;',
    '  color: var(--text-muted, #78716c);',
    '  margin-top: 8px;',
    '}',

    /* Toast notification */
    '.toast {',
    '  position: fixed;',
    '  bottom: 24px;',
    '  right: 24px;',
    '  background: #1c1917;',
    '  color: white;',
    '  padding: 12px 20px;',
    '  border-radius: 8px;',
    '  font-size: 0.85rem;',
    '  font-weight: 500;',
    '  box-shadow: 0 4px 12px rgba(0,0,0,0.15);',
    '  z-index: 1100;',
    '  animation: toastIn 0.3s ease;',
    '}',
    '@keyframes toastIn {',
    '  from { transform: translateX(100%); opacity: 0; }',
    '  to { transform: translateX(0); opacity: 1; }',
    '}'
  ].join('\n');

  // ---------------------------------------------------------------------------
  // Internal references
  // ---------------------------------------------------------------------------

  var modalOverlay = null;   // Current modal overlay element (or null)
  var toastTimer = null;     // setTimeout id for auto-dismiss

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------

  /** Safe shorthand for creating elements */
  function el(tag, className, textContent) {
    var e = document.createElement(tag);
    if (className) e.className = className;
    if (textContent !== undefined) e.textContent = textContent;
    return e;
  }

  /** Format a number as currency (compact) */
  function fmtMoney(n) {
    if (n == null || isNaN(n)) return '\u2014';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(2) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + (n / 1e3).toFixed(0) + 'k';
    return '$' + n.toFixed(0);
  }

  /** Format percentage */
  function fmtPct(n) {
    if (n == null || isNaN(n)) return '\u2014';
    return Math.round(n * 100) + '%';
  }

  /** Format years */
  function fmtYears(n) {
    if (n == null || isNaN(n)) return '\u2014';
    var rounded = Math.round(n);
    return rounded + (rounded === 1 ? ' yr' : ' yrs');
  }

  /** Capitalize first letter */
  function capitalize(s) {
    if (!s) return '';
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  /** Sanitize a filename (lowercase, replace spaces with hyphens, strip unsafe chars) */
  function sanitizeFilename(name) {
    return name
      .toLowerCase()
      .replace(/\s+/g, '-')
      .replace(/[^a-z0-9\-_.]/g, '')
      .replace(/-{2,}/g, '-')
      .replace(/^-|-$/g, '') || 'scenario';
  }

  /** Compute results for a scenario's inputs via RetirementEngine */
  function computeResults(inputs) {
    if (!window.RetirementEngine || !window.RetirementEngine.calculateAll) {
      return null;
    }
    var locationData = null;
    if (window.RetirementLocation && window.RetirementLocation.getSelectedData) {
      locationData = window.RetirementLocation.getSelectedData();
    }
    try {
      return window.RetirementEngine.calculateAll(inputs, locationData);
    } catch (e) {
      console.warn('[ScenarioUI] calculateAll failed:', e);
      return null;
    }
  }

  /** Find scenario buttons by their text content */
  function findButton(label) {
    var buttons = document.querySelectorAll('.scenario-btn');
    for (var i = 0; i < buttons.length; i++) {
      if (buttons[i].textContent.trim() === label) return buttons[i];
    }
    return null;
  }

  // ---------------------------------------------------------------------------
  // Toast
  // ---------------------------------------------------------------------------

  function showToast(message) {
    // Remove existing toast if any
    var existing = document.querySelector('.toast');
    if (existing) existing.remove();
    if (toastTimer) { clearTimeout(toastTimer); toastTimer = null; }

    var toast = el('div', 'toast', message);
    document.body.appendChild(toast);

    toastTimer = setTimeout(function () {
      if (toast.parentNode) toast.remove();
      toastTimer = null;
    }, 3000);
  }

  // ---------------------------------------------------------------------------
  // Modal system
  // ---------------------------------------------------------------------------

  function showModal(content) {
    hideModal(); // ensure no stale modal

    var overlay = el('div', 'scenario-modal-overlay');
    var modal = el('div', 'scenario-modal');
    modal.appendChild(content);
    overlay.appendChild(modal);

    // Close on overlay background click
    overlay.addEventListener('click', function (e) {
      if (e.target === overlay) hideModal();
    });

    document.body.appendChild(overlay);
    modalOverlay = overlay;

    // Focus first input or button inside modal
    var focusTarget = modal.querySelector('input, button');
    if (focusTarget) focusTarget.focus();
  }

  function hideModal() {
    if (modalOverlay && modalOverlay.parentNode) {
      modalOverlay.remove();
    }
    modalOverlay = null;
  }

  // Escape key closes modal
  function handleEscapeKey(e) {
    if (e.key === 'Escape' && modalOverlay) {
      hideModal();
    }
  }

  // ---------------------------------------------------------------------------
  // Button handlers
  // ---------------------------------------------------------------------------

  /** New scenario — opens inline modal with name input */
  function handleNew() {
    var fragment = document.createDocumentFragment();

    var heading = el('h3', null, 'Create New Scenario');
    fragment.appendChild(heading);

    var inputLabel = el('label');
    inputLabel.textContent = 'Scenario name';
    inputLabel.style.cssText = 'display:block;font-size:0.8rem;font-weight:500;margin-bottom:6px;color:var(--text-muted,#78716c)';
    fragment.appendChild(inputLabel);

    var nameInput = el('input', 'modal-input');
    nameInput.type = 'text';
    nameInput.value = 'New Scenario';
    nameInput.setAttribute('maxlength', '80');
    fragment.appendChild(nameInput);

    var actions = el('div', 'scenario-modal-actions');

    var cancelBtn = el('button', 'modal-btn modal-btn-secondary', 'Cancel');
    cancelBtn.type = 'button';
    cancelBtn.addEventListener('click', hideModal);

    var createBtn = el('button', 'modal-btn modal-btn-primary', 'Create');
    createBtn.type = 'button';
    createBtn.addEventListener('click', function () {
      var name = nameInput.value.trim() || 'New Scenario';
      window.RetirementScenarios.create(name);
      hideModal();
      showToast('Scenario created');
    });

    actions.appendChild(cancelBtn);
    actions.appendChild(createBtn);
    fragment.appendChild(actions);

    // Allow Enter key in input to create
    nameInput.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        createBtn.click();
      }
    });

    showModal(fragment);

    // Select all text in input for easy overwrite
    nameInput.select();
  }

  /** Duplicate — immediately duplicates active scenario */
  function handleDuplicate() {
    var active = window.RetirementScenarios.getActive();
    if (!active) {
      showToast('No active scenario to duplicate');
      return;
    }
    window.RetirementScenarios.duplicate(active.id);
    showToast('Scenario duplicated');
  }

  /** Compare — opens modal with scenario selector then comparison table */
  function handleCompare() {
    var scenarios = window.RetirementScenarios.getAll();
    if (scenarios.length < 2) {
      showToast('Need at least 2 scenarios to compare');
      return;
    }

    showCompareSelector(scenarios);
  }

  /** Phase 1 of compare: choose up to 3 scenarios */
  function showCompareSelector(scenarios) {
    var fragment = document.createDocumentFragment();
    var heading = el('h3', null, 'Compare Scenarios');
    fragment.appendChild(heading);

    var hint = el('p', 'compare-max-msg', 'Select up to 3 scenarios to compare side by side.');
    fragment.appendChild(hint);

    var list = el('ul', 'compare-list');
    var checkboxes = [];

    scenarios.forEach(function (scn) {
      var li = el('li');
      var label = el('label');

      var cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.value = scn.id;
      checkboxes.push(cb);

      // Enforce max 3
      cb.addEventListener('change', function () {
        var checked = checkboxes.filter(function (c) { return c.checked; });
        if (checked.length >= 3) {
          checkboxes.forEach(function (c) {
            if (!c.checked) c.disabled = true;
          });
        } else {
          checkboxes.forEach(function (c) { c.disabled = false; });
        }
        compareBtn.disabled = checked.length < 2;
      });

      label.appendChild(cb);

      var nameSpan = el('span', null, scn.name);
      label.appendChild(nameSpan);

      li.appendChild(label);

      // FIRE type badge
      var fireType = (scn.inputs && scn.inputs.fireType) || 'regular';
      var badge = el('span', 'compare-badge', capitalize(fireType));
      li.appendChild(badge);

      // FIRE number preview
      var results = computeResults(scn.inputs || {});
      var fireNumText = results ? fmtMoney(results.fireNumber) : '\u2014';
      var numSpan = el('span', 'compare-fire-num', fireNumText);
      li.appendChild(numSpan);

      list.appendChild(li);
    });

    fragment.appendChild(list);

    var actions = el('div', 'scenario-modal-actions');
    var cancelBtn = el('button', 'modal-btn modal-btn-secondary', 'Cancel');
    cancelBtn.type = 'button';
    cancelBtn.addEventListener('click', hideModal);

    var compareBtn = el('button', 'modal-btn modal-btn-primary', 'Compare');
    compareBtn.type = 'button';
    compareBtn.disabled = true;
    compareBtn.addEventListener('click', function () {
      var selectedIds = checkboxes
        .filter(function (c) { return c.checked; })
        .map(function (c) { return c.value; });
      hideModal();
      showComparisonTable(selectedIds);
    });

    actions.appendChild(cancelBtn);
    actions.appendChild(compareBtn);
    fragment.appendChild(actions);

    showModal(fragment);
  }

  /** Phase 2 of compare: show side-by-side metrics table */
  function showComparisonTable(ids) {
    var scenarios = window.RetirementScenarios.compare(ids);
    if (scenarios.length < 2) return;

    // Compute results for each scenario
    var results = scenarios.map(function (scn) {
      return computeResults(scn.inputs || {});
    });

    var fragment = document.createDocumentFragment();
    var heading = el('h3', null, 'Scenario Comparison');
    fragment.appendChild(heading);

    var table = el('table', 'compare-table');

    // Header row
    var thead = el('thead');
    var headerRow = el('tr');
    headerRow.appendChild(el('th', null, 'Metric'));
    scenarios.forEach(function (scn) {
      headerRow.appendChild(el('th', null, scn.name));
    });
    thead.appendChild(headerRow);
    table.appendChild(thead);

    // Metric definitions: [label, accessor, formatter, bestFn]
    // bestFn: 'min' = lowest is best, 'max' = highest is best
    var metrics = [
      ['FIRE Number',        function (r) { return r ? r.fireNumber : null; },        fmtMoney, 'min'],
      ['Years to FIRE',      function (r) { return r ? r.yearsToFIRE : null; },       fmtYears, 'min'],
      ['Monthly Withdrawal', function (r) { return r ? r.monthlyWithdrawal : null; }, fmtMoney, 'max'],
      ['Savings Rate',       function (r) { return r ? r.savingsRate : null; },        fmtPct,   'max'],
      ['Success Rate',       function (r) { return r ? r.successRate : null; },        fmtPct,   'max'],
      ['FIRE Type',          function (r, s) { return s.inputs ? capitalize(s.inputs.fireType || 'regular') : '\u2014'; }, null, null],
      ['Location',           function (r, s) { return getLocationDisplay(s); },        null,     null]
    ];

    var tbody = el('tbody');

    metrics.forEach(function (metric) {
      var label = metric[0];
      var accessor = metric[1];
      var formatter = metric[2];
      var bestDirection = metric[3];

      var row = el('tr');
      row.appendChild(el('td', null, label));

      // Gather raw values
      var rawValues = results.map(function (r, i) {
        return accessor(r, scenarios[i]);
      });

      // Find best index (only for numeric comparable metrics)
      var bestIdx = -1;
      if (bestDirection && formatter) {
        var validValues = [];
        rawValues.forEach(function (v, i) {
          if (v != null && !isNaN(v)) validValues.push({ v: v, i: i });
        });
        if (validValues.length > 1) {
          validValues.sort(function (a, b) {
            return bestDirection === 'min' ? a.v - b.v : b.v - a.v;
          });
          bestIdx = validValues[0].i;
        }
      }

      rawValues.forEach(function (val, i) {
        var displayText = formatter ? formatter(val) : (val || '\u2014');
        var td = el('td', null, displayText);
        if (i === bestIdx) {
          td.className = 'compare-best';
        }
        row.appendChild(td);
      });

      tbody.appendChild(row);
    });

    table.appendChild(tbody);
    fragment.appendChild(table);

    var actions = el('div', 'scenario-modal-actions');
    var closeBtn = el('button', 'modal-btn modal-btn-secondary', 'Close');
    closeBtn.type = 'button';
    closeBtn.addEventListener('click', hideModal);
    actions.appendChild(closeBtn);
    fragment.appendChild(actions);

    showModal(fragment);
  }

  /** Get a display-friendly location string for a scenario */
  function getLocationDisplay(scenario) {
    // Check if scenario inputs have location info stored
    if (!scenario.inputs) return '\u2014';
    // The store doesn't persist location, so check if RetirementLocation has a name
    // For comparison we can only reliably show the location if it's in the inputs
    var loc = scenario.inputs.retirementLocation || scenario.inputs.location || null;
    if (loc && typeof loc === 'string') return loc;
    return '\u2014';
  }

  /** Import — triggers hidden file input */
  function handleImport() {
    var fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = '.json';
    fileInput.style.display = 'none';

    fileInput.addEventListener('change', function () {
      if (!fileInput.files || fileInput.files.length === 0) return;

      var file = fileInput.files[0];
      var reader = new FileReader();

      reader.onload = function (e) {
        var text = e.target.result;

        // Validate JSON before importing
        try {
          var parsed = JSON.parse(text);
          if (!parsed.inputs || typeof parsed.inputs !== 'object') {
            showToast('Import failed: invalid scenario format');
            return;
          }
        } catch (parseErr) {
          showToast('Import failed: invalid JSON');
          return;
        }

        var imported = window.RetirementScenarios.importScenario(text);
        if (imported) {
          showToast('Scenario imported: ' + imported.name);
        } else {
          showToast('Import failed');
        }
      };

      reader.onerror = function () {
        showToast('Import failed: could not read file');
      };

      reader.readAsText(file);
    });

    document.body.appendChild(fileInput);
    fileInput.click();
    // Clean up the hidden input after use
    setTimeout(function () {
      if (fileInput.parentNode) fileInput.remove();
    }, 60000);
  }

  /** Export — triggers browser download of active scenario JSON */
  function handleExport() {
    var activeId = window.RetirementScenarios.getActiveId();
    if (!activeId) {
      showToast('No active scenario to export');
      return;
    }

    var active = window.RetirementScenarios.getActive();
    var json = window.RetirementScenarios.exportScenario(activeId);
    if (!json) {
      showToast('Export failed');
      return;
    }

    var filename = sanitizeFilename(active.name) + '.json';
    var blob = new Blob([json], { type: 'application/json' });
    var url = URL.createObjectURL(blob);

    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();

    // Clean up
    setTimeout(function () {
      URL.revokeObjectURL(url);
      if (a.parentNode) a.remove();
    }, 1000);

    showToast('Exported: ' + filename);
  }

  // ---------------------------------------------------------------------------
  // Scenario list / name synchronization
  // ---------------------------------------------------------------------------

  /** Update the scenario name input to reflect the active scenario */
  function syncNameInput() {
    var input = document.querySelector('.scenario-name-input');
    if (!input) return;
    var active = window.RetirementScenarios.getActive();
    if (active) {
      input.value = active.name;
    }
  }

  /** Flash the save indicator briefly */
  function flashSaveIndicator() {
    var indicator = document.querySelector('.save-indicator');
    if (!indicator) return;
    indicator.style.opacity = '1';
    setTimeout(function () {
      indicator.style.opacity = '';
    }, 1500);
  }

  // ---------------------------------------------------------------------------
  // Public API
  // ---------------------------------------------------------------------------

  return {

    /**
     * Initialize the scenario UI.
     * Injects CSS, wires up buttons, and subscribes to scenario events.
     */
    init: function () {
      this.injectCSS();
      this.wireButtons();
      this.wireScenarioList();
      window.RetirementScenarios.subscribe(this.onScenarioEvent.bind(this));

      // Escape key listener
      document.addEventListener('keydown', handleEscapeKey);

      // Sync name input on init
      syncNameInput();
    },

    /**
     * Inject the modal/toast CSS into the document head.
     */
    injectCSS: function () {
      // Avoid double-injection
      if (document.getElementById('scenario-ui-styles')) return;
      var style = document.createElement('style');
      style.id = 'scenario-ui-styles';
      style.textContent = CSS;
      document.head.appendChild(style);
    },

    /**
     * Wire up the scenario bar buttons (New, Duplicate, Compare, Import, Export).
     */
    wireButtons: function () {
      var btnNew = findButton('New');
      var btnDuplicate = findButton('Duplicate');
      var btnCompare = findButton('Compare');
      var btnImport = findButton('Import');
      var btnExport = findButton('Export');

      if (btnNew) btnNew.addEventListener('click', handleNew);
      if (btnDuplicate) btnDuplicate.addEventListener('click', handleDuplicate);
      if (btnCompare) btnCompare.addEventListener('click', handleCompare);
      if (btnImport) btnImport.addEventListener('click', handleImport);
      if (btnExport) btnExport.addEventListener('click', handleExport);
    },

    /**
     * Wire the scenario name input for renaming.
     */
    wireScenarioList: function () {
      var nameInput = document.querySelector('.scenario-name-input');
      if (!nameInput) return;

      nameInput.addEventListener('change', function () {
        var active = window.RetirementScenarios.getActive();
        if (active && nameInput.value.trim()) {
          window.RetirementScenarios.rename(active.id, nameInput.value.trim());
        }
      });

      // Select-all on focus for easy editing
      nameInput.addEventListener('focus', function () {
        nameInput.select();
      });
    },

    /**
     * Handle scenario events from RetirementScenarios.subscribe().
     * Updates the UI to reflect scenario changes.
     * @param {string} action - Event type
     * @param {object} data - Event data (scenario object)
     */
    onScenarioEvent: function (action, data) {
      switch (action) {
        case 'create':
        case 'duplicate':
        case 'activate':
          syncNameInput();
          break;

        case 'rename':
          syncNameInput();
          break;

        case 'autosave':
          flashSaveIndicator();
          break;

        case 'delete':
          syncNameInput();
          break;
      }
    },

    /**
     * Show a modal with the given content (DOM node or DocumentFragment).
     * @param {Node} content
     */
    showModal: function (content) {
      showModal(content);
    },

    /**
     * Hide the currently open modal.
     */
    hideModal: function () {
      hideModal();
    },

    /**
     * Show a toast notification.
     * @param {string} message
     */
    showToast: function (message) {
      showToast(message);
    }
  };

})();
