/**
 * RetirementLocation — Location search/autocomplete for retirement builder.
 * Loads COL data from col-index.json and supplemental data from col-supplemental.json.
 * Provides search, dropdown selection, and integration with RetirementStore.
 */
window.RetirementLocation = (function() {
  var locations = null;      // Loaded from col-index.json
  var supplemental = null;   // Loaded from col-supplemental.json
  var searchInput = null;
  var dropdown = null;
  var selectedLocation = null;
  var comparisonLocation = null;
  var highlightedIndex = -1;
  var currentResults = [];
  var summaryEl = null;

  // ---- Internal helpers ----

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
    // Sort: US first, then alphabetical within groups
    matches.sort(function(a, b) {
      var aUS = isUSLocation(a);
      var bUS = isUSLocation(b);
      if (aUS && !bUS) return -1;
      if (!aUS && bUS) return 1;
      return a.localeCompare(b);
    });
    return matches.slice(0, 8);
  }

  function createDropdown() {
    dropdown = document.createElement('div');
    dropdown.className = 'location-dropdown';
    dropdown.setAttribute('role', 'listbox');
    var wrap = searchInput.closest('.search-input-wrap');
    if (wrap) {
      wrap.appendChild(dropdown);
    }
  }

  function renderResults(results) {
    currentResults = results;
    highlightedIndex = -1;
    dropdown.innerHTML = '';

    if (results.length === 0) {
      dropdown.classList.remove('open');
      return;
    }

    // Group results: US first, then international
    var usResults = [];
    var intlResults = [];
    for (var i = 0; i < results.length; i++) {
      if (isUSLocation(results[i])) {
        usResults.push(results[i]);
      } else {
        intlResults.push(results[i]);
      }
    }

    if (usResults.length > 0 && intlResults.length > 0) {
      // Show group labels only when both groups exist
      var usLabel = document.createElement('div');
      usLabel.className = 'location-group-label';
      usLabel.textContent = 'United States';
      dropdown.appendChild(usLabel);

      for (var j = 0; j < usResults.length; j++) {
        dropdown.appendChild(createResultItem(usResults[j]));
      }

      var intlLabel = document.createElement('div');
      intlLabel.className = 'location-group-label';
      intlLabel.textContent = 'International';
      dropdown.appendChild(intlLabel);

      for (var k = 0; k < intlResults.length; k++) {
        dropdown.appendChild(createResultItem(intlResults[k]));
      }
    } else {
      // Only one group, no labels needed
      for (var m = 0; m < results.length; m++) {
        dropdown.appendChild(createResultItem(results[m]));
      }
    }

    dropdown.classList.add('open');
  }

  function createResultItem(name) {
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

    item.addEventListener('click', function(e) {
      e.preventDefault();
      e.stopPropagation();
      selectLocation(name);
    });

    return item;
  }

  function selectLocation(name) {
    selectedLocation = name;
    searchInput.value = name;
    closeDropdown();
    updateSummary(name);
    updateFireLocationBadge(name);

    // Persist to store
    if (window.RetirementStore) {
      window.RetirementStore.set('selectedLocation', name);
    }
  }

  function closeDropdown() {
    if (dropdown) {
      dropdown.classList.remove('open');
    }
    highlightedIndex = -1;
    currentResults = [];
  }

  function updateSummary(name) {
    var data = getMergedData(name);
    if (!data) {
      removeSummary();
      return;
    }

    if (!summaryEl) {
      summaryEl = document.createElement('div');
      summaryEl.className = 'location-summary';
      var wrap = searchInput.closest('.search-input-wrap');
      if (wrap && wrap.parentNode) {
        // Insert after the search-input-wrap
        wrap.parentNode.insertBefore(summaryEl, wrap.nextSibling);
      }
    }

    var parts = [];

    // COL Index
    parts.push(
      '<span class="loc-stat">COL Index: <span class="loc-stat-value">' +
      data.cost_of_living_index.toFixed(1) + '</span></span>'
    );

    // State Tax (if available from supplemental)
    if (data.stateTaxRate !== undefined) {
      parts.push(
        '<span class="loc-stat">State Tax: <span class="loc-stat-value">' +
        (data.stateTaxRate * 100).toFixed(1) + '%</span></span>'
      );
    }

    // Property Tax (if available from supplemental)
    if (data.propertyTaxRate !== undefined) {
      parts.push(
        '<span class="loc-stat">Property Tax: <span class="loc-stat-value">' +
        (data.propertyTaxRate * 100).toFixed(2) + '%</span></span>'
      );
    }

    summaryEl.innerHTML = parts.join('<span style="color:var(--text-secondary);"> · </span>');
  }

  function removeSummary() {
    if (summaryEl && summaryEl.parentNode) {
      summaryEl.parentNode.removeChild(summaryEl);
      summaryEl = null;
    }
  }

  function updateFireLocationBadge(name) {
    var badge = document.querySelector('.fire-location');
    if (!badge) return;
    var data = locations[name];
    if (!data) return;
    var colMultiplier = (data.cost_of_living_index / 100).toFixed(2);
    // Keep the SVG icon, just update text
    var svg = badge.querySelector('svg');
    badge.textContent = '';
    if (svg) badge.appendChild(svg);
    badge.appendChild(document.createTextNode(' COL: ' + colMultiplier + 'x'));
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

  function highlightResult(index) {
    var items = dropdown.querySelectorAll('.location-result');
    for (var i = 0; i < items.length; i++) {
      items[i].classList.remove('highlighted');
    }
    if (index >= 0 && index < items.length) {
      items[index].classList.add('highlighted');
      // Scroll into view if needed
      var item = items[index];
      var dropdownRect = dropdown.getBoundingClientRect();
      var itemRect = item.getBoundingClientRect();
      if (itemRect.bottom > dropdownRect.bottom) {
        dropdown.scrollTop += itemRect.bottom - dropdownRect.bottom;
      } else if (itemRect.top < dropdownRect.top) {
        dropdown.scrollTop -= dropdownRect.top - itemRect.top;
      }
    }
  }

  function getSelectableItems() {
    return dropdown.querySelectorAll('.location-result');
  }

  // ---- Setup ----

  function setupSearch() {
    createDropdown();

    // Input handler — filter and show results
    searchInput.addEventListener('input', function() {
      // If user types after selecting, clear selection
      if (selectedLocation && searchInput.value !== selectedLocation) {
        selectedLocation = null;
        removeSummary();
      }

      var query = searchInput.value.trim();
      if (query.length < 2) {
        closeDropdown();
        return;
      }
      var results = filterLocations(query);
      renderResults(results);
    });

    // Keyboard navigation
    searchInput.addEventListener('keydown', function(e) {
      if (!dropdown.classList.contains('open')) return;

      var items = getSelectableItems();
      var count = items.length;

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        highlightedIndex = (highlightedIndex + 1) % count;
        highlightResult(highlightedIndex);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        highlightedIndex = (highlightedIndex - 1 + count) % count;
        highlightResult(highlightedIndex);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (highlightedIndex >= 0 && highlightedIndex < count) {
          var name = items[highlightedIndex].dataset.name;
          selectLocation(name);
        }
      } else if (e.key === 'Escape') {
        closeDropdown();
        searchInput.blur();
      }
    });

    // Close dropdown on clicking outside
    document.addEventListener('click', function(e) {
      if (!searchInput.contains(e.target) && !dropdown.contains(e.target)) {
        closeDropdown();
      }
    });

    // Focus: reopen if there's a query
    searchInput.addEventListener('focus', function() {
      var query = searchInput.value.trim();
      if (query.length >= 2 && !selectedLocation) {
        var results = filterLocations(query);
        renderResults(results);
      }
    });
  }

  // ---- Browse all cities ----

  function addBrowseLink() {
    var link = document.getElementById('browse-all-cities');
    if (!link) return;
    link.textContent = 'Browse all ' + Object.keys(locations).length + ' cities';
    link.addEventListener('mouseenter', function() { link.style.textDecoration = 'underline'; });
    link.addEventListener('mouseleave', function() { link.style.textDecoration = 'none'; });
    link.addEventListener('click', function(e) {
      e.preventDefault();
      showBrowseModal();
    });
  }

  function showBrowseModal() {
    if (!locations) return;
    var keys = Object.keys(locations).sort();
    var usKeys = keys.filter(function(k) { return isUSLocation(k); });
    var intlKeys = keys.filter(function(k) { return !isUSLocation(k); });

    // Overlay
    var overlay = document.createElement('div');
    overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.4);display:flex;align-items:center;justify-content:center;z-index:1000;';

    // Modal
    var modal = document.createElement('div');
    modal.style.cssText = 'background:var(--card,#fff);border-radius:12px;padding:24px;max-width:640px;width:90%;max-height:80vh;display:flex;flex-direction:column;box-shadow:0 20px 60px rgba(0,0,0,0.2);';

    // Header
    var header = document.createElement('div');
    header.style.cssText = 'display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;flex-shrink:0;';
    var title = document.createElement('h3');
    title.textContent = 'All Cities (' + keys.length + ')';
    title.style.cssText = 'font-size:1.1rem;font-weight:700;margin:0;';
    var closeBtn = document.createElement('button');
    closeBtn.innerHTML = '&times;';
    closeBtn.style.cssText = 'background:none;border:none;font-size:1.5rem;cursor:pointer;color:var(--text-secondary);padding:0 4px;';
    closeBtn.addEventListener('click', function() { document.body.removeChild(overlay); });
    header.appendChild(title);
    header.appendChild(closeBtn);
    modal.appendChild(header);

    // Filter input
    var filterInput = document.createElement('input');
    filterInput.type = 'text';
    filterInput.placeholder = 'Filter cities...';
    filterInput.style.cssText = 'width:100%;padding:8px 12px;border:1px solid var(--border,#e7e5e4);border-radius:8px;font-family:inherit;font-size:0.9rem;margin-bottom:12px;outline:none;flex-shrink:0;box-sizing:border-box;';
    modal.appendChild(filterInput);

    // Scrollable list
    var listContainer = document.createElement('div');
    listContainer.style.cssText = 'overflow-y:auto;flex:1;';

    function renderList(filter) {
      listContainer.innerHTML = '';
      var lower = (filter || '').toLowerCase();
      var sections = [
        { label: 'United States', items: usKeys },
        { label: 'International', items: intlKeys }
      ];
      sections.forEach(function(sec) {
        var filtered = lower ? sec.items.filter(function(k) { return k.toLowerCase().indexOf(lower) !== -1; }) : sec.items;
        if (filtered.length === 0) return;
        var groupLabel = document.createElement('div');
        groupLabel.textContent = sec.label + ' (' + filtered.length + ')';
        groupLabel.style.cssText = 'font-size:0.72rem;font-weight:600;text-transform:uppercase;letter-spacing:0.05em;color:var(--text-secondary,#57534e);padding:8px 0 4px;border-bottom:1px solid var(--border,#e7e5e4);margin-bottom:4px;';
        listContainer.appendChild(groupLabel);
        filtered.forEach(function(name) {
          var colData = locations[name];
          var colIndex = colData ? colData.cost_of_living_index : 0;
          var row = document.createElement('div');
          row.style.cssText = 'display:flex;justify-content:space-between;align-items:center;padding:6px 8px;cursor:pointer;border-radius:6px;font-size:0.85rem;';
          row.addEventListener('mouseenter', function() { row.style.background = 'var(--section-bg-alt,#faf9f7)'; });
          row.addEventListener('mouseleave', function() { row.style.background = 'transparent'; });
          var nameSpan = document.createElement('span');
          nameSpan.textContent = name;
          var badge = document.createElement('span');
          badge.textContent = colIndex.toFixed(1);
          var badgeColor = colIndex < 80 ? '#22c55e' : (colIndex <= 120 ? '#f59e0b' : '#ef4444');
          badge.style.cssText = 'font-size:0.72rem;font-weight:600;padding:2px 8px;border-radius:10px;color:white;background:' + badgeColor + ';';
          row.appendChild(nameSpan);
          row.appendChild(badge);
          row.addEventListener('click', function() {
            selectLocation(name);
            document.body.removeChild(overlay);
          });
          listContainer.appendChild(row);
        });
      });
    }

    renderList('');
    filterInput.addEventListener('input', function() { renderList(filterInput.value.trim()); });
    modal.appendChild(listContainer);
    overlay.appendChild(modal);

    // Close on overlay click or Escape
    overlay.addEventListener('click', function(e) { if (e.target === overlay) document.body.removeChild(overlay); });
    document.addEventListener('keydown', function handler(e) {
      if (e.key === 'Escape' && document.body.contains(overlay)) {
        document.body.removeChild(overlay);
        document.removeEventListener('keydown', handler);
      }
    });

    document.body.appendChild(overlay);
    filterInput.focus();
  }

  // ---- Public API ----

  return {
    /**
     * Initialize: load location data and wire up search input.
     * @param {string} searchInputId - DOM ID of the search input
     */
    init: function(searchInputId) {
      searchInput = document.getElementById(searchInputId);
      if (!searchInput) return;

      // Load both data files
      Promise.all([
        fetch('../data/col-index.json').then(function(r) { return r.json(); }),
        fetch('../data/col-supplemental.json').then(function(r) { return r.json(); }).catch(function() { return {}; })
      ]).then(function(results) {
        locations = results[0];
        supplemental = results[1];
        setupSearch();
        addBrowseLink();

        // Restore previously selected location from store
        if (window.RetirementStore) {
          var saved = window.RetirementStore.get('selectedLocation');
          if (saved && locations[saved]) {
            selectedLocation = saved;
            searchInput.value = saved;
            updateSummary(saved);
            updateFireLocationBadge(saved);
          }
        }
      });
    },

    /**
     * Get COL data for the selected location.
     * @returns {object|null} Combined COL + supplemental data
     */
    getSelectedData: function() {
      if (!selectedLocation) return null;
      return getMergedData(selectedLocation);
    },

    /**
     * Get the selected location name.
     * @returns {string|null}
     */
    getSelectedName: function() {
      return selectedLocation;
    },

    /**
     * Get comparison location data.
     * @returns {object|null}
     */
    getComparisonData: function() {
      if (!comparisonLocation) return null;
      return getMergedData(comparisonLocation);
    },

    /**
     * Get location data by name.
     * @param {string} name - Exact location key
     * @returns {object|null} Merged COL + supplemental data
     */
    getLocationData: function(name) {
      return getMergedData(name);
    },

    /**
     * Show the browse-all-cities modal.
     */
    showBrowseModal: function() {
      showBrowseModal();
    }
  };
})();
