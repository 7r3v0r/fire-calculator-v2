/**
 * RetirementGeoCompare — Geographic Arbitrage comparison for retirement builder.
 * Shows side-by-side FIRE numbers for up to 3 comparison locations vs primary.
 */
window.RetirementGeoCompare = (function() {
  var locations = null;
  var supplemental = null;
  var comparisonSlots = [];  // Array of { name, data }
  var panelVisible = false;
  var MAX_SLOTS = 3;

  // ---- Helpers ----

  function isUSLocation(name) {
    return name.indexOf('United States') !== -1;
  }

  function getColClass(index) {
    if (index < 80) return 'low';
    if (index <= 120) return 'mid';
    return 'high';
  }

  function filterLocations(query) {
    if (!locations || !query || query.length < 2) return [];
    var lower = query.toLowerCase();
    var keys = Object.keys(locations);
    var matches = [];
    for (var i = 0; i < keys.length; i++) {
      if (keys[i].toLowerCase().indexOf(lower) !== -1) {
        matches.push(keys[i]);
      }
    }
    matches.sort(function(a, b) {
      var aUS = isUSLocation(a);
      var bUS = isUSLocation(b);
      if (aUS && !bUS) return -1;
      if (!aUS && bUS) return 1;
      return a.localeCompare(b);
    });
    return matches.slice(0, 8);
  }

  function getMergedData(name) {
    if (!locations || !locations[name]) return null;
    var data = {};
    var src = locations[name];
    for (var k in src) {
      if (src.hasOwnProperty(k)) data[k] = src[k];
    }
    if (supplemental && supplemental[name]) {
      var sup = supplemental[name];
      for (var s in sup) {
        if (sup.hasOwnProperty(s)) data[s] = sup[s];
      }
    }
    data.name = name;
    return data;
  }

  function fmtCurrency(n) {
    if (n == null || isNaN(n)) return '$0';
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(2) + 'M';
    if (n >= 1e3) return '$' + Math.round(n).toLocaleString('en-US');
    return '$' + Math.round(n);
  }

  function fmtCompact(n) {
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(2) + 'M';
    if (n >= 1e3) return '$' + Math.round(n / 1e3) + 'k';
    return '$' + Math.round(n);
  }

  function parseCurrency(str) {
    if (typeof str === 'number') return str;
    return parseFloat(String(str).replace(/[^0-9.\-]/g, '')) || 0;
  }

  function shortName(fullName) {
    // "Austin, TX, United States" -> "Austin, TX"
    // "Lisbon, Portugal" -> "Lisbon"
    var parts = fullName.split(', ');
    if (parts.length >= 3 && parts[parts.length - 1] === 'United States') {
      return parts[0] + ', ' + parts[1];
    }
    return parts[0];
  }

  // ---- Page state readers ----

  function getMonthlyExpenses() {
    var total = 0;
    var inputs = document.querySelectorAll('.exp-input');
    inputs.forEach(function(el) {
      total += parseCurrency(el.value);
    });
    return total;
  }

  function getSWR() {
    var el = document.getElementById('slider-swr');
    return el ? parseFloat(el.value) / 100 : 0.04;
  }

  function getFireTypeMult() {
    var selected = document.querySelector('.fire-type-card.selected');
    if (selected && selected.dataset.mult) return parseFloat(selected.dataset.mult);
    return 1.0;
  }

  function getMonthlyOffsets() {
    var offsets = 0;
    var ssToggle = document.getElementById('ss-toggle');
    if (ssToggle && ssToggle.checked) {
      offsets += parseCurrency(document.getElementById('ss-benefit').value);
    }
    var pensionToggle = document.getElementById('pension-toggle');
    if (pensionToggle && pensionToggle.checked) {
      offsets += parseCurrency(document.getElementById('pension-benefit').value);
    }
    var otherToggle = document.getElementById('other-income-toggle');
    if (otherToggle && otherToggle.checked) {
      offsets += parseCurrency(document.getElementById('other-income-benefit').value);
    }
    return offsets;
  }

  function getPrimaryCOL() {
    if (window.RetirementLocation && window.RetirementLocation.getSelectedData) {
      var data = window.RetirementLocation.getSelectedData();
      if (data && data.cost_of_living_index != null) {
        return data.cost_of_living_index;
      }
    }
    return 100; // NYC baseline
  }

  function getPrimaryName() {
    if (window.RetirementLocation && window.RetirementLocation.getSelectedName) {
      return window.RetirementLocation.getSelectedName() || 'Current';
    }
    return 'Current';
  }

  // ---- Dropdown for comparison inputs ----

  function createCompareDropdown(inputEl, slotIndex) {
    var wrap = inputEl.closest('.compare-search-wrap');
    if (!wrap) return;

    var dropdown = document.createElement('div');
    dropdown.className = 'location-dropdown';
    dropdown.setAttribute('role', 'listbox');
    wrap.appendChild(dropdown);

    var highlightedIndex = -1;
    var currentResults = [];

    function renderResults(results) {
      currentResults = results;
      highlightedIndex = -1;
      dropdown.innerHTML = '';
      if (results.length === 0) {
        dropdown.classList.remove('open');
        return;
      }

      for (var i = 0; i < results.length; i++) {
        var name = results[i];
        var locData = locations[name];
        var colIndex = locData ? locData.cost_of_living_index : 0;

        var item = document.createElement('div');
        item.className = 'location-result';
        item.setAttribute('role', 'option');
        item.dataset.name = name;

        var nameSpan = document.createElement('span');
        nameSpan.className = 'loc-name';
        nameSpan.textContent = name;

        var colBadge = document.createElement('span');
        colBadge.className = 'loc-col ' + getColClass(colIndex);
        colBadge.textContent = colIndex.toFixed(1);

        item.appendChild(nameSpan);
        item.appendChild(colBadge);

        (function(n) {
          item.addEventListener('click', function(e) {
            e.preventDefault();
            e.stopPropagation();
            inputEl.value = n;
            dropdown.classList.remove('open');
            selectCompareLocation(slotIndex, n);
          });
        })(name);

        dropdown.appendChild(item);
      }
      dropdown.classList.add('open');
    }

    inputEl.addEventListener('input', function() {
      var query = inputEl.value.trim();
      if (query.length < 2) {
        dropdown.classList.remove('open');
        return;
      }
      renderResults(filterLocations(query));
    });

    inputEl.addEventListener('keydown', function(e) {
      if (!dropdown.classList.contains('open')) return;
      var items = dropdown.querySelectorAll('.location-result');
      var count = items.length;

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        highlightedIndex = (highlightedIndex + 1) % count;
        items.forEach(function(it, idx) {
          it.classList.toggle('highlighted', idx === highlightedIndex);
        });
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        highlightedIndex = (highlightedIndex - 1 + count) % count;
        items.forEach(function(it, idx) {
          it.classList.toggle('highlighted', idx === highlightedIndex);
        });
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (highlightedIndex >= 0 && highlightedIndex < count) {
          var name = items[highlightedIndex].dataset.name;
          inputEl.value = name;
          dropdown.classList.remove('open');
          selectCompareLocation(slotIndex, name);
        }
      } else if (e.key === 'Escape') {
        dropdown.classList.remove('open');
        inputEl.blur();
      }
    });

    inputEl.addEventListener('focus', function() {
      var query = inputEl.value.trim();
      if (query.length >= 2) {
        renderResults(filterLocations(query));
      }
    });

    document.addEventListener('click', function(e) {
      if (!inputEl.contains(e.target) && !dropdown.contains(e.target)) {
        dropdown.classList.remove('open');
      }
    });
  }

  function selectCompareLocation(slotIndex, name) {
    var data = getMergedData(name);
    if (!data) return;
    comparisonSlots[slotIndex] = { name: name, data: data };
    syncQuickPickButtons();
    api.renderComparison();
  }

  function syncQuickPickButtons() {
    var btns = document.querySelectorAll('.quick-pick-btn');
    btns.forEach(function(btn) {
      var locName = btn.getAttribute('data-location');
      var isActive = comparisonSlots.some(function(s) { return s && s.name === locName; });
      btn.classList.toggle('active', isActive);
    });
  }

  // ---- Calculation ----

  function calculateForLocation(baseMonthly, locData, primaryCOL) {
    var colRatio = locData.cost_of_living_index / primaryCOL;
    var adjustedMonthly = baseMonthly * colRatio;
    var fireMult = getFireTypeMult();
    var monthlyOffsets = getMonthlyOffsets();
    var swr = getSWR();

    var adjustedAnnual = adjustedMonthly * 12 * fireMult;
    var annualOffsets = monthlyOffsets * 12;
    var netFromSavings = Math.max(0, adjustedAnnual - annualOffsets);
    var fireNumber = swr > 0 ? netFromSavings / swr : 0;
    var monthlySavings = netFromSavings / 12;

    return {
      colIndex: locData.cost_of_living_index,
      monthlyExpenses: adjustedMonthly,
      annualExpenses: adjustedAnnual,
      fireNumber: fireNumber,
      monthlySavings: monthlySavings,
      netFromSavings: netFromSavings
    };
  }

  // ---- Render ----

  function renderCompareInputs() {
    var container = document.getElementById('compare-inputs');
    if (!container) return;
    container.innerHTML = '';

    for (var i = 0; i < comparisonSlots.length; i++) {
      var slot = comparisonSlots[i];
      var row = document.createElement('div');
      row.className = 'compare-input-row';

      var searchWrap = document.createElement('div');
      searchWrap.className = 'compare-search-wrap';
      searchWrap.style.cssText = 'position:relative;flex:1;';

      var searchSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      searchSvg.setAttribute('viewBox', '0 0 24 24');
      searchSvg.setAttribute('fill', 'none');
      searchSvg.setAttribute('stroke', 'currentColor');
      searchSvg.setAttribute('stroke-width', '2');
      searchSvg.setAttribute('stroke-linecap', 'round');
      searchSvg.setAttribute('stroke-linejoin', 'round');
      searchSvg.style.cssText = 'position:absolute;left:10px;top:50%;transform:translateY(-50%);width:16px;height:16px;color:var(--text-secondary);pointer-events:none;';
      var circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      circle.setAttribute('cx', '11');
      circle.setAttribute('cy', '11');
      circle.setAttribute('r', '8');
      var line = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      line.setAttribute('d', 'M21 21l-4.35-4.35');
      searchSvg.appendChild(circle);
      searchSvg.appendChild(line);
      searchWrap.appendChild(searchSvg);

      var input = document.createElement('input');
      input.type = 'text';
      input.className = 'search-input';
      input.style.paddingLeft = '34px';
      input.placeholder = 'Search location...';
      input.value = slot ? slot.name : '';
      searchWrap.appendChild(input);

      var removeBtn = document.createElement('button');
      removeBtn.className = 'compare-remove-btn';
      removeBtn.innerHTML = '&times;';
      removeBtn.title = 'Remove';
      (function(idx) {
        removeBtn.addEventListener('click', function() {
          api.removeComparison(idx);
        });
      })(i);

      row.appendChild(searchWrap);
      row.appendChild(removeBtn);
      container.appendChild(row);

      createCompareDropdown(input, i);
    }

    // Show/hide add button
    var addBtn = document.getElementById('btn-add-compare');
    if (addBtn) {
      addBtn.style.display = comparisonSlots.length >= MAX_SLOTS ? 'none' : 'block';
    }
  }

  // ---- Public API ----
  var api = {
    init: function() {
      Promise.all([
        fetch('../data/col-index.json').then(function(r) { return r.json(); }),
        fetch('../data/col-supplemental.json').then(function(r) { return r.json(); }).catch(function() { return {}; })
      ]).then(function(results) {
        locations = results[0];
        supplemental = results[1];
      });

      this.wireToggle();
      this.wireQuickPicks();
      this.wireAddButton();
    },

    wireToggle: function() {
      var btn = document.getElementById('btn-compare-toggle');
      var panel = document.getElementById('geo-compare-panel');
      if (!btn || !panel) return;

      btn.addEventListener('click', function() {
        panelVisible = !panelVisible;
        panel.style.display = panelVisible ? 'block' : 'none';
        btn.classList.toggle('active', panelVisible);
        if (panelVisible && comparisonSlots.length > 0) {
          api.renderComparison();
        }
      });
    },

    wireQuickPicks: function() {
      var btns = document.querySelectorAll('.quick-pick-btn');
      btns.forEach(function(btn) {
        btn.addEventListener('click', function() {
          var locName = btn.getAttribute('data-location');
          if (!locName) return;

          // Check if already in slots — remove it
          var existingIndex = -1;
          for (var i = 0; i < comparisonSlots.length; i++) {
            if (comparisonSlots[i] && comparisonSlots[i].name === locName) {
              existingIndex = i;
              break;
            }
          }

          if (existingIndex >= 0) {
            api.removeComparison(existingIndex);
            return;
          }

          // Add it
          if (comparisonSlots.length >= MAX_SLOTS) {
            // Replace last slot
            comparisonSlots[MAX_SLOTS - 1] = null;
            comparisonSlots.pop();
          }

          api.addComparison(locName);
        });
      });
    },

    wireAddButton: function() {
      var btn = document.getElementById('btn-add-compare');
      if (!btn) return;
      btn.addEventListener('click', function() {
        if (comparisonSlots.length >= MAX_SLOTS) return;
        comparisonSlots.push(null);
        renderCompareInputs();
      });
    },

    addComparison: function(locationName) {
      if (comparisonSlots.length >= MAX_SLOTS) return;
      var data = getMergedData(locationName);
      if (!data) return;

      comparisonSlots.push({ name: locationName, data: data });
      syncQuickPickButtons();
      renderCompareInputs();
      this.renderComparison();
    },

    removeComparison: function(index) {
      comparisonSlots.splice(index, 1);
      syncQuickPickButtons();
      renderCompareInputs();
      this.renderComparison();
    },

    getLocationData: function(name) {
      return getMergedData(name);
    },

    isPanelVisible: function() {
      return panelVisible;
    },

    renderComparison: function() {
      var container = document.getElementById('compare-results');
      if (!container) return;

      // Filter out empty slots
      var activeSlots = comparisonSlots.filter(function(s) { return s && s.data; });
      if (activeSlots.length === 0) {
        container.innerHTML = '<div style="text-align:center;color:var(--text-secondary);font-size:0.82rem;padding:20px 0;">Select locations above to compare FIRE numbers</div>';
        return;
      }

      var baseMonthly = getMonthlyExpenses();
      var primaryCOL = getPrimaryCOL();
      var primaryName = getPrimaryName();

      // Calculate primary
      var primaryCalc = {
        colIndex: primaryCOL,
        monthlyExpenses: baseMonthly,
        annualExpenses: baseMonthly * 12 * getFireTypeMult(),
        fireNumber: 0,
        monthlySavings: 0,
        netFromSavings: 0
      };
      var fireMult = getFireTypeMult();
      var monthlyOffsets = getMonthlyOffsets();
      var swr = getSWR();
      var primaryAdjustedAnnual = baseMonthly * 12 * fireMult;
      var annualOffsets = monthlyOffsets * 12;
      primaryCalc.netFromSavings = Math.max(0, primaryAdjustedAnnual - annualOffsets);
      primaryCalc.fireNumber = swr > 0 ? primaryCalc.netFromSavings / swr : 0;
      primaryCalc.monthlySavings = primaryCalc.netFromSavings / 12;
      primaryCalc.annualExpenses = primaryAdjustedAnnual;

      // Calculate comparisons
      var compCalcs = activeSlots.map(function(slot) {
        var calc = calculateForLocation(baseMonthly, slot.data, primaryCOL);
        calc.name = slot.name;
        return calc;
      });

      // Find best (lowest) FIRE number
      var allFireNumbers = [primaryCalc.fireNumber].concat(compCalcs.map(function(c) { return c.fireNumber; }));
      var minFire = Math.min.apply(null, allFireNumbers);
      var maxFire = Math.max.apply(null, allFireNumbers);

      // Build table HTML
      var html = '<table class="compare-table">';

      // Header row
      html += '<thead><tr><th></th>';
      html += '<th class="loc-header">' + shortName(primaryName) + '</th>';
      compCalcs.forEach(function(c) {
        html += '<th class="loc-header">' + shortName(c.name) + '</th>';
      });
      html += '</tr></thead>';

      html += '<tbody>';

      // COL Index row
      html += '<tr><td>COL Index</td>';
      html += '<td>' + primaryCalc.colIndex.toFixed(1) + '</td>';
      compCalcs.forEach(function(c) {
        html += '<td>' + c.colIndex.toFixed(1) + '</td>';
      });
      html += '</tr>';

      // Monthly Expenses row
      html += '<tr><td>Monthly Expenses</td>';
      html += '<td>' + fmtCurrency(baseMonthly) + '</td>';
      compCalcs.forEach(function(c) {
        var cls = c.monthlyExpenses === Math.min.apply(null, [baseMonthly].concat(compCalcs.map(function(x) { return x.monthlyExpenses; }))) ? ' class="best-value"' : '';
        html += '<td' + cls + '>' + fmtCurrency(c.monthlyExpenses) + '</td>';
      });
      html += '</tr>';

      // Annual Expenses row
      html += '<tr><td>Annual Expenses</td>';
      html += '<td>' + fmtCurrency(primaryCalc.annualExpenses) + '</td>';
      compCalcs.forEach(function(c) {
        html += '<td>' + fmtCurrency(c.annualExpenses) + '</td>';
      });
      html += '</tr>';

      // FIRE Number row
      html += '<tr class="fire-row"><td>FIRE Number</td>';
      html += '<td' + (primaryCalc.fireNumber === minFire ? ' class="best-value"' : '') + '>' + fmtCompact(primaryCalc.fireNumber) + '</td>';
      compCalcs.forEach(function(c) {
        html += '<td' + (c.fireNumber === minFire ? ' class="best-value"' : '') + '>' + fmtCompact(c.fireNumber) + '</td>';
      });
      html += '</tr>';

      // Monthly from Savings row
      html += '<tr><td>Monthly from Savings</td>';
      html += '<td>' + fmtCurrency(primaryCalc.monthlySavings) + '</td>';
      compCalcs.forEach(function(c) {
        html += '<td>' + fmtCurrency(c.monthlySavings) + '</td>';
      });
      html += '</tr>';

      // Delta / savings row
      html += '<tr class="delta-row"><td></td>';
      html += '<td>&mdash;</td>';
      compCalcs.forEach(function(c) {
        var diff = primaryCalc.fireNumber - c.fireNumber;
        if (diff > 0) {
          html += '<td>Save ' + fmtCompact(diff) + '</td>';
        } else if (diff < 0) {
          html += '<td style="color:var(--accent-red);">+' + fmtCompact(Math.abs(diff)) + ' more</td>';
        } else {
          html += '<td>&mdash;</td>';
        }
      });
      html += '</tr>';

      html += '</tbody></table>';

      // Bar chart
      html += '<div class="compare-bars">';

      // Primary bar
      var primaryPct = maxFire > 0 ? (primaryCalc.fireNumber / maxFire) * 100 : 0;
      html += '<div class="compare-bar-row">';
      html += '<div class="compare-bar-label">' + shortName(primaryName) + '</div>';
      html += '<div class="compare-bar-track"><div class="compare-bar-fill primary" style="width:' + primaryPct + '%">' +
        (primaryPct > 20 ? fmtCompact(primaryCalc.fireNumber) : '') + '</div></div>';
      html += '</div>';

      var barColors = ['compare-1', 'compare-2', 'compare-3'];
      compCalcs.forEach(function(c, idx) {
        var pct = maxFire > 0 ? (c.fireNumber / maxFire) * 100 : 0;
        html += '<div class="compare-bar-row">';
        html += '<div class="compare-bar-label">' + shortName(c.name) + '</div>';
        html += '<div class="compare-bar-track"><div class="compare-bar-fill ' + barColors[idx] + '" style="width:' + pct + '%">' +
          (pct > 20 ? fmtCompact(c.fireNumber) : '') + '</div></div>';
        html += '</div>';
      });

      html += '</div>';

      // Note
      html += '<div style="margin-top:12px;font-size:0.72rem;color:var(--text-secondary);line-height:1.4;">' +
        '* All locations use your same expense categories, adjusted by cost of living index. Actual costs may vary.' +
        '</div>';

      container.innerHTML = html;
    }
  };

  return api;
})();
