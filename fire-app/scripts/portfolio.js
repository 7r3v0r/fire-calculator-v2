/**
 * FirePortfolio - Investment portfolio tracking with live Finnhub market data
 * Holdings CRUD with date-based share balances, daily candle history, localStorage persistence
 */
(function() {
  var STORAGE_KEY = 'fire-portfolio';
  var API_KEY_STORAGE = 'fire-portfolio-api-key-enc';
  var HISTORY_KEY = 'fire-portfolio-history';
  var SNAPSHOTS_KEY = 'fire-portfolio-snapshots';
  var EDIT_LOG_KEY = 'fire-portfolio-edit-log';
  var LAST_REFRESH_KEY = 'fire-portfolio-last-refresh';
  var FINNHUB_BASE = 'https://finnhub.io/api/v1/quote';
  var FINNHUB_CANDLE_BASE = 'https://finnhub.io/api/v1/stock/candle';
  var REFRESH_DELAY_MS = 1000;
  var holdings = [];
  var changeCallbacks = [];
  var refreshing = false;
  var cachedApiKey = null;

  function generateId() {
    return 'h_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6);
  }

  // ========== PERSISTENCE ==========

  function load() {
    try {
      var saved = localStorage.getItem(STORAGE_KEY);
      if (saved) holdings = JSON.parse(saved);
      // Migration: convert old format (shares/costBasis) to new (balances)
      holdings.forEach(function(h) {
        if (!h.balances) {
          h.balances = [];
          if (h.shares && h.shares > 0) {
            h.balances.push({ date: new Date().toISOString().split('T')[0], shares: h.shares });
          }
          delete h.shares;
          delete h.costBasis;
        }
      });
    } catch (e) { holdings = []; }
  }

  function save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(holdings)); } catch (e) {}
  }

  // ========== HISTORY, SNAPSHOTS & EDIT LOG ==========

  function loadHistory() {
    try {
      var saved = localStorage.getItem(HISTORY_KEY);
      return saved ? JSON.parse(saved) : {};
    } catch (e) { return {}; }
  }

  function saveHistory(history) {
    try { localStorage.setItem(HISTORY_KEY, JSON.stringify(history)); } catch (e) {}
  }

  function appendPriceToHistory(ticker, date, close, source) {
    var history = loadHistory();
    if (!history[ticker]) history[ticker] = [];
    var dateStr = date.toISOString().split('T')[0];
    var found = false;
    for (var i = 0; i < history[ticker].length; i++) {
      if (history[ticker][i].date === dateStr) {
        history[ticker][i].close = close;
        history[ticker][i].source = source;
        found = true;
        break;
      }
    }
    if (!found) {
      history[ticker].push({ date: dateStr, close: close, source: source });
    }
    history[ticker].sort(function(a, b) { return a.date.localeCompare(b.date); });
    saveHistory(history);
  }

  function mergeCandles(ticker, candles) {
    var history = loadHistory();
    if (!history[ticker]) history[ticker] = [];
    var dateMap = {};
    for (var i = 0; i < history[ticker].length; i++) {
      dateMap[history[ticker][i].date] = i;
    }
    for (var j = 0; j < candles.length; j++) {
      var dateStr = candles[j].date;
      var entry = { date: dateStr, close: candles[j].close, source: 'candle' };
      if (dateMap[dateStr] !== undefined) {
        history[ticker][dateMap[dateStr]] = entry;
      } else {
        history[ticker].push(entry);
      }
    }
    history[ticker].sort(function(a, b) { return a.date.localeCompare(b.date); });
    saveHistory(history);
  }

  function loadSnapshots() {
    try {
      var saved = localStorage.getItem(SNAPSHOTS_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch (e) { return []; }
  }

  function saveSnapshot(trigger) {
    var snapshots = loadSnapshots();
    var snap = {
      date: new Date().toISOString(),
      trigger: trigger,
      holdings: holdings.map(function(h) {
        return {
          ticker: h.ticker,
          currentShares: getCurrentShares(h),
          currentPrice: h.currentPrice
        };
      }),
      totalValue: getTotal()
    };
    snapshots.push(snap);
    try { localStorage.setItem(SNAPSHOTS_KEY, JSON.stringify(snapshots)); } catch (e) {}
  }

  function loadEditLog() {
    try {
      var saved = localStorage.getItem(EDIT_LOG_KEY);
      return saved ? JSON.parse(saved) : [];
    } catch (e) { return []; }
  }

  function logEdit(holdingId, ticker, field, oldValue, newValue) {
    var log = loadEditLog();
    log.push({
      date: new Date().toISOString(),
      holdingId: holdingId,
      ticker: ticker,
      field: field,
      oldValue: oldValue,
      newValue: newValue
    });
    try { localStorage.setItem(EDIT_LOG_KEY, JSON.stringify(log)); } catch (e) {}
  }

  function saveLastRefreshTime() {
    var now = new Date().toISOString();
    try { localStorage.setItem(LAST_REFRESH_KEY, now); } catch (e) {}
    updateLastRefreshDisplay(now);
  }

  function formatFriendlyDate(isoStr) {
    if (!isoStr) return 'Never';
    var d = new Date(isoStr);
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) +
      ' at ' + d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
  }

  function updateLastRefreshDisplay(isoStr) {
    var el = document.getElementById('last-refresh-time');
    if (el) el.textContent = formatFriendlyDate(isoStr || localStorage.getItem(LAST_REFRESH_KEY));
  }

  // ========== ENCRYPTED API KEY STORAGE (AES-GCM + PBKDF2) ==========

  function arrayBufToBase64(buf) {
    var bytes = new Uint8Array(buf);
    var binary = '';
    for (var i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
    return btoa(binary);
  }

  function base64ToArrayBuf(b64) {
    var binary = atob(b64);
    var bytes = new Uint8Array(binary.length);
    for (var i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes.buffer;
  }

  function deriveKey(passphrase, salt) {
    var enc = new TextEncoder();
    return crypto.subtle.importKey('raw', enc.encode(passphrase), 'PBKDF2', false, ['deriveKey'])
      .then(function(keyMaterial) {
        return crypto.subtle.deriveKey(
          { name: 'PBKDF2', salt: salt, iterations: 100000, hash: 'SHA-256' },
          keyMaterial,
          { name: 'AES-GCM', length: 256 },
          false,
          ['encrypt', 'decrypt']
        );
      });
  }

  function encryptApiKey(apiKey, passphrase) {
    var salt = crypto.getRandomValues(new Uint8Array(16));
    var iv = crypto.getRandomValues(new Uint8Array(12));
    var enc = new TextEncoder();
    return deriveKey(passphrase, salt)
      .then(function(key) {
        return crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, key, enc.encode(apiKey));
      })
      .then(function(encrypted) {
        var payload = {
          salt: arrayBufToBase64(salt),
          iv: arrayBufToBase64(iv),
          data: arrayBufToBase64(encrypted)
        };
        localStorage.setItem(API_KEY_STORAGE, JSON.stringify(payload));
        cachedApiKey = apiKey;
        return true;
      });
  }

  function decryptApiKey(passphrase) {
    try {
      var stored = localStorage.getItem(API_KEY_STORAGE);
      if (!stored) return Promise.reject(new Error('No API key stored'));
      var payload = JSON.parse(stored);
      var salt = new Uint8Array(base64ToArrayBuf(payload.salt));
      var iv = new Uint8Array(base64ToArrayBuf(payload.iv));
      var data = base64ToArrayBuf(payload.data);
      return deriveKey(passphrase, salt)
        .then(function(key) {
          return crypto.subtle.decrypt({ name: 'AES-GCM', iv: iv }, key, data);
        })
        .then(function(decrypted) {
          var apiKey = new TextDecoder().decode(decrypted);
          cachedApiKey = apiKey;
          return apiKey;
        });
    } catch (e) {
      return Promise.reject(e);
    }
  }

  function hasStoredApiKey() {
    return localStorage.getItem(API_KEY_STORAGE) !== null;
  }

  function clearApiKey() {
    localStorage.removeItem(API_KEY_STORAGE);
    cachedApiKey = null;
  }

  function setApiKey(apiKey, passphrase) {
    return encryptApiKey(apiKey, passphrase);
  }

  function promptForPassphrase(action) {
    return new Promise(function(resolve, reject) {
      var overlay = document.getElementById('passphrase-overlay');
      var input = document.getElementById('passphrase-input');
      var confirmBtn = document.getElementById('passphrase-confirm');
      var cancelBtn = document.getElementById('passphrase-cancel');
      var title = document.getElementById('passphrase-title');
      var errorEl = document.getElementById('passphrase-error');
      if (!overlay || !input) { reject(new Error('Passphrase UI not found')); return; }

      title.textContent = action === 'save' ? 'Set Passphrase' : 'Enter Passphrase';
      input.value = '';
      if (errorEl) { errorEl.textContent = ''; errorEl.style.display = 'none'; }
      overlay.style.display = 'flex';
      input.focus();

      function cleanup() {
        overlay.style.display = 'none';
        confirmBtn.removeEventListener('click', onConfirm);
        cancelBtn.removeEventListener('click', onCancel);
        input.removeEventListener('keydown', onKeydown);
      }

      function onConfirm() {
        var val = input.value;
        if (!val) {
          if (errorEl) { errorEl.textContent = 'Passphrase cannot be empty'; errorEl.style.display = 'block'; }
          return;
        }
        cleanup();
        resolve(val);
      }

      function onCancel() { cleanup(); reject(new Error('Cancelled')); }
      function onKeydown(e) { if (e.key === 'Enter') onConfirm(); if (e.key === 'Escape') onCancel(); }

      confirmBtn.addEventListener('click', onConfirm);
      cancelBtn.addEventListener('click', onCancel);
      input.addEventListener('keydown', onKeydown);
    });
  }

  // ========== FORMATTING ==========

  function formatCurrency(val) {
    if (val === null || val === undefined || isNaN(val)) return '—';
    return '$' + val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function formatShares(val) {
    if (!val) return '0';
    // Show up to 4 decimal places, trim trailing zeros
    var str = val.toFixed(4).replace(/\.?0+$/, '');
    return str;
  }

  // ========== COMPUTED VALUES ==========

  function getCurrentShares(holding) {
    if (!holding.balances || holding.balances.length === 0) return 0;
    return holding.balances[holding.balances.length - 1].shares;
  }

  function computeMarketValue(holding) {
    if (holding.currentPrice === null || holding.currentPrice === undefined) return null;
    return getCurrentShares(holding) * holding.currentPrice;
  }

  // ========== HOLDINGS CRUD ==========

  function addHolding(ticker) {
    var h = {
      id: generateId(),
      ticker: (ticker || '').toUpperCase().trim(),
      balances: [],
      currentPrice: null,
      lastUpdated: null
    };
    holdings.push(h);
    save();
    renderHoldings();
    notifyChange();
    return h;
  }

  function removeHolding(id) {
    holdings = holdings.filter(function(h) { return h.id !== id; });
    save();
    renderHoldings();
    notifyChange();
  }

  function updateHolding(id, field, value) {
    for (var i = 0; i < holdings.length; i++) {
      if (holdings[i].id === id) {
        if (field === 'ticker') {
          var oldValue = holdings[i].ticker;
          var newValue = (value || '').toUpperCase().trim();
          if (oldValue !== newValue) {
            logEdit(id, newValue, field, oldValue, newValue);
          }
          holdings[i].ticker = newValue;
          holdings[i].currentPrice = null;
          holdings[i].lastUpdated = null;
        }
        break;
      }
    }
    save();
    renderSummary();
    notifyChange();
  }

  function addBalance(holdingId, dateStr, shares) {
    for (var i = 0; i < holdings.length; i++) {
      if (holdings[i].id === holdingId) {
        // Check for duplicate date
        var existing = holdings[i].balances.filter(function(b) { return b.date === dateStr; });
        if (existing.length > 0) {
          // Update existing balance for this date
          logEdit(holdingId, holdings[i].ticker, 'balance', existing[0].shares, shares);
          existing[0].shares = shares;
        } else {
          logEdit(holdingId, holdings[i].ticker, 'balance-add', null, { date: dateStr, shares: shares });
          holdings[i].balances.push({ date: dateStr, shares: shares });
        }
        // Sort by date ascending
        holdings[i].balances.sort(function(a, b) { return a.date.localeCompare(b.date); });
        break;
      }
    }
    save();
    renderHoldings();
    notifyChange();
  }

  function removeBalance(holdingId, dateStr) {
    for (var i = 0; i < holdings.length; i++) {
      if (holdings[i].id === holdingId) {
        var removed = holdings[i].balances.filter(function(b) { return b.date === dateStr; });
        if (removed.length > 0) {
          logEdit(holdingId, holdings[i].ticker, 'balance-remove', { date: dateStr, shares: removed[0].shares }, null);
        }
        holdings[i].balances = holdings[i].balances.filter(function(b) { return b.date !== dateStr; });
        break;
      }
    }
    save();
    renderHoldings();
    notifyChange();
  }

  function getHoldings() {
    return holdings.map(function(h) {
      return {
        id: h.id,
        ticker: h.ticker,
        balances: h.balances.slice(),
        currentShares: getCurrentShares(h),
        currentPrice: h.currentPrice,
        lastUpdated: h.lastUpdated,
        marketValue: computeMarketValue(h)
      };
    });
  }

  function getTotal() {
    var total = 0;
    for (var i = 0; i < holdings.length; i++) {
      var mv = computeMarketValue(holdings[i]);
      if (mv !== null) total += mv;
    }
    return total;
  }

  // ========== FINNHUB API ==========

  function fetchQuote(ticker, apiKey) {
    return new Promise(function(resolve, reject) {
      var url = FINNHUB_BASE + '?symbol=' + encodeURIComponent(ticker) + '&token=' + encodeURIComponent(apiKey);
      fetch(url)
        .then(function(res) {
          if (!res.ok) throw new Error('HTTP ' + res.status);
          return res.json();
        })
        .then(function(data) {
          if (data.c && data.c > 0) {
            resolve({ price: data.c, ticker: ticker });
          } else {
            reject(new Error('No price data for ' + ticker));
          }
        })
        .catch(function(err) { reject(err); });
    });
  }

  function fetchCandles(ticker, apiKey, days, resolution) {
    var now = Math.floor(Date.now() / 1000);
    var from = now - (days * 24 * 60 * 60);
    var url = FINNHUB_CANDLE_BASE +
      '?symbol=' + encodeURIComponent(ticker) +
      '&resolution=' + (resolution || 'D') +
      '&from=' + from +
      '&to=' + now +
      '&token=' + encodeURIComponent(apiKey);
    return new Promise(function(resolve, reject) {
      fetch(url)
        .then(function(res) {
          if (!res.ok) throw new Error('HTTP ' + res.status);
          return res.json();
        })
        .then(function(data) {
          if (data.s !== 'ok' || !data.c || !data.t) {
            resolve([]);
            return;
          }
          var candles = [];
          for (var i = 0; i < data.t.length; i++) {
            var d = new Date(data.t[i] * 1000);
            candles.push({
              date: d.toISOString().split('T')[0],
              close: data.c[i]
            });
          }
          resolve(candles);
        })
        .catch(function() { resolve([]); });
    });
  }

  function delay(ms) {
    return new Promise(function(resolve) { setTimeout(resolve, ms); });
  }

  function ensureApiKey() {
    if (cachedApiKey) return Promise.resolve(cachedApiKey);
    if (hasStoredApiKey()) {
      return promptForPassphrase('unlock')
        .then(function(passphrase) { return decryptApiKey(passphrase); })
        .catch(function(err) {
          if (err.message === 'Cancelled') throw err;
          setRefreshStatus('error-passphrase');
          throw new Error('Wrong passphrase or corrupted key');
        });
    }
    return Promise.reject(new Error('No API key configured'));
  }

  function refreshPrices() {
    if (refreshing) return Promise.resolve();

    var tickersToFetch = holdings.filter(function(h) { return h.ticker.length > 0; });
    if (tickersToFetch.length === 0) return Promise.resolve();

    return ensureApiKey().then(function(apiKey) {
      refreshing = true;
      var totalSteps = tickersToFetch.length * 2; // quote + candles per ticker
      var completedSteps = 0;
      setRefreshStatus('loading-detail', completedSteps, totalSteps);
      clearAllErrors();

      var chain = Promise.resolve();
      var successCount = 0;
      var errorCount = 0;

      tickersToFetch.forEach(function(holding) {
        chain = chain.then(function() {
          // Step 1: Fetch live quote
          return fetchQuote(holding.ticker, apiKey)
            .then(function(result) {
              holding.currentPrice = result.price;
              holding.lastUpdated = new Date().toISOString();
              successCount++;
              renderHoldingRow(holding);
              appendPriceToHistory(holding.ticker, new Date(), result.price, 'refresh');
            })
            .catch(function() {
              errorCount++;
              showRowError(holding.id, 'Could not fetch price');
            });
        }).then(function() {
          completedSteps++;
          setRefreshStatus('loading-detail', completedSteps, totalSteps);
          return delay(REFRESH_DELAY_MS);
        }).then(function() {
          // Step 2: Fetch daily candles (364 days)
          return fetchCandles(holding.ticker, apiKey, 364, 'D')
            .then(function(candles) {
              if (candles.length > 0) {
                mergeCandles(holding.ticker, candles);
              }
            });
        }).then(function() {
          completedSteps++;
          setRefreshStatus('loading-detail', completedSteps, totalSteps);
          return delay(REFRESH_DELAY_MS);
        });
      });

      return chain.then(function() {
        refreshing = false;
        save();
        saveSnapshot('refresh');
        saveLastRefreshTime();
        renderSummary();
        notifyChange();

        // Show history summary
        var history = loadHistory();
        var totalPoints = 0;
        for (var t in history) {
          if (history.hasOwnProperty(t)) totalPoints += history[t].length;
        }

        if (errorCount > 0 && successCount > 0) {
          setRefreshStatus('partial', successCount, errorCount);
        } else if (errorCount > 0) {
          setRefreshStatus('error');
        } else {
          setRefreshStatus('success', totalPoints);
        }
      });
    }).catch(function(err) {
      refreshing = false;
      if (err.message !== 'Cancelled') {
        setRefreshStatus('error');
      }
    });
  }

  // ========== CHANGE CALLBACKS ==========

  function onChange(cb) { changeCallbacks.push(cb); }

  function notifyChange() {
    var total = getTotal();
    changeCallbacks.forEach(function(cb) {
      try { cb(total, getHoldings()); } catch (e) { console.error(e); }
    });
  }

  // ========== DOM RENDERING ==========

  function renderHoldings() {
    var list = document.getElementById('holdings-list');
    var empty = document.getElementById('holdings-empty');
    if (!list) return;

    list.innerHTML = '';

    if (holdings.length === 0) {
      if (empty) empty.style.display = 'block';
      renderSummary();
      return;
    }

    if (empty) empty.style.display = 'none';

    // Header row
    var header = document.createElement('div');
    header.className = 'holding-row holding-header';
    header.innerHTML =
      '<span class="holding-col holding-col-expand"></span>' +
      '<span class="holding-col holding-col-ticker">Ticker</span>' +
      '<span class="holding-col holding-col-shares">Shares</span>' +
      '<span class="holding-col holding-col-price">Price</span>' +
      '<span class="holding-col holding-col-value">Value</span>' +
      '<span class="holding-col holding-col-action"></span>';
    list.appendChild(header);

    holdings.forEach(function(h) {
      var wrapper = document.createElement('div');
      wrapper.className = 'holding-wrapper';
      wrapper.setAttribute('data-id', h.id);
      wrapper.appendChild(createHoldingRow(h));
      wrapper.appendChild(createBalancePanel(h));
      list.appendChild(wrapper);
    });

    renderSummary();
  }

  function createHoldingRow(h) {
    var row = document.createElement('div');
    row.className = 'holding-row';
    row.setAttribute('data-id', h.id);

    var shares = getCurrentShares(h);
    var mv = computeMarketValue(h);

    row.innerHTML =
      '<div class="holding-col holding-col-expand">' +
        '<button class="btn-expand-holding" title="Show balance history">▶</button>' +
      '</div>' +
      '<div class="holding-col holding-col-ticker">' +
        '<input type="text" class="input-field holding-input" value="' + escapeAttr(h.ticker) + '" placeholder="AAPL" data-field="ticker" maxlength="10">' +
      '</div>' +
      '<div class="holding-col holding-col-shares">' +
        '<span class="holding-shares">' + formatShares(shares) + '</span>' +
      '</div>' +
      '<div class="holding-col holding-col-price">' +
        '<span class="holding-price">' + (h.currentPrice !== null ? formatCurrency(h.currentPrice) : '—') + '</span>' +
        '<span class="holding-error" style="display:none;"></span>' +
      '</div>' +
      '<div class="holding-col holding-col-value">' +
        '<span class="holding-value">' + (mv !== null ? formatCurrency(mv) : '—') + '</span>' +
      '</div>' +
      '<div class="holding-col holding-col-action">' +
        '<button class="btn-remove-holding" title="Remove holding">&times;</button>' +
      '</div>';

    // Bind ticker input
    var tickerInput = row.querySelector('.holding-input[data-field="ticker"]');
    if (tickerInput) {
      tickerInput.addEventListener('input', function() {
        var pos = tickerInput.selectionStart;
        tickerInput.value = tickerInput.value.toUpperCase();
        tickerInput.setSelectionRange(pos, pos);
        updateHolding(h.id, 'ticker', tickerInput.value);
      });
    }

    // Bind expand button
    var expandBtn = row.querySelector('.btn-expand-holding');
    if (expandBtn) {
      expandBtn.addEventListener('click', function() {
        var wrapper = row.closest('.holding-wrapper');
        var panel = wrapper ? wrapper.querySelector('.balance-panel') : null;
        if (panel) {
          var isOpen = panel.style.display === 'block';
          panel.style.display = isOpen ? 'none' : 'block';
          expandBtn.textContent = isOpen ? '▶' : '▼';
          expandBtn.classList.toggle('expanded', !isOpen);
        }
      });
    }

    // Bind remove button
    var removeBtn = row.querySelector('.btn-remove-holding');
    if (removeBtn) {
      removeBtn.addEventListener('click', function() {
        removeHolding(h.id);
      });
    }

    return row;
  }

  function createBalancePanel(h) {
    var panel = document.createElement('div');
    panel.className = 'balance-panel';
    panel.style.display = 'none';

    var html = '<div class="balance-table">';

    // Header
    html += '<div class="balance-row balance-header">' +
      '<span class="balance-col balance-col-date">Date</span>' +
      '<span class="balance-col balance-col-shares">Shares</span>' +
      '<span class="balance-col balance-col-action"></span>' +
    '</div>';

    // Balance entries
    if (h.balances.length === 0) {
      html += '<div class="balance-empty">No balance entries yet — add one below.</div>';
    } else {
      h.balances.forEach(function(b) {
        html += '<div class="balance-row" data-date="' + escapeAttr(b.date) + '">' +
          '<span class="balance-col balance-col-date">' + formatBalanceDate(b.date) + '</span>' +
          '<span class="balance-col balance-col-shares">' + formatShares(b.shares) + '</span>' +
          '<span class="balance-col balance-col-action">' +
            '<button class="btn-remove-balance" title="Remove this balance entry">&times;</button>' +
          '</span>' +
        '</div>';
      });
    }

    // Add new balance row
    html += '<div class="balance-add-row">' +
      '<input type="date" class="input-field balance-date-input" value="' + new Date().toISOString().split('T')[0] + '">' +
      '<input type="number" class="input-field balance-shares-input" placeholder="Shares" min="0" step="0.0001">' +
      '<button class="btn-add-balance" title="Add balance entry">+ Add</button>' +
    '</div>';

    html += '</div>';
    panel.innerHTML = html;

    // Bind remove balance buttons
    panel.querySelectorAll('.btn-remove-balance').forEach(function(btn) {
      btn.addEventListener('click', function() {
        var row = btn.closest('.balance-row');
        var dateStr = row ? row.getAttribute('data-date') : null;
        if (dateStr) removeBalance(h.id, dateStr);
      });
    });

    // Bind add balance button
    var addBtn = panel.querySelector('.btn-add-balance');
    var dateInput = panel.querySelector('.balance-date-input');
    var sharesInput = panel.querySelector('.balance-shares-input');
    if (addBtn && dateInput && sharesInput) {
      addBtn.addEventListener('click', function() {
        var dateVal = dateInput.value;
        var sharesVal = parseFloat(sharesInput.value);
        if (!dateVal || isNaN(sharesVal) || sharesVal < 0) return;
        addBalance(h.id, dateVal, sharesVal);
      });
    }

    return panel;
  }

  function formatBalanceDate(dateStr) {
    var d = new Date(dateStr + 'T00:00:00');
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  }

  function renderHoldingRow(h) {
    var row = document.querySelector('.holding-row[data-id="' + h.id + '"]');
    if (!row) return;

    var shares = getCurrentShares(h);
    var mv = computeMarketValue(h);

    var sharesEl = row.querySelector('.holding-shares');
    var priceEl = row.querySelector('.holding-price');
    var valueEl = row.querySelector('.holding-value');
    var errorEl = row.querySelector('.holding-error');

    if (sharesEl) sharesEl.textContent = formatShares(shares);
    if (priceEl) priceEl.textContent = h.currentPrice !== null ? formatCurrency(h.currentPrice) : '—';
    if (valueEl) valueEl.textContent = mv !== null ? formatCurrency(mv) : '—';
    if (errorEl) errorEl.style.display = 'none';
  }

  function renderSummary() {
    var totalValueEl = document.getElementById('portfolio-total-value');
    var holdingsCountEl = document.getElementById('portfolio-holdings-count');

    var totalValue = getTotal();
    var hasPrices = holdings.some(function(h) { return h.currentPrice !== null; });

    if (totalValueEl) totalValueEl.textContent = hasPrices ? formatCurrency(totalValue) : '—';
    if (holdingsCountEl) holdingsCountEl.textContent = holdings.length;
  }

  function showRowError(id, msg) {
    var row = document.querySelector('.holding-row[data-id="' + id + '"]');
    if (!row) return;
    var errorEl = row.querySelector('.holding-error');
    var priceEl = row.querySelector('.holding-price');
    if (errorEl) { errorEl.textContent = msg; errorEl.style.display = 'inline'; }
    if (priceEl) priceEl.textContent = '';
  }

  function clearAllErrors() {
    var errors = document.querySelectorAll('.holding-error');
    errors.forEach(function(el) { el.style.display = 'none'; });
  }

  function setRefreshStatus(status, a, b) {
    var statusEl = document.getElementById('refresh-status');
    if (!statusEl) return;

    var messages = {
      'loading': ['Refreshing prices & history...', 'loading'],
      'loading-detail': ['Refreshing... ' + a + ' / ' + b + ' steps', 'loading'],
      'success': ['Prices & history updated — ' + a + ' data points stored', 'success'],
      'partial': [a + ' updated, ' + b + ' failed', 'partial'],
      'error': ['Failed — check your API key and passphrase', 'error'],
      'error-passphrase': ['Wrong passphrase — try again', 'error'],
      'key-saved': ['API key encrypted and saved', 'success'],
      'key-cleared': ['API key removed', 'loading']
    };
    var msg = messages[status];
    if (msg) {
      statusEl.textContent = msg[0];
      statusEl.className = 'refresh-status ' + msg[1];
    } else {
      statusEl.textContent = '';
      statusEl.className = 'refresh-status';
    }
  }

  function escapeAttr(str) {
    return String(str).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  // ========== INITIALIZATION ==========

  function updateKeyStatus() {
    var statusEl = document.getElementById('api-key-status');
    if (!statusEl) return;
    if (hasStoredApiKey()) {
      statusEl.textContent = cachedApiKey ? 'Key saved & unlocked' : 'Key saved (locked)';
      statusEl.className = 'api-key-status ' + (cachedApiKey ? 'unlocked' : 'locked');
    } else {
      statusEl.textContent = 'No API key saved';
      statusEl.className = 'api-key-status none';
    }
  }

  function init() {
    load();

    // Bind "Add Holding" button
    var addBtn = document.getElementById('btn-add-holding');
    if (addBtn) {
      addBtn.addEventListener('click', function() {
        addHolding('');
      });
    }

    // Bind "Refresh Prices" button
    var refreshBtn = document.getElementById('btn-refresh-prices');
    if (refreshBtn) {
      refreshBtn.addEventListener('click', function() {
        refreshPrices();
      });
    }

    // Bind "Save API Key" button
    var saveKeyBtn = document.getElementById('btn-save-api-key');
    if (saveKeyBtn) {
      saveKeyBtn.addEventListener('click', function() {
        var apiKeyInput = document.getElementById('input-portfolio-api-key');
        var apiKey = apiKeyInput ? apiKeyInput.value.trim() : '';
        if (!apiKey) {
          setRefreshStatus('error');
          return;
        }
        promptForPassphrase('save').then(function(passphrase) {
          return encryptApiKey(apiKey, passphrase);
        }).then(function() {
          apiKeyInput.value = '';
          updateKeyStatus();
          setRefreshStatus('key-saved');
        }).catch(function() {});
      });
    }

    // Bind "Clear API Key" button
    var clearKeyBtn = document.getElementById('btn-clear-api-key');
    if (clearKeyBtn) {
      clearKeyBtn.addEventListener('click', function() {
        clearApiKey();
        updateKeyStatus();
        setRefreshStatus('key-cleared');
      });
    }

    // Bind theme toggle
    var themeBtn = document.getElementById('portfolio-theme-toggle');
    if (themeBtn) {
      themeBtn.addEventListener('click', function() {
        var current = document.documentElement.getAttribute('data-theme');
        document.documentElement.setAttribute('data-theme', current === 'dark' ? 'light' : 'dark');
        themeBtn.textContent = current === 'dark' ? '🌙' : '☀️';
      });
    }

    renderHoldings();
    updateKeyStatus();
    updateLastRefreshDisplay();
  }

  // ========== PUBLIC API ==========

  window.FirePortfolio = {
    init: init,
    addHolding: addHolding,
    removeHolding: removeHolding,
    addBalance: addBalance,
    removeBalance: removeBalance,
    getHoldings: getHoldings,
    getTotal: getTotal,
    refreshPrices: refreshPrices,
    setApiKey: setApiKey,
    onChange: onChange,
    getHistory: function(ticker) {
      var history = loadHistory();
      return ticker ? (history[ticker] || []) : history;
    },
    getSnapshots: loadSnapshots,
    getEditLog: loadEditLog
  };
})();
