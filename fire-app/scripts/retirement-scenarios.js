/**
 * RetirementScenarios - Named scenario management with localStorage persistence.
 *
 * Works alongside window.RetirementStore (the input state store) but handles
 * saving, loading, comparing, importing, exporting, and URL-sharing of scenarios.
 *
 * Pure data management — no DOM manipulation.
 */
window.RetirementScenarios = (function() {
  var STORAGE_KEY = 'fire-retirement-scenarios';
  var scenarios = [];        // Array of { id, name, createdAt, updatedAt, inputs: {...} }
  var activeScenarioId = null;
  var saveTimer = null;      // For debounced auto-save
  var listeners = [];

  /**
   * Load scenarios and active ID from localStorage.
   */
  function loadFromStorage() {
    try {
      var stored = localStorage.getItem(STORAGE_KEY);
      if (stored) {
        var parsed = JSON.parse(stored);
        scenarios = parsed.scenarios || [];
        activeScenarioId = parsed.activeScenarioId || null;
      }
    } catch(e) {
      console.warn('Failed to load scenarios:', e);
    }
  }

  /**
   * Persist scenarios and active ID to localStorage.
   */
  function saveToStorage() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        scenarios: scenarios,
        activeScenarioId: activeScenarioId
      }));
    } catch(e) {
      console.warn('Failed to save scenarios:', e);
    }
  }

  /**
   * Generate a unique scenario ID.
   * @returns {string}
   */
  function generateId() {
    return 'scn_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6);
  }

  /**
   * Notify all subscribers of a scenario event.
   * @param {string} action - The event type (e.g. 'create', 'delete', 'rename')
   * @param {*} data - Event-specific data
   */
  function notify(action, data) {
    listeners.forEach(function(fn) {
      try { fn(action, data); } catch(e) { /* swallow listener errors */ }
    });
  }

  return {
    /**
     * Initialize the scenario system.
     * Loads from localStorage. Creates a default scenario if none exist.
     * Loads the active scenario into RetirementStore.
     * Subscribes to store changes for debounced auto-save.
     */
    init: function() {
      loadFromStorage();
      if (scenarios.length === 0) {
        this.create('My Baseline Scenario');
      } else if (activeScenarioId) {
        var active = this.getById(activeScenarioId);
        if (active && window.RetirementStore) {
          window.RetirementStore.loadSnapshot(active.inputs);
        }
      }
      // Auto-save on store changes (debounced 500ms)
      if (window.RetirementStore) {
        var self = this;
        window.RetirementStore.subscribe(function() {
          if (saveTimer) clearTimeout(saveTimer);
          saveTimer = setTimeout(function() { self.autoSave(); }, 500);
        });
      }
    },

    /**
     * Create a new scenario with current store state.
     * The new scenario becomes the active scenario.
     * @param {string} name - Scenario name (defaults to 'Untitled Scenario')
     * @returns {object} The created scenario
     */
    create: function(name) {
      var inputs = window.RetirementStore ? window.RetirementStore.getSnapshot() : {};
      var scenario = {
        id: generateId(),
        name: name || 'Untitled Scenario',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        inputs: inputs
      };
      scenarios.push(scenario);
      activeScenarioId = scenario.id;
      saveToStorage();
      notify('create', scenario);
      return scenario;
    },

    /**
     * Delete a scenario by ID.
     * If the deleted scenario was active, the first remaining scenario becomes
     * active (or activeScenarioId is cleared if none remain).
     * @param {string} id - The scenario ID to delete
     * @returns {boolean} true if a scenario was deleted
     */
    delete: function(id) {
      var idx = -1;
      for (var i = 0; i < scenarios.length; i++) {
        if (scenarios[i].id === id) { idx = i; break; }
      }
      if (idx === -1) return false;

      var removed = scenarios.splice(idx, 1)[0];

      // If we deleted the active scenario, pick a new one
      if (activeScenarioId === id) {
        if (scenarios.length > 0) {
          activeScenarioId = scenarios[0].id;
          if (window.RetirementStore) {
            window.RetirementStore.loadSnapshot(scenarios[0].inputs);
          }
        } else {
          activeScenarioId = null;
        }
      }

      saveToStorage();
      notify('delete', removed);
      return true;
    },

    /**
     * Rename a scenario.
     * @param {string} id - The scenario ID
     * @param {string} newName - The new name for the scenario
     * @returns {boolean} true if the scenario was found and renamed
     */
    rename: function(id, newName) {
      var scenario = this.getById(id);
      if (!scenario) return false;

      scenario.name = newName || scenario.name;
      scenario.updatedAt = new Date().toISOString();
      saveToStorage();
      notify('rename', scenario);
      return true;
    },

    /**
     * Duplicate a scenario with a new name.
     * The duplicate becomes the active scenario and its inputs are loaded
     * into RetirementStore.
     * @param {string} id - The ID of the scenario to duplicate
     * @param {string} [newName] - Name for the duplicate (defaults to "Copy of [original name]")
     * @returns {object|null} The duplicated scenario, or null if source not found
     */
    duplicate: function(id, newName) {
      var source = this.getById(id);
      if (!source) return null;

      var duplicated = {
        id: generateId(),
        name: newName || 'Copy of ' + source.name,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        inputs: JSON.parse(JSON.stringify(source.inputs))
      };
      scenarios.push(duplicated);
      activeScenarioId = duplicated.id;

      // Load duplicated inputs into the store
      if (window.RetirementStore) {
        window.RetirementStore.loadSnapshot(duplicated.inputs);
      }

      saveToStorage();
      notify('duplicate', duplicated);
      return duplicated;
    },

    /**
     * Set the active scenario and load its inputs into the store.
     * @param {string} id - The scenario ID to activate
     * @returns {boolean} true if the scenario was found and activated
     */
    setActive: function(id) {
      var scenario = this.getById(id);
      if (!scenario) return false;

      activeScenarioId = id;
      if (window.RetirementStore) {
        window.RetirementStore.loadSnapshot(scenario.inputs);
      }
      saveToStorage();
      notify('activate', scenario);
      return true;
    },

    /**
     * Auto-save: update the active scenario's inputs from the current store state.
     * Called automatically via the debounced store subscription.
     */
    autoSave: function() {
      if (!activeScenarioId || !window.RetirementStore) return;
      var scenario = this.getById(activeScenarioId);
      if (scenario) {
        scenario.inputs = window.RetirementStore.getSnapshot();
        scenario.updatedAt = new Date().toISOString();
        saveToStorage();
        notify('autosave', scenario);
      }
    },

    /**
     * Get a scenario by ID.
     * @param {string} id - The scenario ID
     * @returns {object|null} The scenario object, or null if not found
     */
    getById: function(id) {
      for (var i = 0; i < scenarios.length; i++) {
        if (scenarios[i].id === id) return scenarios[i];
      }
      return null;
    },

    /**
     * Get all scenarios.
     * @returns {Array} A shallow copy of the scenarios array
     */
    getAll: function() {
      return scenarios.slice();
    },

    /**
     * Get the active scenario.
     * @returns {object|null} The active scenario, or null
     */
    getActive: function() {
      return this.getById(activeScenarioId);
    },

    /**
     * Get the active scenario ID.
     * @returns {string|null}
     */
    getActiveId: function() {
      return activeScenarioId;
    },

    /**
     * Export a scenario as a JSON string.
     * @param {string} id - The scenario ID to export
     * @returns {string|null} JSON string, or null if scenario not found
     */
    exportScenario: function(id) {
      var scenario = this.getById(id);
      if (!scenario) return null;
      return JSON.stringify({
        name: scenario.name,
        inputs: scenario.inputs,
        exportedAt: new Date().toISOString(),
        version: '1.0'
      }, null, 2);
    },

    /**
     * Import a scenario from a JSON string.
     * Validates the schema and fills missing fields with defaults from the store.
     * The imported scenario becomes active.
     * @param {string} jsonString - JSON string with { name, inputs, ... }
     * @returns {object|null} The imported scenario, or null on failure
     */
    importScenario: function(jsonString) {
      try {
        var data = JSON.parse(jsonString);
        if (!data.inputs || typeof data.inputs !== 'object') {
          throw new Error('Invalid scenario format: missing inputs');
        }
        var scenario = this.create(data.name || 'Imported Scenario');
        // Merge imported inputs (missing fields keep defaults from store)
        if (window.RetirementStore) {
          window.RetirementStore.loadSnapshot(data.inputs);
          scenario.inputs = window.RetirementStore.getSnapshot();
          saveToStorage();
        }
        return scenario;
      } catch(e) {
        console.error('Import failed:', e);
        return null;
      }
    },

    /**
     * Generate a shareable URL with scenario data encoded as base64.
     * @param {string} [id] - Scenario ID (uses active scenario if not provided)
     * @returns {string|null} Full URL with ?scenario= parameter, or null if not found
     */
    generateShareURL: function(id) {
      var scenarioId = id || activeScenarioId;
      if (!scenarioId) return null;

      var exported = this.exportScenario(scenarioId);
      if (!exported) return null;

      try {
        var encoded = btoa(unescape(encodeURIComponent(exported)));
        var base = window.location.origin + window.location.pathname;
        return base + '?scenario=' + encodeURIComponent(encoded);
      } catch(e) {
        console.error('Failed to generate share URL:', e);
        return null;
      }
    },

    /**
     * Parse the current URL for scenario data and load it.
     * Call on page load to handle shared links.
     * Looks for a ?scenario= query parameter containing base64-encoded JSON.
     * @returns {boolean} true if a scenario was successfully loaded from the URL
     */
    loadFromURL: function() {
      try {
        var search = window.location.search;
        if (!search) return false;

        var params = search.substring(1).split('&');
        var scenarioParam = null;
        for (var i = 0; i < params.length; i++) {
          var parts = params[i].split('=');
          if (parts[0] === 'scenario') {
            scenarioParam = decodeURIComponent(parts.slice(1).join('='));
            break;
          }
        }
        if (!scenarioParam) return false;

        var decoded = decodeURIComponent(escape(atob(scenarioParam)));
        var imported = this.importScenario(decoded);
        return imported !== null;
      } catch(e) {
        console.error('Failed to load scenario from URL:', e);
        return false;
      }
    },

    /**
     * Compare 2-3 scenarios. Returns an array of scenario objects for
     * side-by-side comparison.
     * @param {Array<string>} ids - Array of scenario IDs to compare
     * @returns {Array<object>} Array of matching scenario objects
     */
    compare: function(ids) {
      return ids.map(this.getById.bind(this)).filter(Boolean);
    },

    /**
     * Subscribe to scenario events.
     * Listener is called with (action, data) where action is one of:
     * 'create', 'delete', 'rename', 'duplicate', 'activate', 'autosave'.
     * @param {function} fn - Callback function(action, data)
     * @returns {function} Unsubscribe function
     */
    subscribe: function(fn) {
      listeners.push(fn);
      return function() {
        var idx = listeners.indexOf(fn);
        if (idx > -1) listeners.splice(idx, 1);
      };
    },

    /**
     * Get the total number of scenarios.
     * @returns {number}
     */
    count: function() {
      return scenarios.length;
    }
  };
})();
