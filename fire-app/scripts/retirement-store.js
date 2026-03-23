/**
 * RetirementStore - Central state management for the Retirement Builder module.
 *
 * Pure state container with pub/sub notifications. No DOM manipulation,
 * no localStorage — those concerns live in other modules.
 *
 * Exposed as window.RetirementStore (IIFE, keeps state private).
 *
 * Usage:
 *   RetirementStore.get('currentAge');            // 30
 *   RetirementStore.set('currentAge', 35);        // updates + notifies
 *   RetirementStore.computed.savingsRate();        // derived value
 *   var unsub = RetirementStore.subscribe(fn);     // listen for changes
 *   unsub();                                       // stop listening
 */
window.RetirementStore = (function () {
  'use strict';

  // ---------------------------------------------------------------------------
  // Default state — used on first load and for reset().
  // Values here are hardcoded fallbacks; init() will try to load from
  // data/retirement-constants.json and merge on top of these.
  // ---------------------------------------------------------------------------
  var DEFAULTS = {
    // Personal
    currentAge: 30,
    lifeExpectancy: 90,

    // Income & Savings
    annualIncome: 85000,
    monthlySavings: 2500,
    salaryGrowthRate: 0.03,

    // Assets
    cashEmergency: 15000,
    balance401k: 65000,
    balanceTraditionalIRA: 0,
    balanceRothIRA: 22000,
    balanceHSA: 5000,
    balanceTaxable: 18000,
    employerMatchPct: 0.04,

    // Expenses & Lifestyle
    annualExpensesRetirement: 50000,
    fireType: 'regular',       // lean | regular | fat | barista | coast
    partTimeIncome: 20000,
    housingType: 'own',        // own | rent
    monthlyHousingCost: 1800,
    mortgagePayoffAge: 52,
    dependentCount: 0,
    dependentMonthlyCost: 500,
    dependentDropoffAge: 22,

    // Assumptions
    expectedReturn: 0.07,
    inflationRate: 0.03,
    safeWithdrawalRate: 0.04,
    includeSocialSecurity: false,
    ssClaimingAge: 67,
    ssMonthlyBenefit: 2200,

    // Location
    selectedLocation: null,
    comparisonLocation: null,

    // Spending phases
    spendingPhases: [
      { label: 'Go-Go',   startAge: null, endAge: 72, multiplier: 1.0 },
      { label: 'Slow-Go', startAge: 72,   endAge: 82, multiplier: 0.8 },
      { label: 'No-Go',   startAge: 82,   endAge: null, multiplier: 0.6 }
    ]
  };

  // ---------------------------------------------------------------------------
  // Private mutable state — deep-cloned from DEFAULTS so mutations are safe.
  // ---------------------------------------------------------------------------
  var state = deepClone(DEFAULTS);

  // ---------------------------------------------------------------------------
  // Subscriber list
  // ---------------------------------------------------------------------------
  var listeners = [];

  // ---------------------------------------------------------------------------
  // Internal helpers
  // ---------------------------------------------------------------------------

  /**
   * Deep-clone a plain object / array (JSON-safe values only).
   * @param {*} obj
   * @returns {*}
   */
  function deepClone(obj) {
    if (obj === null || typeof obj !== 'object') return obj;
    return JSON.parse(JSON.stringify(obj));
  }

  /**
   * Notify all subscribers of a state change.
   * @param {string} key   - The field that changed (or 'batch' | 'load' | 'reset')
   * @param {*}      value - The new value (or updates object / null)
   */
  function notify(key, value) {
    var snapshot = deepClone(state);
    for (var i = 0; i < listeners.length; i++) {
      try {
        listeners[i](key, value, snapshot);
      } catch (err) {
        console.error('[RetirementStore] Listener error:', err);
      }
    }
  }

  /**
   * Validate that a key exists in the default state shape.
   * @param {string} key
   * @returns {boolean}
   */
  function isValidKey(key) {
    return DEFAULTS.hasOwnProperty(key);
  }

  /**
   * Merge values from retirement-constants.json defaults into DEFAULTS.
   * Maps the JSON's field names to our state shape where they differ.
   * @param {Object} constants - Parsed retirement-constants.json
   */
  function applyConstantsToDefaults(constants) {
    if (!constants || typeof constants !== 'object') return;

    var d = constants.defaults;
    if (d && typeof d === 'object') {
      // Direct mappings (same key)
      var directKeys = [
        'currentAge', 'lifeExpectancy',
        'annualIncome', 'monthlySavings', 'salaryGrowthRate',
        'partTimeIncome', 'monthlyHousingCost', 'mortgagePayoffAge',
        'dependentCount', 'dependentMonthlyCost', 'dependentDropoffAge'
      ];
      for (var i = 0; i < directKeys.length; i++) {
        var k = directKeys[i];
        if (d.hasOwnProperty(k) && d[k] !== undefined) {
          DEFAULTS[k] = d[k];
        }
      }

      // Renamed mappings
      if (d.annualExpenses !== undefined) DEFAULTS.annualExpensesRetirement = d.annualExpenses;
      if (d.annualReturn !== undefined)   DEFAULTS.expectedReturn = d.annualReturn;
      if (d.inflation !== undefined)      DEFAULTS.inflationRate = d.inflation;
      if (d.safeWithdrawalRate !== undefined) DEFAULTS.safeWithdrawalRate = d.safeWithdrawalRate;
    }

    // Spending phases
    if (Array.isArray(constants.spendingPhases)) {
      DEFAULTS.spendingPhases = constants.spendingPhases.map(function (phase) {
        return {
          label: phase.label || '',
          startAge: phase.defaultStartAge === 'retirement' ? null : (phase.defaultStartAge || null),
          endAge: phase.defaultEndAge === 'lifeExpectancy' ? null : (phase.defaultEndAge || null),
          multiplier: typeof phase.multiplier === 'number' ? phase.multiplier : 1.0
        };
      });
    }
  }

  // ---------------------------------------------------------------------------
  // Public API
  // ---------------------------------------------------------------------------
  var store = {
    /**
     * Initialise the store by loading defaults from retirement-constants.json.
     * Call this once at app startup. If the fetch fails the hardcoded defaults
     * remain in effect.
     *
     * @param {string} [path] - Optional path to the JSON file.
     * @returns {Promise<void>}
     */
    init: function (path) {
      var url = path || 'data/retirement-constants.json';
      return fetch(url)
        .then(function (res) {
          if (!res.ok) throw new Error('HTTP ' + res.status);
          return res.json();
        })
        .then(function (constants) {
          applyConstantsToDefaults(constants);
          state = deepClone(DEFAULTS);
          console.log('[RetirementStore] Defaults loaded from', url);
        })
        .catch(function (err) {
          console.warn('[RetirementStore] Could not load constants file, using hardcoded defaults.', err.message);
        });
    },

    // -- Getters --------------------------------------------------------------

    /**
     * Get the value of a single state field.
     *
     * @param {string} key - State field name.
     * @returns {*} Current value, or undefined if the key does not exist.
     */
    get: function (key) {
      if (!isValidKey(key)) {
        console.warn('[RetirementStore] Unknown key:', key);
        return undefined;
      }
      var val = state[key];
      // Return a deep copy for objects/arrays to prevent external mutation
      return (val !== null && typeof val === 'object') ? deepClone(val) : val;
    },

    /**
     * Get a shallow copy of the entire state object.
     * Objects and arrays within the copy are deep-cloned for safety.
     *
     * @returns {Object} Full state snapshot.
     */
    getAll: function () {
      return deepClone(state);
    },

    // -- Setters --------------------------------------------------------------

    /**
     * Set a single state field and notify subscribers if the value changed.
     *
     * @param {string} key   - State field name.
     * @param {*}      value - New value.
     */
    set: function (key, value) {
      if (!isValidKey(key)) {
        console.warn('[RetirementStore] Cannot set unknown key:', key);
        return;
      }
      var old = state[key];
      // Use JSON comparison for objects/arrays
      if (typeof old === 'object' || typeof value === 'object') {
        if (JSON.stringify(old) === JSON.stringify(value)) return;
      } else if (old === value) {
        return;
      }
      state[key] = (value !== null && typeof value === 'object') ? deepClone(value) : value;
      notify(key, value);
    },

    /**
     * Set multiple state fields at once.  Subscribers are notified at most once
     * (with key='batch') only if at least one value actually changed.
     *
     * @param {Object} updates - Plain object of key/value pairs.
     */
    setMany: function (updates) {
      if (!updates || typeof updates !== 'object') {
        console.warn('[RetirementStore] setMany expects a plain object.');
        return;
      }
      var changedKeys = [];
      for (var key in updates) {
        if (!updates.hasOwnProperty(key)) continue;
        if (!isValidKey(key)) {
          console.warn('[RetirementStore] Skipping unknown key in setMany:', key);
          continue;
        }
        var value = updates[key];
        var old = state[key];
        var changed = false;
        if (typeof old === 'object' || typeof value === 'object') {
          changed = JSON.stringify(old) !== JSON.stringify(value);
        } else {
          changed = old !== value;
        }
        if (changed) {
          state[key] = (value !== null && typeof value === 'object') ? deepClone(value) : value;
          changedKeys.push(key);
        }
      }
      if (changedKeys.length > 0) {
        notify('batch', { keys: changedKeys, updates: updates });
      }
    },

    // -- Snapshots & Reset ----------------------------------------------------

    /**
     * Reset all state fields back to their default values.
     * Notifies subscribers with key='reset'.
     */
    reset: function () {
      state = deepClone(DEFAULTS);
      notify('reset', null);
    },

    /**
     * Load state from a plain object (e.g. a saved scenario).
     * Only known keys are merged; unknown keys are silently ignored.
     * Missing keys retain their current default value.
     * Notifies subscribers with key='load'.
     *
     * @param {Object} snapshot - Plain object with state fields.
     */
    loadSnapshot: function (snapshot) {
      if (!snapshot || typeof snapshot !== 'object') {
        console.warn('[RetirementStore] loadSnapshot expects a plain object.');
        return;
      }
      // Start from a fresh default state so missing keys get defaults
      state = deepClone(DEFAULTS);
      for (var key in snapshot) {
        if (snapshot.hasOwnProperty(key) && isValidKey(key)) {
          var value = snapshot[key];
          state[key] = (value !== null && typeof value === 'object') ? deepClone(value) : value;
        }
      }
      notify('load', snapshot);
    },

    /**
     * Get a deep-cloned snapshot of the current state.
     * Safe to serialise, save, or pass around without affecting the store.
     *
     * @returns {Object} Deep copy of current state.
     */
    getSnapshot: function () {
      return deepClone(state);
    },

    // -- Pub / Sub ------------------------------------------------------------

    /**
     * Subscribe to state changes.
     * The listener receives (key, value, stateSnapshot) on every change.
     *
     * @param {Function} fn - Callback: function(key, value, state)
     * @returns {Function} Unsubscribe function — call it to remove the listener.
     */
    subscribe: function (fn) {
      if (typeof fn !== 'function') {
        console.warn('[RetirementStore] subscribe expects a function.');
        return function () {};
      }
      listeners.push(fn);
      return function unsubscribe() {
        var idx = listeners.indexOf(fn);
        if (idx !== -1) {
          listeners.splice(idx, 1);
        }
      };
    },

    // -- Computed (derived) values --------------------------------------------

    /**
     * Computed properties derived from current state. These are getter functions,
     * not stored values — they always reflect the latest state.
     *
     * Methods can reference each other via `this` (e.g. this.totalInvested()).
     */
    computed: {
      /**
       * Total annual savings (monthly * 12).
       * @returns {number}
       */
      annualSavings: function () {
        return state.monthlySavings * 12;
      },

      /**
       * Savings rate as a fraction of gross income (0-1).
       * @returns {number}
       */
      savingsRate: function () {
        return state.annualIncome > 0
          ? (state.monthlySavings * 12) / state.annualIncome
          : 0;
      },

      /**
       * Total invested across all tax-advantaged and taxable accounts.
       * @returns {number}
       */
      totalInvested: function () {
        return state.balance401k
          + state.balanceTraditionalIRA
          + state.balanceRothIRA
          + state.balanceHSA
          + state.balanceTaxable;
      },

      /**
       * Total assets including cash emergency fund.
       * @returns {number}
       */
      totalAssets: function () {
        return state.cashEmergency + this.totalInvested();
      },

      /**
       * Expected remaining years of life.
       * @returns {number}
       */
      yearsRemaining: function () {
        return Math.max(0, state.lifeExpectancy - state.currentAge);
      },

      /**
       * Real (inflation-adjusted) rate of return.
       * @returns {number}
       */
      realReturn: function () {
        return state.expectedReturn - state.inflationRate;
      },

      /**
       * Annual employer 401k match in dollars.
       * @returns {number}
       */
      employerMatch: function () {
        return state.annualIncome * state.employerMatchPct;
      },

      /**
       * FIRE number based on annual retirement expenses and SWR.
       * @returns {number}
       */
      fireNumber: function () {
        return state.safeWithdrawalRate > 0
          ? state.annualExpensesRetirement / state.safeWithdrawalRate
          : 0;
      },

      /**
       * Annual housing cost.
       * @returns {number}
       */
      annualHousingCost: function () {
        return state.monthlyHousingCost * 12;
      },

      /**
       * Annual dependent costs (count * monthly cost * 12).
       * @returns {number}
       */
      annualDependentCost: function () {
        return state.dependentCount * state.dependentMonthlyCost * 12;
      },

      /**
       * Estimated annual Social Security income (0 if not included).
       * @returns {number}
       */
      annualSocialSecurity: function () {
        return state.includeSocialSecurity ? state.ssMonthlyBenefit * 12 : 0;
      }
    }
  };

  return store;
})();
