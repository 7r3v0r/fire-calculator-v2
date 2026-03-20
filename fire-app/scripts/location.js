/**
 * FireLocation - Cost of living comparison with searchable city selector
 * 534 cities worldwide, region filters, FIRE impact calculation
 */
(function() {
  var colData = {};       // city name → data
  var cityList = [];      // sorted array of { name, country, region, data }
  var currentCity = null;
  var retirementCity = null;
  var activeRegion = 'all';
  var highlightIndex = -1;

  var REGIONS = {
    us: ['United States'],
    canada: ['Canada'],
    europe: ['Albania','Austria','Belarus','Belgium','Bosnia And Herzegovina','Bulgaria','Croatia','Cyprus',
      'Czech Republic','Denmark','Estonia','Finland','France','Georgia','Germany','Greece','Hungary','Iceland',
      'Ireland','Italy','Kosovo','Latvia','Lithuania','Luxembourg','Malta','Moldova','Montenegro','Netherlands',
      'North Macedonia','Norway','Poland','Portugal','Romania','Russia','Serbia','Slovakia','Slovenia','Spain',
      'Sweden','Switzerland','Turkey','Ukraine','United Kingdom'],
    asia: ['Armenia','Azerbaijan','Bahrain','Bangladesh','Cambodia','China','Hong Kong','India','Indonesia',
      'Iran','Iraq','Israel','Japan','Jordan','Kazakhstan','Kuwait','Kyrgyzstan','Lebanon','Malaysia','Mongolia',
      'Myanmar','Nepal','Oman','Pakistan','Philippines','Qatar','Saudi Arabia','Singapore','South Korea',
      'Sri Lanka','Syria','Taiwan','Thailand','United Arab Emirates','Uzbekistan','Vietnam'],
    latam: ['Argentina','Bolivia','Brazil','Chile','Colombia','Costa Rica','Dominican Republic','Ecuador',
      'El Salvador','Guatemala','Honduras','Mexico','Nicaragua','Panama','Paraguay','Peru','Puerto Rico',
      'Trinidad And Tobago','Uruguay','Venezuela']
  };

  function init() {
    loadData();
    bindFilters();
    bindSearch('current-location', 'current-location-dropdown', 'current-location-selected', function(city) {
      currentCity = city;
      renderResults();
    });
    bindSearch('retirement-location', 'retirement-location-dropdown', 'retirement-location-selected', function(city) {
      retirementCity = city;
      renderResults();
    });
  }

  function loadData() {
    try {
      var xhr = new XMLHttpRequest();
      xhr.open('GET', 'data/col-index.json', false);
      xhr.send();
      if (xhr.status === 200) {
        colData = JSON.parse(xhr.responseText);
        buildCityList();
      }
    } catch (e) { colData = {}; }
  }

  function buildCityList() {
    cityList = [];
    Object.keys(colData).forEach(function(name) {
      var parts = name.split(', ');
      var country = parts[parts.length - 1];
      var region = detectRegion(country, name);
      cityList.push({
        name: name,
        city: parts[0],
        country: country,
        region: region,
        data: colData[name]
      });
    });
    // Sort alphabetically by city name
    cityList.sort(function(a, b) { return a.city.localeCompare(b.city); });
  }

  function detectRegion(country, fullName) {
    // Check state-based entries (e.g., "CA, United States")
    if (fullName.indexOf('United States') !== -1) return 'us';
    if (fullName.indexOf('Canada') !== -1) return 'canada';
    for (var r in REGIONS) {
      if (REGIONS[r].indexOf(country) !== -1) return r;
    }
    return 'other';
  }

  function filterCities(query) {
    var q = query.toLowerCase().trim();
    var filtered = cityList;

    if (activeRegion !== 'all') {
      filtered = filtered.filter(function(c) { return c.region === activeRegion; });
    }

    if (q.length === 0) {
      return filtered.slice(0, 50); // Show first 50 when no query
    }

    // Score-based search: exact city start > country match > substring
    var scored = [];
    filtered.forEach(function(c) {
      var cityLower = c.city.toLowerCase();
      var nameLower = c.name.toLowerCase();
      var score = 0;

      if (cityLower === q) score = 100;
      else if (cityLower.startsWith(q)) score = 80;
      else if (nameLower.startsWith(q)) score = 70;
      else if (cityLower.indexOf(q) !== -1) score = 50;
      else if (nameLower.indexOf(q) !== -1) score = 30;
      else {
        // Check individual words
        var words = q.split(/\s+/);
        var matched = words.every(function(w) { return nameLower.indexOf(w) !== -1; });
        if (matched) score = 40;
      }

      if (score > 0) scored.push({ entry: c, score: score });
    });

    scored.sort(function(a, b) { return b.score - a.score; });
    return scored.slice(0, 30).map(function(s) { return s.entry; });
  }

  // ========== SEARCH BINDING ==========
  function bindSearch(inputId, dropdownId, selectedId, onSelect) {
    var input = document.getElementById(inputId);
    var dropdown = document.getElementById(dropdownId);
    if (!input || !dropdown) return;

    input.addEventListener('input', function() {
      highlightIndex = -1;
      renderDropdown(input.value, dropdown, input, onSelect);
    });

    input.addEventListener('focus', function() {
      renderDropdown(input.value, dropdown, input, onSelect);
    });

    // Keyboard navigation
    input.addEventListener('keydown', function(e) {
      var items = dropdown.querySelectorAll('.location-dropdown-item');
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        highlightIndex = Math.min(highlightIndex + 1, items.length - 1);
        updateHighlight(items);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        highlightIndex = Math.max(highlightIndex - 1, 0);
        updateHighlight(items);
      } else if (e.key === 'Enter' && highlightIndex >= 0 && items[highlightIndex]) {
        e.preventDefault();
        items[highlightIndex].click();
      } else if (e.key === 'Escape') {
        dropdown.classList.remove('open');
      }
    });

    // Close on outside click
    document.addEventListener('click', function(e) {
      if (!input.contains(e.target) && !dropdown.contains(e.target)) {
        dropdown.classList.remove('open');
      }
    });
  }

  function updateHighlight(items) {
    items.forEach(function(item, i) {
      item.classList.toggle('highlighted', i === highlightIndex);
      if (i === highlightIndex) item.scrollIntoView({ block: 'nearest' });
    });
  }

  function renderDropdown(query, dropdown, input, onSelect) {
    var results = filterCities(query);
    dropdown.innerHTML = '';

    if (results.length === 0) {
      dropdown.innerHTML = '<div class="location-dropdown-empty">No cities found. Try a different search or region.</div>';
      dropdown.classList.add('open');
      return;
    }

    results.forEach(function(city) {
      var item = document.createElement('div');
      item.className = 'location-dropdown-item';

      // Highlight matching text
      var displayName = city.name;
      var q = query.trim();
      if (q.length > 0) {
        var regex = new RegExp('(' + q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'gi');
        displayName = city.name.replace(regex, '<mark>$1</mark>');
      }

      var indexLabel = 'COL: ' + city.data.cost_of_living_index;
      item.innerHTML =
        '<span class="location-dropdown-item-name">' + displayName + '</span>' +
        '<span class="location-dropdown-item-index">' + indexLabel + '</span>';

      item.addEventListener('click', function() {
        onSelect(city);
        input.value = '';
        dropdown.classList.remove('open');
        renderSelectedChip(city, input.id.replace('-location', '-location-selected'), onSelect);
      });

      dropdown.appendChild(item);
    });

    dropdown.classList.add('open');
    highlightIndex = -1;
  }

  function renderSelectedChip(city, containerId, onClear) {
    var container = document.getElementById(containerId);
    if (!container) return;
    container.innerHTML =
      '<div class="location-chip">' +
        '<span>' + city.name + ' (COL: ' + city.data.cost_of_living_index + ')</span>' +
        '<span class="location-chip-remove" title="Remove">&times;</span>' +
      '</div>';
    container.querySelector('.location-chip-remove').addEventListener('click', function() {
      container.innerHTML = '';
      onClear(null);
    });
  }

  // ========== REGION FILTERS ==========
  function bindFilters() {
    document.querySelectorAll('#location-filters [data-region]').forEach(function(btn) {
      btn.addEventListener('click', function() {
        activeRegion = btn.getAttribute('data-region');
        document.querySelectorAll('#location-filters [data-region]').forEach(function(b) {
          b.classList.toggle('active', b === btn);
        });
      });
    });
  }

  // ========== RESULTS ==========
  function renderResults() {
    var container = document.getElementById('location-results');
    if (!container) return;

    if (!currentCity && !retirementCity) {
      container.innerHTML = '<p style="text-align:center;color:var(--text-muted)">Select two cities to compare cost of living and see the impact on your FIRE timeline.</p>';
      return;
    }

    if (!currentCity || !retirementCity) {
      container.innerHTML = '<p style="text-align:center;color:var(--text-muted)">Select ' +
        (!currentCity ? 'your current location' : 'a retirement location') + ' to compare.</p>';
      return;
    }

    var c = currentCity.data;
    var r = retirementCity.data;

    var metrics = [
      { label: 'Cost of Living', current: c.cost_of_living_index, retirement: r.cost_of_living_index },
      { label: 'Rent', current: c.rent_index, retirement: r.rent_index },
      { label: 'Groceries', current: c.groceries_index, retirement: r.groceries_index },
      { label: 'Restaurants', current: c.restaurant_price_index, retirement: r.restaurant_price_index },
      { label: 'COL + Rent', current: c.cost_of_living_plus_rent_index, retirement: r.cost_of_living_plus_rent_index },
      { label: 'Purchasing Power', current: c.local_purchasing_power_index, retirement: r.local_purchasing_power_index }
    ];

    var html = '<div class="location-results-header">' +
      '<span class="location-results-city">' + currentCity.city + '</span>' +
      '<span style="color:var(--text-muted)">vs</span>' +
      '<span class="location-results-city">' + retirementCity.city + '</span>' +
    '</div>';

    metrics.forEach(function(m) {
      var diff = m.retirement - m.current;
      var pct = m.current > 0 ? ((m.retirement / m.current - 1) * 100) : 0;
      var cls = 'neutral';
      var arrow = '';
      // For purchasing power, higher is better (reversed logic)
      if (m.label === 'Purchasing Power') {
        if (pct > 2) { cls = 'cheaper'; arrow = '▲ '; }
        else if (pct < -2) { cls = 'pricier'; arrow = '▼ '; }
      } else {
        if (pct < -2) { cls = 'cheaper'; arrow = '▼ '; }
        else if (pct > 2) { cls = 'pricier'; arrow = '▲ '; }
      }

      var sign = pct >= 0 ? '+' : '';
      html += '<div class="location-comparison-metric">' +
        '<span class="location-metric-label">' + m.label + '</span>' +
        '<span class="location-metric-value ' + cls + '">' +
          arrow + sign + pct.toFixed(1) + '% (' + m.retirement.toFixed(1) + ' vs ' + m.current.toFixed(1) + ')' +
        '</span>' +
      '</div>';
    });

    // FIRE impact
    var colRatio = c.cost_of_living_index > 0 ? r.cost_of_living_index / c.cost_of_living_index : 1;
    var inputs = window.FireInputs ? window.FireInputs.getAll() : null;

    if (inputs && inputs.annualSpending > 0) {
      var adjustedSpending = inputs.annualSpending * colRatio;
      var currentFireNum = window.FireEngine.calculateFireNumber(
        inputs.annualSpending * inputs.retirementSpendingRate, inputs.safeWithdrawalRate);
      var newFireNum = window.FireEngine.calculateFireNumber(
        adjustedSpending * inputs.retirementSpendingRate, inputs.safeWithdrawalRate);
      var currentYears = window.FireEngine.calculateYearsToFire(
        inputs.netWorth, inputs.annualSavings, currentFireNum, inputs.annualReturn);
      var newYears = window.FireEngine.calculateYearsToFire(
        inputs.netWorth, inputs.annualSavings, newFireNum, inputs.annualReturn);

      var yearDiff = currentYears - newYears;
      var impactColor = yearDiff > 0.1 ? 'var(--accent-green)' : yearDiff < -0.1 ? 'var(--accent-red)' : 'var(--text-primary)';
      var impactText = Math.abs(yearDiff) < 0.1 ? 'No significant change' :
        (yearDiff > 0 ? 'Retire ' + fmtYears(Math.abs(yearDiff)) + ' earlier' : 'Retire ' + fmtYears(Math.abs(yearDiff)) + ' later');

      html += '<div class="location-fire-impact">' +
        '<div class="location-fire-impact-value" style="color:' + impactColor + '">' + impactText + '</div>' +
        '<div class="location-fire-impact-label">' +
          'FIRE number changes from ' + fmtCurrency(currentFireNum) + ' to ' + fmtCurrency(newFireNum) +
        '</div>' +
      '</div>';
    }

    container.innerHTML = html;

    // Track for globetrotter badge
    try {
      var compared = JSON.parse(localStorage.getItem('fire-locations-compared') || '[]');
      if (compared.indexOf(retirementCity.name) === -1) {
        compared.push(retirementCity.name);
        localStorage.setItem('fire-locations-compared', JSON.stringify(compared));
      }
    } catch (e) {}
  }

  function fmtCurrency(n) {
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3).toLocaleString() + 'k';
    return '$' + Math.round(n).toLocaleString();
  }

  function fmtYears(y) {
    if (y === Infinity || isNaN(y)) return '--';
    var yrs = Math.floor(y);
    var mos = Math.round((y - yrs) * 12);
    if (mos === 12) { yrs++; mos = 0; }
    if (yrs === 0) return mos + ' month' + (mos !== 1 ? 's' : '');
    if (mos === 0) return yrs + ' year' + (yrs !== 1 ? 's' : '');
    return yrs + 'y ' + mos + 'm';
  }

  window.FireLocation = {
    init: init
  };
})();
