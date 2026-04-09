/* ========================================================================
   Income & Expenses Module — Shared-Label Grid Layout
   A spreadsheet-like grid: labels in col 1, person inputs in cols 2..N.
   Dynamically generates the grid based on household type (1-3 persons).
   ======================================================================== */

(function () {
  'use strict';

  /* ------------------------------------------------------------------
     CONSTANTS
  ------------------------------------------------------------------ */

  const STORAGE_KEY = 'fire_income_expenses_data';

  const PAY_FREQUENCIES = {
    weekly:       { label: 'Weekly',       periods: 52 },
    biweekly:     { label: 'Bi-weekly',    periods: 26 },
    semimonthly:  { label: 'Semi-monthly', periods: 24 },
    monthly:      { label: 'Monthly',      periods: 12 }
  };

  const PERSON_COUNT = { single: 1, couple: 2, thruple: 3 };

  const MONTH_NAMES = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];

  /* Field definitions for each section. Each entry: { id, label, stateKey }
     Special entries have type: 'hourly', '401k', 'bonuses', 'custom' */

  const GROSS_FIELDS = [
    { id: 'base-pay',     label: 'Base Pay / Salary',  stateKey: 'basePay' },
    { id: 'hourly',       label: 'Use hourly rate',     type: 'hourly' },
    { id: 'overtime',     label: 'Overtime Pay',         stateKey: 'overtime' },
    { id: 'tips',         label: 'Tips',                 stateKey: 'tips' },
    { id: 'commissions',  label: 'Commissions',          stateKey: 'commissions' },
    { id: 'other-income', label: 'Other Income',         stateKey: 'otherIncome' },
    { id: 'bonuses',      label: 'Bonuses',              type: 'bonuses' }
  ];

  const PRETAX_FIELDS = [
    { id: '401k',         label: '401(k) Contribution',  type: '401k' },
    { id: 'hsa',          label: 'HSA Contribution',     stateKey: 'hsa' },
    { id: 'health-ins',   label: 'Health Insurance',     stateKey: 'healthIns' },
    { id: 'dental-ins',   label: 'Dental Insurance',     stateKey: 'dentalIns' },
    { id: 'vision-ins',   label: 'Vision Insurance',     stateKey: 'visionIns' },
    { id: 'fsa',          label: 'FSA Contribution',     stateKey: 'fsa' },
    { id: 'custom-pretax', label: 'Custom Deductions',   type: 'custom', stateKey: 'customPreTax' }
  ];

  const TAXES_FIELDS = [
    { id: 'federal-tax',     label: 'Federal Income Tax',    stateKey: 'federalTax' },
    { id: 'state-tax',       label: 'State Income Tax',      stateKey: 'stateTax' },
    { id: 'local-tax',       label: 'Local / City Tax',      stateKey: 'localTax' },
    { id: 'social-security', label: 'Social Security (FICA)', stateKey: 'socialSecurity' },
    { id: 'medicare',        label: 'Medicare',               stateKey: 'medicare' },
    { id: 'custom-taxes',    label: 'Custom Taxes',           type: 'custom', stateKey: 'customTaxes' }
  ];

  const POSTTAX_FIELDS = [
    { id: 'roth-401k',       label: 'Roth 401(k)',           stateKey: 'roth401k' },
    { id: 'roth-ira',        label: 'Roth IRA',              stateKey: 'rothIra' },
    { id: 'life-ins',        label: 'Life Insurance',        stateKey: 'lifeIns' },
    { id: 'disability-ins',  label: 'Disability Insurance',  stateKey: 'disabilityIns' },
    { id: 'union-dues',      label: 'Union Dues',            stateKey: 'unionDues' },
    { id: 'garnishments',    label: 'Garnishments',          stateKey: 'garnishments' },
    { id: 'custom-posttax',  label: 'Custom Deductions',     type: 'custom', stateKey: 'customPostTax' }
  ];

  const SECTIONS = [
    { key: 'gross',   icon: '\u{1F4B0}', title: 'Gross Income',         fields: GROSS_FIELDS,   calcFn: 'gross',   colorClass: 'positive' },
    { key: 'pretax',  icon: '\u{1F3E6}', title: 'Pre-Tax Deductions',   fields: PRETAX_FIELDS,  calcFn: 'preTax',  colorClass: 'negative' },
    { key: 'taxes',   icon: '\u{1F3DB}\uFE0F', title: 'Taxes',          fields: TAXES_FIELDS,   calcFn: 'taxes',   colorClass: 'negative' },
    { key: 'posttax', icon: '\u{1F4CB}', title: 'Post-Tax Deductions',  fields: POSTTAX_FIELDS, calcFn: 'postTax', colorClass: 'negative' }
  ];

  /* ------------------------------------------------------------------
     STATE
  ------------------------------------------------------------------ */

  let state = getDefaultState();

  /** Collapsed sections state (persists during session) */
  let collapsedSections = {};

  function getDefaultPersonState() {
    return {
      frequency: 'biweekly',
      basePay: 0, overtime: 0, tips: 0, commissions: 0, otherIncome: 0,
      useHourly: false, hourlyRate: 0, hoursPerPeriod: 80,
      bonuses: [{ name: 'Bonus 1', amount: 0, month: 0 }],
      '401k': 0, '401kIsPercent': false,
      hsa: 0, healthIns: 0, dentalIns: 0, visionIns: 0, fsa: 0,
      customPreTax: [],
      federalTax: 0, stateTax: 0, localTax: 0, socialSecurity: 0, medicare: 0,
      customTaxes: [],
      roth401k: 0, rothIra: 0, lifeIns: 0, disabilityIns: 0, unionDues: 0, garnishments: 0,
      customPostTax: []
    };
  }

  function getDefaultState() {
    return {
      householdType: 'couple',
      personNames: ['Alex', 'Jordan', 'Person 3'],
      entryMode: 'paycheck',
      viewMode: 'paycheck',
      persons: [
        // --- Alex: $85k salary, bi-weekly (26 periods) ---
        // Per-paycheck gross: 85000/26 = $3,269.23
        // + bonus $5,000/yr spread = $192.31/paycheck
        // Total gross/paycheck: $3,461.54
        // Pre-tax: 401k(6%=$207.69) + HSA($75) + Health($185) + Dental($25) + Vision($12) = $504.69
        // Taxes: Fed($380) + State($145) + SS(6.2%=$214.62) + Medicare(1.45%=$50.19) = $789.81
        // Post-tax: Roth IRA($100) + Life($15) + Disability($8) = $123
        // Net/paycheck: $3,461.54 - $504.69 - $789.81 - $123 = $2,044.04
        {
          ...getDefaultPersonState(),
          frequency: 'biweekly',
          basePay: 3269.23,
          bonuses: [{ name: 'Annual Performance', amount: 5000, month: 2 }],
          '401k': 6, '401kIsPercent': true,
          hsa: 75,
          healthIns: 185,
          dentalIns: 25,
          visionIns: 12,
          federalTax: 380,
          stateTax: 145,
          socialSecurity: 214.62,
          medicare: 50.19,
          rothIra: 100,
          lifeIns: 15,
          disabilityIns: 8,
        },
        // --- Jordan: $62k salary, semi-monthly (24 periods) ---
        // Per-paycheck gross: 62000/24 = $2,583.33 + tips $150 = $2,733.33
        // + bonus $2,000/yr spread = $83.33/paycheck
        // Total gross/paycheck: $2,816.67
        // Pre-tax: 401k($200) + HSA($50) + Health($210) + Dental($30) + Vision($15) = $505
        // Taxes: Fed($290) + State($110) + Local($35) + SS(6.2%=$174.63) + Medicare(1.45%=$40.84) = $650.47
        // Post-tax: Life($10) + Union($45) = $55
        // Net/paycheck: $2,816.67 - $505 - $650.47 - $55 = $1,606.19
        {
          ...getDefaultPersonState(),
          frequency: 'semimonthly',
          basePay: 2583.33,
          tips: 150,
          bonuses: [{ name: 'Holiday Bonus', amount: 2000, month: 11 }],
          '401k': 200, '401kIsPercent': false,
          hsa: 50,
          healthIns: 210,
          dentalIns: 30,
          visionIns: 15,
          federalTax: 290,
          stateTax: 110,
          localTax: 35,
          socialSecurity: 174.63,
          medicare: 40.84,
          lifeIns: 10,
          unionDues: 45,
        },
        getDefaultPersonState()
      ]
    };
  }

  function personCount() {
    return PERSON_COUNT[state.householdType] || 1;
  }

  /* ------------------------------------------------------------------
     CALCULATIONS
  ------------------------------------------------------------------ */

  function getPeriodsFor(person) {
    return PAY_FREQUENCIES[person.frequency]?.periods || 26;
  }

  function toPaycheckFor(value, person) {
    return state.entryMode === 'annual' ? value / getPeriodsFor(person) : value;
  }

  function getBasePayFor(person) {
    if (person.useHourly && person.hourlyRate > 0) {
      return person.hourlyRate * person.hoursPerPeriod;
    }
    return toPaycheckFor(person.basePay, person);
  }

  function calcBonusTotalAnnual(person) {
    let total = 0;
    if (Array.isArray(person.bonuses)) {
      for (const b of person.bonuses) total += (b.amount || 0);
    }
    return total;
  }

  function calcGrossPayFor(person) {
    const periods = getPeriodsFor(person);
    const bonusPerPaycheck = calcBonusTotalAnnual(person) / periods;
    return getBasePayFor(person)
      + toPaycheckFor(person.overtime, person)
      + toPaycheckFor(person.tips, person)
      + toPaycheckFor(person.commissions, person)
      + toPaycheckFor(person.otherIncome, person)
      + bonusPerPaycheck;
  }

  function calcPreTaxFor(person) {
    const gross = calcGrossPayFor(person);
    let total = 0;
    if (person['401kIsPercent']) {
      total += gross * (person['401k'] / 100);
    } else {
      total += toPaycheckFor(person['401k'], person);
    }
    total += toPaycheckFor(person.hsa, person);
    total += toPaycheckFor(person.healthIns, person);
    total += toPaycheckFor(person.dentalIns, person);
    total += toPaycheckFor(person.visionIns, person);
    total += toPaycheckFor(person.fsa, person);
    for (const item of person.customPreTax) total += toPaycheckFor(item.value || 0, person);
    return total;
  }

  function calcTaxesFor(person) {
    let total = 0;
    total += toPaycheckFor(person.federalTax, person);
    total += toPaycheckFor(person.stateTax, person);
    total += toPaycheckFor(person.localTax, person);
    total += toPaycheckFor(person.socialSecurity, person);
    total += toPaycheckFor(person.medicare, person);
    for (const item of person.customTaxes) total += toPaycheckFor(item.value || 0, person);
    return total;
  }

  function calcPostTaxFor(person) {
    let total = 0;
    total += toPaycheckFor(person.roth401k, person);
    total += toPaycheckFor(person.rothIra, person);
    total += toPaycheckFor(person.lifeIns, person);
    total += toPaycheckFor(person.disabilityIns, person);
    total += toPaycheckFor(person.unionDues, person);
    total += toPaycheckFor(person.garnishments, person);
    for (const item of person.customPostTax) total += toPaycheckFor(item.value || 0, person);
    return total;
  }

  /** Calculator dispatch by section key */
  const CALC_FNS = {
    gross: calcGrossPayFor,
    preTax: calcPreTaxFor,
    taxes: calcTaxesFor,
    postTax: calcPostTaxFor
  };

  function getPersonTotals(person) {
    const gross = calcGrossPayFor(person);
    const preTax = calcPreTaxFor(person);
    const taxes = calcTaxesFor(person);
    const postTax = calcPostTaxFor(person);
    const net = gross - preTax - taxes - postTax;
    const periods = getPeriodsFor(person);
    return { gross, preTax, taxes, postTax, net, periods };
  }

  function getHouseholdTotals() {
    const count = personCount();
    let totalGrossAnnual = 0, totalPreTaxAnnual = 0, totalTaxesAnnual = 0, totalPostTaxAnnual = 0;
    const perPerson = [];

    for (let i = 0; i < count; i++) {
      const p = state.persons[i];
      const t = getPersonTotals(p);
      const periods = t.periods;
      perPerson.push({
        name: state.personNames[i],
        gross: t.gross, preTax: t.preTax, taxes: t.taxes, postTax: t.postTax, net: t.net,
        periods,
        grossAnnual: t.gross * periods, preTaxAnnual: t.preTax * periods,
        taxesAnnual: t.taxes * periods, postTaxAnnual: t.postTax * periods,
        netAnnual: t.net * periods
      });
      totalGrossAnnual += t.gross * periods;
      totalPreTaxAnnual += t.preTax * periods;
      totalTaxesAnnual += t.taxes * periods;
      totalPostTaxAnnual += t.postTax * periods;
    }

    return {
      perPerson,
      grossAnnual: totalGrossAnnual,
      preTaxAnnual: totalPreTaxAnnual,
      taxesAnnual: totalTaxesAnnual,
      postTaxAnnual: totalPostTaxAnnual,
      netAnnual: totalGrossAnnual - totalPreTaxAnnual - totalTaxesAnnual - totalPostTaxAnnual
    };
  }

  /* ------------------------------------------------------------------
     FORMATTING
  ------------------------------------------------------------------ */

  function fmt(value) {
    if (value == null || isNaN(value)) return '$0.00';
    const abs = Math.abs(value);
    const str = abs.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return (value < 0 ? '-$' : '$') + str;
  }

  function fmtShort(value) {
    if (value == null || isNaN(value)) return '$0';
    const abs = Math.abs(value);
    if (abs >= 1000) {
      return (value < 0 ? '-$' : '$') + abs.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 });
    }
    return fmt(value);
  }

  /* ------------------------------------------------------------------
     PERSISTENCE
  ------------------------------------------------------------------ */

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      console.warn('Failed to save income/expenses data:', e);
    }
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const saved = JSON.parse(raw);

        // Migration: old single-person state without 'persons' array
        if (!saved.persons) {
          const oldPerson = { ...getDefaultPersonState() };
          const personKeys = Object.keys(getDefaultPersonState());
          for (const k of personKeys) {
            if (saved[k] !== undefined) oldPerson[k] = saved[k];
          }
          if (typeof oldPerson.bonuses === 'number') {
            const val = oldPerson.bonuses;
            oldPerson.bonuses = val > 0 ? [{ name: 'Bonus', amount: val, month: 0 }] : [{ name: '', amount: 0, month: 0 }];
          }
          state = {
            ...getDefaultState(),
            entryMode: saved.entryMode || 'paycheck',
            viewMode: saved.viewMode || 'paycheck',
            persons: [oldPerson, getDefaultPersonState(), getDefaultPersonState()]
          };
        } else {
          state = { ...getDefaultState(), ...saved };
          delete state.activePerson;

          for (let i = 0; i < 3; i++) {
            state.persons[i] = { ...getDefaultPersonState(), ...(saved.persons[i] || {}) };
            if (typeof state.persons[i].bonuses === 'number') {
              const val = state.persons[i].bonuses;
              state.persons[i].bonuses = val > 0
                ? [{ name: 'Bonus', amount: val, month: 0 }]
                : [{ name: '', amount: 0, month: 0 }];
            }
            if (!Array.isArray(state.persons[i].bonuses) || state.persons[i].bonuses.length === 0) {
              state.persons[i].bonuses = [{ name: '', amount: 0, month: 0 }];
            }
          }

          if (!state.personNames || state.personNames.length < 3) {
            state.personNames = [
              state.personNames?.[0] || 'Person 1',
              state.personNames?.[1] || 'Person 2',
              state.personNames?.[2] || 'Person 3'
            ];
          }
        }
      }
    } catch (e) {
      console.warn('Failed to load income/expenses data:', e);
    }
  }

  /* ------------------------------------------------------------------
     PAY PERIOD DATES
  ------------------------------------------------------------------ */

  function getPayPeriodDates(frequency) {
    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth();
    const day = now.getDate();
    let start, end;

    switch (frequency) {
      case 'weekly': {
        const dow = now.getDay();
        start = new Date(now); start.setDate(day - dow);
        end = new Date(start); end.setDate(start.getDate() + 6);
        break;
      }
      case 'biweekly': {
        const ref = new Date(2024, 0, 1);
        const diffDays = Math.floor((now - ref) / 86400000);
        const periodNum = Math.floor(diffDays / 14);
        start = new Date(ref); start.setDate(ref.getDate() + periodNum * 14);
        end = new Date(start); end.setDate(start.getDate() + 13);
        break;
      }
      case 'semimonthly': {
        if (day <= 15) {
          start = new Date(year, month, 1); end = new Date(year, month, 15);
        } else {
          start = new Date(year, month, 16); end = new Date(year, month + 1, 0);
        }
        break;
      }
      case 'monthly':
      default: {
        start = new Date(year, month, 1);
        end = new Date(year, month + 1, 0);
        break;
      }
    }

    const opts = { month: 'short', day: 'numeric' };
    return start.toLocaleDateString('en-US', opts) + ' - ' + end.toLocaleDateString('en-US', opts) + ', ' + end.getFullYear();
  }

  /* ------------------------------------------------------------------
     UTILITY
  ------------------------------------------------------------------ */

  function escHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  function escAttr(str) {
    return str.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/'/g, '&#39;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function valAttr(val) {
    return (val && val !== 0) ? ' value="' + val + '"' : '';
  }

  /* ------------------------------------------------------------------
     GRID HTML GENERATION
     Builds the entire shared-label grid as an HTML string.
  ------------------------------------------------------------------ */

  function buildGrid() {
    const count = personCount();
    const annualSuffix = state.entryMode === 'annual' ? ' (Annual)' : '';
    let html = '';

    // --- Person header row ---
    html += '<div class="ie-grid-person-header">';
    html += '<div class="ie-grid-label-cell"></div>'; // empty label column
    for (let i = 0; i < count; i++) {
      html += '<div class="ie-grid-person-cell" id="ie-person-header-' + i + '">';
      html += '<span class="ie-person-name" id="ie-p' + i + '-name" title="Click to edit">' + escHtml(state.personNames[i]) + '</span>';
      html += '<select class="ie-person-freq-select" id="ie-p' + i + '-frequency">';
      for (const [key, freq] of Object.entries(PAY_FREQUENCIES)) {
        html += '<option value="' + key + '"' + (state.persons[i].frequency === key ? ' selected' : '') + '>' + freq.label + '</option>';
      }
      html += '</select>';
      html += '<span class="ie-person-pay-dates" id="ie-p' + i + '-pay-dates">' + getPayPeriodDates(state.persons[i].frequency) + '</span>';
      html += '</div>';
    }
    html += '</div>';

    // --- Build each section ---
    for (const section of SECTIONS) {
      html += buildSectionHtml(section, count, annualSuffix);
    }

    return html;
  }

  /**
   * Build HTML for one section (header row + field rows).
   */
  function buildSectionHtml(section, count, annualSuffix) {
    const collapsed = collapsedSections[section.key] || false;
    const collapseClass = collapsed ? ' ie-section-collapsed' : '';
    let html = '';

    // Section header row — participates in grid columns so totals align with person inputs
    html += '<div class="ie-grid-section-header' + collapseClass + '" id="ie-section-' + section.key + '">';
    // Label column: icon + title + chevron
    html += '<div class="ie-grid-section-label-cell">';
    html += '<span class="ie-section-icon">' + section.icon + '</span>';
    html += '<h2 class="ie-section-title">' + section.title + '</h2>';
    html += '<span class="ie-section-chevron">\u25BE</span>';
    html += '</div>';
    // One total per person column
    for (let i = 0; i < count; i++) {
      html += '<div class="ie-grid-section-total-cell">';
      html += '<span class="ie-section-person-total" id="ie-p' + i + '-' + section.key + '-total">$0.00</span>';
      html += '</div>';
    }
    html += '</div>';

    // Field rows container (collapsible)
    html += '<div class="ie-section-rows" id="ie-section-rows-' + section.key + '"' + (collapsed ? ' style="display:none"' : '') + '>';

    for (const field of section.fields) {
      html += buildFieldRowHtml(field, count, annualSuffix);
    }

    html += '</div>';

    return html;
  }

  /**
   * Build HTML for one field row: label cell + N input cells.
   */
  function buildFieldRowHtml(field, count, annualSuffix) {
    let html = '';

    // --- Special field types ---
    if (field.type === 'hourly') {
      // Hourly toggle row
      html += '<div class="ie-grid-row" id="ie-row-hourly-toggle">';
      html += '<div class="ie-grid-label-cell">';
      html += '<label class="ie-hourly-toggle-label">';
      html += '<span>Use hourly rate</span>';
      html += '</label>';
      html += '</div>';
      for (let i = 0; i < count; i++) {
        const p = state.persons[i];
        html += '<div class="ie-grid-input-cell">';
        html += '<label class="ie-hourly-toggle-label" style="width:100%;justify-content:center;">';
        html += '<input type="checkbox" id="ie-p' + i + '-hourly-toggle"' + (p.useHourly ? ' checked' : '') + '>';
        html += '<span style="font-size:0.75rem;">Hourly</span>';
        html += '</label>';
        html += '</div>';
      }
      html += '</div>';

      // Hourly rate/hours row
      html += '<div class="ie-grid-row" id="ie-row-hourly-inputs">';
      html += '<div class="ie-grid-label-cell">';
      html += '<span style="font-size:0.78rem;color:var(--text-muted);padding-left:1rem;">Rate x Hours</span>';
      html += '</div>';
      for (let i = 0; i < count; i++) {
        const p = state.persons[i];
        html += '<div class="ie-grid-input-cell">';
        html += '<div class="ie-hourly-group" id="ie-p' + i + '-hourly-group" style="display:' + (p.useHourly ? 'flex' : 'none') + ';">';
        html += '<span>$</span>';
        html += '<input type="number" class="ie-inline-input" id="ie-p' + i + '-hourly-rate" step="0.01" min="0" placeholder="25.00"' + valAttr(p.hourlyRate) + '>';
        html += '<span>x</span>';
        html += '<input type="number" class="ie-inline-input" id="ie-p' + i + '-hourly-hours" step="0.5" min="0" placeholder="80"' + valAttr(p.hoursPerPeriod) + '>';
        html += '<span>hrs</span>';
        html += '</div>';
        html += '</div>';
      }
      html += '</div>';
      return html;
    }

    if (field.type === '401k') {
      html += '<div class="ie-grid-row">';
      html += '<div class="ie-grid-label-cell">401(k) Contribution' + annualSuffix + '</div>';
      for (let i = 0; i < count; i++) {
        const p = state.persons[i];
        html += '<div class="ie-grid-input-cell">';
        html += '<div class="ie-401k-input-group">';
        html += '<div class="ie-currency-input">';
        html += '<span class="ie-currency-symbol">$</span>';
        html += '<input type="number" id="ie-p' + i + '-401k" step="0.01" min="0" placeholder="' + (p['401kIsPercent'] ? '6' : '0.00') + '"' + valAttr(p['401k']) + '>';
        html += '</div>';
        html += '<div class="ie-mode-toggle">';
        html += '<button class="' + (!p['401kIsPercent'] ? 'active' : '') + '" id="ie-p' + i + '-401k-dollar">$</button>';
        html += '<button class="' + (p['401kIsPercent'] ? 'active' : '') + '" id="ie-p' + i + '-401k-percent">%</button>';
        html += '</div>';
        html += '</div>';
        html += '</div>';
      }
      html += '</div>';
      return html;
    }

    if (field.type === 'bonuses') {
      // Subsection divider
      html += '<div class="ie-grid-subsection-label">';
      html += '<span class="ie-subsection-text">Bonuses</span>';
      html += '<span class="ie-subsection-line"></span>';
      html += '</div>';

      // Find max bonus count across all visible persons
      let maxBonuses = 0;
      for (let i = 0; i < count; i++) {
        maxBonuses = Math.max(maxBonuses, state.persons[i].bonuses.length);
      }

      // Bonus container — rebuilt dynamically
      html += '<div class="ie-bonus-grid-rows" id="ie-bonus-grid-rows"></div>';

      // Add bonus button row
      html += '<div class="ie-grid-row">';
      html += '<div class="ie-grid-label-cell"></div>';
      for (let i = 0; i < count; i++) {
        html += '<div class="ie-grid-input-cell">';
        html += '<button class="ie-add-btn" id="ie-p' + i + '-add-bonus">';
        html += '<span class="ie-add-icon">+</span>';
        html += '<span>Add Bonus</span>';
        html += '</button>';
        html += '</div>';
      }
      html += '</div>';
      return html;
    }

    if (field.type === 'custom') {
      // Custom deductions row
      const suffixMap = { customPreTax: 'pretax', customTaxes: 'taxes', customPostTax: 'posttax' };
      const suffix = suffixMap[field.stateKey];

      html += '<div class="ie-grid-row">';
      html += '<div class="ie-grid-label-cell" style="align-items:flex-start;padding-top:0.6rem;">';
      html += '<span style="font-size:0.78rem;color:var(--text-muted);">Custom</span>';
      html += '</div>';
      for (let i = 0; i < count; i++) {
        html += '<div class="ie-grid-input-cell" style="flex-direction:column;align-items:stretch;gap:0.35rem;">';
        html += '<div class="ie-custom-list" id="ie-p' + i + '-custom-' + suffix + '-list"></div>';
        html += '<button class="ie-add-btn" id="ie-p' + i + '-add-' + suffix + '">';
        html += '<span class="ie-add-icon">+</span>';
        html += '<span>Add</span>';
        html += '</button>';
        html += '</div>';
      }
      html += '</div>';
      return html;
    }

    // --- Standard currency field ---
    html += '<div class="ie-grid-row">';
    html += '<div class="ie-grid-label-cell">' + escHtml(field.label + annualSuffix) + '</div>';
    for (let i = 0; i < count; i++) {
      const p = state.persons[i];
      const val = p[field.stateKey] || 0;
      html += '<div class="ie-grid-input-cell">';
      html += '<div class="ie-currency-input">';
      html += '<span class="ie-currency-symbol">$</span>';
      html += '<input type="number" id="ie-p' + i + '-' + field.id + '" step="0.01" min="0" placeholder="0.00"' + valAttr(val) + '>';
      html += '</div>';
      html += '</div>';
    }
    html += '</div>';

    return html;
  }

  /* ------------------------------------------------------------------
     MOBILE STACKED LAYOUT
     For screens < 768px: each person in their own card with inline labels.
  ------------------------------------------------------------------ */

  function buildMobileLayout() {
    const count = personCount();
    const annualSuffix = state.entryMode === 'annual' ? ' (Annual)' : '';
    let html = '';

    for (let i = 0; i < count; i++) {
      const p = state.persons[i];
      html += '<div class="ie-mobile-person" id="ie-mobile-person-' + i + '">';

      // Person header
      html += '<div class="ie-mobile-person-header">';
      html += '<span class="ie-person-name" id="ie-m' + i + '-name" title="Click to edit">' + escHtml(state.personNames[i]) + '</span>';
      html += '<select class="ie-person-freq-select" id="ie-m' + i + '-frequency">';
      for (const [key, freq] of Object.entries(PAY_FREQUENCIES)) {
        html += '<option value="' + key + '"' + (p.frequency === key ? ' selected' : '') + '>' + freq.label + '</option>';
      }
      html += '</select>';
      html += '<span class="ie-person-pay-dates" id="ie-m' + i + '-pay-dates">' + getPayPeriodDates(p.frequency) + '</span>';
      html += '</div>';

      // Sections
      for (const section of SECTIONS) {
        const collapsed = collapsedSections['m-' + section.key + '-' + i] || false;
        html += '<div class="ie-mobile-section' + (collapsed ? ' collapsed' : '') + '" id="ie-m' + i + '-section-' + section.key + '">';
        html += '<div class="ie-mobile-section-header">';
        html += '<div class="ie-section-left">';
        html += '<span class="ie-section-icon">' + section.icon + '</span>';
        html += '<h2 class="ie-section-title">' + section.title + '</h2>';
        html += '</div>';
        html += '<div class="ie-section-right">';
        html += '<span class="ie-section-person-total" id="ie-m' + i + '-' + section.key + '-total">$0.00</span>';
        html += '<span class="ie-section-chevron">\u25BE</span>';
        html += '</div>';
        html += '</div>';

        html += '<div class="ie-mobile-section-body">';
        for (const field of section.fields) {
          html += buildMobileFieldHtml(field, i, annualSuffix);
        }
        html += '</div>';
        html += '</div>';
      }

      html += '</div>';
    }

    return html;
  }

  function buildMobileFieldHtml(field, idx, annualSuffix) {
    const p = state.persons[idx];
    let html = '';

    if (field.type === 'hourly') {
      html += '<div class="ie-mobile-field-row">';
      html += '<label class="ie-hourly-toggle-label">';
      html += '<input type="checkbox" id="ie-m' + idx + '-hourly-toggle"' + (p.useHourly ? ' checked' : '') + '>';
      html += '<span>Use hourly rate</span>';
      html += '</label>';
      html += '<div class="ie-hourly-group" id="ie-m' + idx + '-hourly-group" style="display:' + (p.useHourly ? 'flex' : 'none') + ';margin-top:0.3rem;">';
      html += '<span>$</span>';
      html += '<input type="number" class="ie-inline-input" id="ie-m' + idx + '-hourly-rate" step="0.01" min="0" placeholder="25.00"' + valAttr(p.hourlyRate) + '>';
      html += '<span>x</span>';
      html += '<input type="number" class="ie-inline-input" id="ie-m' + idx + '-hourly-hours" step="0.5" min="0" placeholder="80"' + valAttr(p.hoursPerPeriod) + '>';
      html += '<span>hrs</span>';
      html += '</div>';
      html += '</div>';
      return html;
    }

    if (field.type === '401k') {
      html += '<div class="ie-mobile-field-row">';
      html += '<span class="ie-mobile-field-label">401(k) Contribution' + annualSuffix + '</span>';
      html += '<div class="ie-401k-input-group">';
      html += '<div class="ie-currency-input">';
      html += '<span class="ie-currency-symbol">$</span>';
      html += '<input type="number" id="ie-m' + idx + '-401k" step="0.01" min="0" placeholder="' + (p['401kIsPercent'] ? '6' : '0.00') + '"' + valAttr(p['401k']) + '>';
      html += '</div>';
      html += '<div class="ie-mode-toggle">';
      html += '<button class="' + (!p['401kIsPercent'] ? 'active' : '') + '" id="ie-m' + idx + '-401k-dollar">$</button>';
      html += '<button class="' + (p['401kIsPercent'] ? 'active' : '') + '" id="ie-m' + idx + '-401k-percent">%</button>';
      html += '</div>';
      html += '</div>';
      html += '</div>';
      return html;
    }

    if (field.type === 'bonuses') {
      html += '<div class="ie-mobile-field-row">';
      html += '<span class="ie-mobile-field-label" style="margin-bottom:0.3rem;">Bonuses</span>';
      html += '<div class="ie-bonus-list" id="ie-m' + idx + '-bonus-list"></div>';
      html += '<button class="ie-add-btn" id="ie-m' + idx + '-add-bonus" style="margin-top:0.3rem;">';
      html += '<span class="ie-add-icon">+</span><span>Add Bonus</span></button>';
      html += '</div>';
      return html;
    }

    if (field.type === 'custom') {
      const suffixMap = { customPreTax: 'pretax', customTaxes: 'taxes', customPostTax: 'posttax' };
      const suffix = suffixMap[field.stateKey];
      html += '<div class="ie-mobile-field-row">';
      html += '<div class="ie-custom-list" id="ie-m' + idx + '-custom-' + suffix + '-list"></div>';
      html += '<button class="ie-add-btn" id="ie-m' + idx + '-add-' + suffix + '">';
      html += '<span class="ie-add-icon">+</span><span>Add</span></button>';
      html += '</div>';
      return html;
    }

    // Standard field
    html += '<div class="ie-mobile-field-row">';
    html += '<span class="ie-mobile-field-label">' + escHtml(field.label + annualSuffix) + '</span>';
    html += '<div class="ie-currency-input">';
    html += '<span class="ie-currency-symbol">$</span>';
    html += '<input type="number" id="ie-m' + idx + '-' + field.id + '" step="0.01" min="0" placeholder="0.00"' + valAttr(p[field.stateKey] || 0) + '>';
    html += '</div>';
    html += '</div>';

    return html;
  }

  /* ------------------------------------------------------------------
     FIELD ID MAPPING
  ------------------------------------------------------------------ */

  const FIELD_SUFFIX_MAP = {
    'base-pay': 'basePay', 'overtime': 'overtime', 'tips': 'tips',
    'commissions': 'commissions', 'other-income': 'otherIncome',
    'hourly-rate': 'hourlyRate', 'hourly-hours': 'hoursPerPeriod',
    '401k': '401k', 'hsa': 'hsa', 'health-ins': 'healthIns',
    'dental-ins': 'dentalIns', 'vision-ins': 'visionIns', 'fsa': 'fsa',
    'federal-tax': 'federalTax', 'state-tax': 'stateTax', 'local-tax': 'localTax',
    'social-security': 'socialSecurity', 'medicare': 'medicare',
    'roth-401k': 'roth401k', 'roth-ira': 'rothIra', 'life-ins': 'lifeIns',
    'disability-ins': 'disabilityIns', 'union-dues': 'unionDues', 'garnishments': 'garnishments'
  };

  function personIdxFromId(id) {
    const m = id.match(/^ie-[pm](\d+)-/);
    return m ? parseInt(m[1], 10) : -1;
  }

  /* ------------------------------------------------------------------
     BUILD & BIND — Master build function
  ------------------------------------------------------------------ */

  function buildAll() {
    const count = personCount();
    const gridWrapper = document.getElementById('ie-grid-wrapper');
    const mobileWrapper = document.getElementById('ie-mobile-stacked');

    // Set CSS custom property for column count
    if (gridWrapper) {
      gridWrapper.innerHTML = '<div class="ie-grid" id="ie-grid" style="--person-count:' + count + ';">' + buildGrid() + '</div>';
    }

    if (mobileWrapper) {
      mobileWrapper.innerHTML = buildMobileLayout();
    }

    // Adjust container width
    const main = document.getElementById('ie-container');
    if (main) main.classList.toggle('ie-single-layout', count === 1);

    // Bind all events
    bindAllInputs();

    // Build dynamic rows (bonuses + custom)
    buildBonusGridRows();
    for (let i = 0; i < count; i++) {
      buildBonusRows(i, 'ie-m');
      buildCustomRows(i, 'customPreTax', 'ie-p');
      buildCustomRows(i, 'customTaxes', 'ie-p');
      buildCustomRows(i, 'customPostTax', 'ie-p');
      buildCustomRows(i, 'customPreTax', 'ie-m');
      buildCustomRows(i, 'customTaxes', 'ie-m');
      buildCustomRows(i, 'customPostTax', 'ie-m');
    }
  }

  /* ------------------------------------------------------------------
     BIND ALL INPUTS
  ------------------------------------------------------------------ */

  function bindAllInputs() {
    const count = personCount();

    for (let i = 0; i < count; i++) {
      // Bind both desktop (ie-p) and mobile (ie-m) prefixes
      bindPersonInputs(i, 'ie-p');
      bindPersonInputs(i, 'ie-m');
    }

    // Bind section collapse toggles (desktop grid)
    for (const section of SECTIONS) {
      const header = document.getElementById('ie-section-' + section.key);
      if (header) {
        header.addEventListener('click', () => {
          collapsedSections[section.key] = !collapsedSections[section.key];
          header.classList.toggle('ie-section-collapsed');
          const rows = document.getElementById('ie-section-rows-' + section.key);
          if (rows) rows.style.display = collapsedSections[section.key] ? 'none' : '';
        });
      }
    }

    // Bind mobile section collapses
    for (let i = 0; i < count; i++) {
      for (const section of SECTIONS) {
        const mobileSection = document.getElementById('ie-m' + i + '-section-' + section.key);
        if (mobileSection) {
          const mobileHeader = mobileSection.querySelector('.ie-mobile-section-header');
          if (mobileHeader) {
            mobileHeader.addEventListener('click', () => {
              const key = 'm-' + section.key + '-' + i;
              collapsedSections[key] = !collapsedSections[key];
              mobileSection.classList.toggle('collapsed');
            });
          }
        }
      }
    }
  }

  function bindPersonInputs(idx, prefix) {
    const person = state.persons[idx];
    const pid = prefix + idx;

    // Standard currency fields
    for (const [suffix, stateKey] of Object.entries(FIELD_SUFFIX_MAP)) {
      const el = document.getElementById(pid + '-' + suffix);
      if (!el) continue;
      const handler = () => {
        person[stateKey] = parseFloat(el.value) || 0;
        syncField(idx, suffix, el.value);
        render();
      };
      el.addEventListener('input', handler);
      el.addEventListener('change', handler);
    }

    // Frequency
    const freqEl = document.getElementById(pid + '-frequency');
    if (freqEl) {
      freqEl.addEventListener('change', () => {
        person.frequency = freqEl.value;
        syncFrequency(idx, freqEl.value);
        updatePayDates(idx);
        render();
      });
    }

    // Hourly toggle
    const hourlyToggle = document.getElementById(pid + '-hourly-toggle');
    if (hourlyToggle) {
      hourlyToggle.addEventListener('change', () => {
        person.useHourly = hourlyToggle.checked;
        syncHourlyToggle(idx, hourlyToggle.checked);
        render();
      });
    }

    // 401k $/% toggle
    const dollarBtn = document.getElementById(pid + '-401k-dollar');
    const percentBtn = document.getElementById(pid + '-401k-percent');
    if (dollarBtn && percentBtn) {
      dollarBtn.addEventListener('click', () => {
        person['401kIsPercent'] = false;
        sync401kMode(idx, false);
        render();
      });
      percentBtn.addEventListener('click', () => {
        person['401kIsPercent'] = true;
        sync401kMode(idx, true);
        render();
      });
    }

    // Person name
    const nameEl = document.getElementById(pid + '-name');
    if (nameEl) {
      nameEl.addEventListener('click', () => startEditingName(idx, pid));
    }

    // Add bonus button
    const addBonusBtn = document.getElementById(pid + '-add-bonus');
    if (addBonusBtn) {
      addBonusBtn.addEventListener('click', () => {
        person.bonuses.push({ name: '', amount: 0, month: 0 });
        if (prefix === 'ie-p') {
          buildBonusGridRows();
        }
        buildMobileBonusRows();
        render();
      });
    }

    // Custom deduction add buttons
    bindCustomAddButton(idx, prefix, 'pretax', 'customPreTax');
    bindCustomAddButton(idx, prefix, 'taxes', 'customTaxes');
    bindCustomAddButton(idx, prefix, 'posttax', 'customPostTax');
  }

  function bindCustomAddButton(idx, prefix, btnSuffix, stateKey) {
    const pid = prefix + idx;
    const btn = document.getElementById(pid + '-add-' + btnSuffix);
    if (!btn) return;

    btn.addEventListener('click', () => {
      state.persons[idx][stateKey].push({ name: '', value: 0 });
      buildCustomRows(idx, stateKey, 'ie-p');
      buildCustomRows(idx, stateKey, 'ie-m');
      render();
    });
  }

  /* ------------------------------------------------------------------
     SYNC — Keep desktop and mobile inputs in sync
  ------------------------------------------------------------------ */

  function syncField(idx, suffix, value) {
    const desktopId = 'ie-p' + idx + '-' + suffix;
    const mobileId = 'ie-m' + idx + '-' + suffix;
    const desktopEl = document.getElementById(desktopId);
    const mobileEl = document.getElementById(mobileId);
    if (desktopEl && desktopEl !== document.activeElement) desktopEl.value = value;
    if (mobileEl && mobileEl !== document.activeElement) mobileEl.value = value;
  }

  function syncFrequency(idx, value) {
    ['ie-p', 'ie-m'].forEach(prefix => {
      const el = document.getElementById(prefix + idx + '-frequency');
      if (el && el !== document.activeElement) el.value = value;
    });
  }

  function syncHourlyToggle(idx, checked) {
    ['ie-p', 'ie-m'].forEach(prefix => {
      const toggle = document.getElementById(prefix + idx + '-hourly-toggle');
      if (toggle && toggle !== document.activeElement) toggle.checked = checked;
      const group = document.getElementById(prefix + idx + '-hourly-group');
      if (group) group.style.display = checked ? 'flex' : 'none';
    });
  }

  function sync401kMode(idx, isPercent) {
    ['ie-p', 'ie-m'].forEach(prefix => {
      const dollarBtn = document.getElementById(prefix + idx + '-401k-dollar');
      const percentBtn = document.getElementById(prefix + idx + '-401k-percent');
      const input = document.getElementById(prefix + idx + '-401k');
      if (dollarBtn) dollarBtn.classList.toggle('active', !isPercent);
      if (percentBtn) percentBtn.classList.toggle('active', isPercent);
      if (input) input.placeholder = isPercent ? '6' : '0.00';
    });
  }

  function updatePayDates(idx) {
    const person = state.persons[idx];
    ['ie-p', 'ie-m'].forEach(prefix => {
      const el = document.getElementById(prefix + idx + '-pay-dates');
      if (el) el.textContent = getPayPeriodDates(person.frequency);
    });
  }

  /* ------------------------------------------------------------------
     BONUS ROWS
  ------------------------------------------------------------------ */

  /**
   * Build bonus rows as proper grid rows: label in col 1, month+amount per person.
   * This rebuilds the entire bonus grid area for the desktop layout.
   */
  function buildBonusGridRows() {
    const container = document.getElementById('ie-bonus-grid-rows');
    if (!container) return;

    const count = personCount();

    // Find max bonus count across all visible persons
    let maxBonuses = 0;
    for (let i = 0; i < count; i++) {
      maxBonuses = Math.max(maxBonuses, state.persons[i].bonuses.length);
    }

    container.innerHTML = '';

    for (let bIdx = 0; bIdx < maxBonuses; bIdx++) {
      const row = document.createElement('div');
      row.className = 'ie-grid-row';
      row.style.display = 'contents';

      // Label cell — bonus name with delete button
      const labelCell = document.createElement('div');
      labelCell.className = 'ie-grid-label-cell';

      const labelWrap = document.createElement('div');
      labelWrap.className = 'ie-bonus-label-wrap';

      const nameInput = document.createElement('input');
      nameInput.type = 'text';
      nameInput.className = 'ie-bonus-name-label';
      // Use the first person's bonus name, or default
      const firstBonus = state.persons[0].bonuses[bIdx];
      const defaultName = 'Bonus ' + (bIdx + 1);
      nameInput.value = (firstBonus && firstBonus.name) ? firstBonus.name : defaultName;
      nameInput.placeholder = defaultName;

      const delBtn = document.createElement('button');
      delBtn.className = 'ie-delete-btn';
      delBtn.title = 'Remove bonus row';
      delBtn.innerHTML = '\u2715';

      labelWrap.appendChild(nameInput);
      labelWrap.appendChild(delBtn);
      labelCell.appendChild(labelWrap);
      row.appendChild(labelCell);

      // Sync name input across all persons
      nameInput.addEventListener('input', () => {
        for (let i = 0; i < count; i++) {
          if (state.persons[i].bonuses[bIdx]) {
            state.persons[i].bonuses[bIdx].name = nameInput.value;
          }
        }
        saveState();
      });

      // Delete this bonus row from all persons
      delBtn.addEventListener('click', () => {
        for (let i = 0; i < count; i++) {
          if (state.persons[i].bonuses.length > bIdx) {
            state.persons[i].bonuses.splice(bIdx, 1);
          }
        }
        buildBonusGridRows();
        buildMobileBonusRows();
        render();
      });

      // Input cells — one per person with month + amount
      for (let i = 0; i < count; i++) {
        const inputCell = document.createElement('div');
        inputCell.className = 'ie-grid-input-cell';

        const person = state.persons[i];
        // Ensure this person has a bonus at this index
        while (person.bonuses.length <= bIdx) {
          person.bonuses.push({ name: '', amount: 0, month: 0 });
        }
        const bonus = person.bonuses[bIdx];

        const cellWrap = document.createElement('div');
        cellWrap.className = 'ie-bonus-input-wrap';

        // Month selector
        const monthSelect = document.createElement('select');
        monthSelect.className = 'ie-bonus-month';
        for (let m = 0; m < 12; m++) {
          const opt = document.createElement('option');
          opt.value = m;
          opt.textContent = MONTH_NAMES[m].substring(0, 3);
          if (bonus.month === m) opt.selected = true;
          monthSelect.appendChild(opt);
        }

        // Amount input
        const amountWrap = document.createElement('div');
        amountWrap.className = 'ie-currency-input';
        const sym = document.createElement('span');
        sym.className = 'ie-currency-symbol';
        sym.textContent = '$';
        const amountInput = document.createElement('input');
        amountInput.type = 'number';
        amountInput.step = '0.01';
        amountInput.min = '0';
        amountInput.placeholder = '0.00';
        if (bonus.amount) amountInput.value = bonus.amount;
        amountWrap.appendChild(sym);
        amountWrap.appendChild(amountInput);

        cellWrap.appendChild(monthSelect);
        cellWrap.appendChild(amountWrap);
        inputCell.appendChild(cellWrap);
        row.appendChild(inputCell);

        // Bind events
        const personIdx = i;
        const bonusIdx = bIdx;
        monthSelect.addEventListener('change', () => {
          state.persons[personIdx].bonuses[bonusIdx].month = parseInt(monthSelect.value, 10);
          saveState();
        });
        amountInput.addEventListener('input', () => {
          state.persons[personIdx].bonuses[bonusIdx].amount = parseFloat(amountInput.value) || 0;
          render();
        });
      }

      container.appendChild(row);
    }
  }

  /**
   * Rebuild mobile bonus rows for all persons.
   */
  function buildMobileBonusRows() {
    const count = personCount();
    for (let i = 0; i < count; i++) {
      buildMobileBonusRowsForPerson(i);
    }
  }

  function buildMobileBonusRowsForPerson(idx) {
    const person = state.persons[idx];
    const listEl = document.getElementById('ie-m' + idx + '-bonus-list');
    if (!listEl) return;

    listEl.innerHTML = '';

    person.bonuses.forEach((bonus, bIdx) => {
      const row = document.createElement('div');
      row.className = 'ie-bonus-entry';

      const nameSpan = document.createElement('span');
      nameSpan.className = 'ie-mobile-field-label';
      nameSpan.textContent = bonus.name || ('Bonus ' + (bIdx + 1));

      const amountWrap = document.createElement('div');
      amountWrap.className = 'ie-currency-input';
      const sym = document.createElement('span');
      sym.className = 'ie-currency-symbol';
      sym.textContent = '$';
      const amountInput = document.createElement('input');
      amountInput.type = 'number';
      amountInput.step = '0.01';
      amountInput.min = '0';
      amountInput.placeholder = '0.00';
      if (bonus.amount) amountInput.value = bonus.amount;
      amountWrap.appendChild(sym);
      amountWrap.appendChild(amountInput);

      const monthSelect = document.createElement('select');
      monthSelect.className = 'ie-bonus-month';
      for (let m = 0; m < 12; m++) {
        const opt = document.createElement('option');
        opt.value = m;
        opt.textContent = MONTH_NAMES[m].substring(0, 3);
        if (bonus.month === m) opt.selected = true;
        monthSelect.appendChild(opt);
      }

      const delBtn = document.createElement('button');
      delBtn.className = 'ie-delete-btn';
      delBtn.title = 'Remove bonus';
      delBtn.innerHTML = '\u2715';

      row.appendChild(nameSpan);
      row.appendChild(monthSelect);
      row.appendChild(amountWrap);
      row.appendChild(delBtn);
      listEl.appendChild(row);

      amountInput.addEventListener('input', () => {
        person.bonuses[bIdx].amount = parseFloat(amountInput.value) || 0;
        render();
      });
      monthSelect.addEventListener('change', () => {
        person.bonuses[bIdx].month = parseInt(monthSelect.value, 10);
        saveState();
      });
      delBtn.addEventListener('click', () => {
        person.bonuses.splice(bIdx, 1);
        if (person.bonuses.length === 0) {
          person.bonuses.push({ name: '', amount: 0, month: 0 });
        }
        buildMobileBonusRowsForPerson(idx);
        render();
      });
    });
  }

  /** Legacy wrapper — called from buildAll for mobile */
  function buildBonusRows(idx, prefix) {
    if (prefix === 'ie-m') {
      buildMobileBonusRowsForPerson(idx);
    }
    // Desktop bonuses are handled by buildBonusGridRows() now
  }

  /* ------------------------------------------------------------------
     CUSTOM DEDUCTION ROWS
  ------------------------------------------------------------------ */

  function buildCustomRows(idx, stateKey, prefix) {
    const person = state.persons[idx];
    const suffixMap = { customPreTax: 'pretax', customTaxes: 'taxes', customPostTax: 'posttax' };
    const suffix = suffixMap[stateKey];
    const listEl = document.getElementById(prefix + idx + '-custom-' + suffix + '-list');
    if (!listEl) return;

    listEl.innerHTML = '';

    person[stateKey].forEach((item, cIdx) => {
      const row = document.createElement('div');
      row.className = 'ie-custom-entry';

      const nameInput = document.createElement('input');
      nameInput.type = 'text';
      nameInput.className = 'ie-custom-name';
      nameInput.placeholder = 'Name';
      nameInput.value = item.name || '';

      const valWrap = document.createElement('div');
      valWrap.className = 'ie-currency-input';
      const sym = document.createElement('span');
      sym.className = 'ie-currency-symbol';
      sym.textContent = '$';
      const valInput = document.createElement('input');
      valInput.type = 'number';
      valInput.step = '0.01';
      valInput.min = '0';
      valInput.placeholder = '0.00';
      valInput.style.fontSize = '0.78rem';
      if (item.value) valInput.value = item.value;
      valWrap.appendChild(sym);
      valWrap.appendChild(valInput);

      const delBtn = document.createElement('button');
      delBtn.className = 'ie-delete-btn';
      delBtn.title = 'Remove';
      delBtn.innerHTML = '\u2715';

      row.appendChild(nameInput);
      row.appendChild(valWrap);
      row.appendChild(delBtn);
      listEl.appendChild(row);

      nameInput.addEventListener('input', () => {
        person[stateKey][cIdx].name = nameInput.value;
        saveState();
      });

      valInput.addEventListener('input', () => {
        person[stateKey][cIdx].value = parseFloat(valInput.value) || 0;
        render();
      });

      delBtn.addEventListener('click', () => {
        person[stateKey].splice(cIdx, 1);
        buildCustomRows(idx, stateKey, 'ie-p');
        buildCustomRows(idx, stateKey, 'ie-m');
        render();
      });
    });
  }

  /* ------------------------------------------------------------------
     EDITABLE PERSON NAME
  ------------------------------------------------------------------ */

  function startEditingName(idx, pid) {
    const nameEl = document.getElementById(pid + '-name');
    if (!nameEl || nameEl.tagName === 'INPUT') return;

    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'ie-person-name-input';
    input.value = state.personNames[idx];
    input.maxLength = 20;

    nameEl.replaceWith(input);
    input.focus();
    input.select();

    function finishEdit() {
      const val = input.value.trim() || ('Person ' + (idx + 1));
      state.personNames[idx] = val;

      const newSpan = document.createElement('span');
      newSpan.className = 'ie-person-name';
      newSpan.id = pid + '-name';
      newSpan.title = 'Click to edit';
      newSpan.textContent = val;
      newSpan.addEventListener('click', () => startEditingName(idx, pid));

      input.replaceWith(newSpan);

      // Sync name to the other layout
      const otherPrefix = pid.startsWith('ie-p') ? 'ie-m' : 'ie-p';
      const otherEl = document.getElementById(otherPrefix + idx + '-name');
      if (otherEl) otherEl.textContent = val;

      saveState();
      render();
    }

    input.addEventListener('blur', finishEdit);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') input.blur();
      if (e.key === 'Escape') { input.value = state.personNames[idx]; input.blur(); }
    });
  }

  /* ------------------------------------------------------------------
     RENDERING
  ------------------------------------------------------------------ */

  function render() {
    const count = personCount();
    const isMulti = count > 1;

    // Update section totals in the grid
    for (let i = 0; i < count; i++) {
      const person = state.persons[i];
      const totals = getPersonTotals(person);

      for (const section of SECTIONS) {
        const val = totals[section.calcFn];
        // Desktop
        const el = document.getElementById('ie-p' + i + '-' + section.key + '-total');
        if (el) {
          if (section.key === 'gross') {
            el.textContent = fmt(val);
            el.className = 'ie-section-person-total positive';
          } else {
            el.textContent = val > 0 ? '-' + fmt(val) : fmt(0);
            el.className = 'ie-section-person-total' + (val > 0 ? ' negative' : '');
          }
        }
        // Mobile
        const mEl = document.getElementById('ie-m' + i + '-' + section.key + '-total');
        if (mEl) {
          if (section.key === 'gross') {
            mEl.textContent = fmt(val);
            mEl.className = 'ie-section-person-total positive';
          } else {
            mEl.textContent = val > 0 ? '-' + fmt(val) : fmt(0);
            mEl.className = 'ie-section-person-total' + (val > 0 ? ' negative' : '');
          }
        }
      }
    }

    // --- Summary section ---
    const summaryGross = document.getElementById('ie-sum-gross');
    const summaryPreTax = document.getElementById('ie-sum-pretax');
    const summaryTaxes = document.getElementById('ie-sum-taxes');
    const summaryPostTax = document.getElementById('ie-sum-posttax');
    const summaryNet = document.getElementById('ie-sum-net');
    const netPayAmount = document.getElementById('ie-net-pay-amount');
    const netPayLabel = document.getElementById('ie-net-pay-label');
    const netPaySub = document.getElementById('ie-net-pay-sub');
    const barPreTax = document.getElementById('ie-bar-pretax');
    const barTaxes = document.getElementById('ie-bar-taxes');
    const barPostTax = document.getElementById('ie-bar-posttax');
    const barNet = document.getElementById('ie-bar-net');
    const personBreakdowns = document.getElementById('ie-person-breakdowns');
    const householdCombinedLabel = document.getElementById('ie-household-combined-label');
    const viewPaycheck = document.getElementById('ie-view-paycheck');
    const viewAnnual = document.getElementById('ie-view-annual');

    if (isMulti) {
      const hh = getHouseholdTotals();

      // Per-person breakdown cards — always show per-paycheck amounts for each person
      if (personBreakdowns) {
        personBreakdowns.style.display = 'flex';
        personBreakdowns.innerHTML = '';
        for (let i = 0; i < count; i++) {
          const pp = hh.perPerson[i];
          const isAnnual = state.viewMode === 'annual';
          const freqLabel = PAY_FREQUENCIES[state.persons[i].frequency].label;
          const dG = isAnnual ? pp.grossAnnual : pp.gross;
          const dP = isAnnual ? pp.preTaxAnnual : pp.preTax;
          const dT = isAnnual ? pp.taxesAnnual : pp.taxes;
          const dPo = isAnnual ? pp.postTaxAnnual : pp.postTax;
          const dN = isAnnual ? pp.netAnnual : pp.net;

          const card = document.createElement('div');
          card.className = 'ie-person-breakdown-card';
          card.innerHTML =
            '<div class="ie-person-breakdown-header">' +
              '<span class="ie-person-breakdown-name">' + escHtml(pp.name) + ' <small style="font-weight:400;color:var(--text-muted);">(' + freqLabel + ')</small></span>' +
              '<span class="ie-person-breakdown-net">' + fmt(dN) + '</span>' +
            '</div>' +
            '<div class="ie-person-breakdown-row"><span>Gross</span><span>' + fmt(dG) + '</span></div>' +
            '<div class="ie-person-breakdown-row"><span>Pre-Tax</span><span>-' + fmt(dP) + '</span></div>' +
            '<div class="ie-person-breakdown-row"><span>Taxes</span><span>-' + fmt(dT) + '</span></div>' +
            '<div class="ie-person-breakdown-row"><span>Post-Tax</span><span>-' + fmt(dPo) + '</span></div>';
          personBreakdowns.appendChild(card);
        }
      }

      if (householdCombinedLabel) householdCombinedLabel.style.display = 'block';

      // Combined household — always use annual totals internally
      const cG = hh.grossAnnual, cP = hh.preTaxAnnual, cT = hh.taxesAnnual, cPo = hh.postTaxAnnual, cN = hh.netAnnual;

      if (state.viewMode === 'annual') {
        if (summaryGross)   summaryGross.textContent = fmt(cG);
        if (summaryPreTax)  summaryPreTax.textContent = '-' + fmt(cP);
        if (summaryTaxes)   summaryTaxes.textContent = '-' + fmt(cT);
        if (summaryPostTax) summaryPostTax.textContent = '-' + fmt(cPo);
        if (summaryNet)     summaryNet.textContent = fmt(cN);
        if (netPayAmount)   netPayAmount.textContent = fmt(cN);
        if (netPaySub)      netPaySub.textContent = fmt(cN / 12) + '/month (Household)';
      } else {
        // "Per Paycheck" view for multi-person: sum each person's per-paycheck amount directly
        let combinedGross = 0, combinedPreTax = 0, combinedTaxes = 0, combinedPostTax = 0, combinedNet = 0;
        for (let i = 0; i < count; i++) {
          const pp = hh.perPerson[i];
          combinedGross += pp.gross;
          combinedPreTax += pp.preTax;
          combinedTaxes += pp.taxes;
          combinedPostTax += pp.postTax;
          combinedNet += pp.net;
        }
        if (summaryGross)   summaryGross.textContent = fmt(combinedGross);
        if (summaryPreTax)  summaryPreTax.textContent = '-' + fmt(combinedPreTax);
        if (summaryTaxes)   summaryTaxes.textContent = '-' + fmt(combinedTaxes);
        if (summaryPostTax) summaryPostTax.textContent = '-' + fmt(combinedPostTax);
        if (summaryNet)     summaryNet.textContent = fmt(combinedNet);
        if (netPayAmount)   netPayAmount.textContent = fmt(combinedNet);
        if (netPaySub)      netPaySub.textContent = fmt(cN) + '/year (Household)';
      }

      if (netPayLabel) netPayLabel.textContent = 'Household Net Pay';
      updateBar(cG, cP, cT, cPo, barPreTax, barTaxes, barPostTax, barNet);
      if (viewPaycheck) viewPaycheck.textContent = 'Per Paycheck';
      if (viewAnnual) viewAnnual.textContent = 'Annual';

    } else {
      const person = state.persons[0];
      const totals = getPersonTotals(person);

      if (personBreakdowns) personBreakdowns.style.display = 'none';
      if (householdCombinedLabel) householdCombinedLabel.style.display = 'none';
      if (netPayLabel) netPayLabel.textContent = 'Net Pay';

      const multiplier = state.viewMode === 'annual' ? totals.periods : 1;

      if (summaryGross)   summaryGross.textContent = fmt(totals.gross * multiplier);
      if (summaryPreTax)  summaryPreTax.textContent = '-' + fmt(totals.preTax * multiplier);
      if (summaryTaxes)   summaryTaxes.textContent = '-' + fmt(totals.taxes * multiplier);
      if (summaryPostTax) summaryPostTax.textContent = '-' + fmt(totals.postTax * multiplier);
      if (summaryNet)     summaryNet.textContent = fmt(totals.net * multiplier);
      if (netPayAmount)   netPayAmount.textContent = fmt(totals.net * multiplier);

      if (netPaySub) {
        if (state.viewMode === 'paycheck') {
          netPaySub.textContent = fmt(totals.net * totals.periods) + '/year (' + PAY_FREQUENCIES[person.frequency].label + ')';
        } else {
          netPaySub.textContent = fmt(totals.net) + '/paycheck (' + PAY_FREQUENCIES[person.frequency].label + ')';
        }
      }

      updateBar(totals.gross, totals.preTax, totals.taxes, totals.postTax, barPreTax, barTaxes, barPostTax, barNet);
      if (viewPaycheck) viewPaycheck.textContent = 'Per Paycheck';
      if (viewAnnual) viewAnnual.textContent = 'Annual';
    }

    // Bridge: write annual household net pay to fire-app-data so DTFO and other modules read it
    try {
      var hh2 = getHouseholdTotals();
      var annualNet = Math.round(hh2.netAnnual);
      if (annualNet > 0) {
        var appData = JSON.parse(localStorage.getItem('fire-app-data') || '{}');
        appData.incomeGross = annualNet;
        localStorage.setItem('fire-app-data', JSON.stringify(appData));
      }
    } catch(e) {}

    saveState();
  }

  function updateBar(gross, preTax, taxes, postTax, bPT, bT, bPoT, bN) {
    if (gross > 0) {
      const pPT = (preTax / gross) * 100;
      const pT = (taxes / gross) * 100;
      const pPoT = (postTax / gross) * 100;
      const pN = Math.max(0, 100 - pPT - pT - pPoT);
      if (bPT) bPT.style.width = pPT + '%';
      if (bT) bT.style.width = pT + '%';
      if (bPoT) bPoT.style.width = pPoT + '%';
      if (bN) bN.style.width = pN + '%';
    } else {
      if (bPT) bPT.style.width = '0%';
      if (bT) bT.style.width = '0%';
      if (bPoT) bPoT.style.width = '0%';
      if (bN) bN.style.width = '100%';
    }
  }

  /* ------------------------------------------------------------------
     ENTRY MODE TOGGLE
  ------------------------------------------------------------------ */

  function initEntryModeToggle() {
    const btnPaycheck = document.getElementById('ie-entry-paycheck');
    const btnAnnual = document.getElementById('ie-entry-annual');
    if (!btnPaycheck || !btnAnnual) return;

    const btns = [btnPaycheck, btnAnnual];
    btns.forEach((btn) => {
      btn.addEventListener('click', () => {
        state.entryMode = btn.dataset.mode;
        btns.forEach((b) => b.classList.toggle('active', b.dataset.mode === state.entryMode));
        buildAll();
        render();
      });
    });
  }

  /* ------------------------------------------------------------------
     VIEW MODE TOGGLE
  ------------------------------------------------------------------ */

  function initViewModeToggle() {
    const btnPaycheck = document.getElementById('ie-view-paycheck');
    const btnAnnual = document.getElementById('ie-view-annual');
    if (!btnPaycheck || !btnAnnual) return;

    const btns = [btnPaycheck, btnAnnual];
    btns.forEach((btn) => {
      btn.addEventListener('click', () => {
        state.viewMode = btn.dataset.view;
        btns.forEach((b) => b.classList.toggle('active', b.dataset.view === state.viewMode));
        render();
      });
    });
  }

  /* ------------------------------------------------------------------
     HOUSEHOLD TYPE SELECTOR
  ------------------------------------------------------------------ */

  function initHouseholdSelector() {
    const cards = document.querySelectorAll('.ie-household-card');

    cards.forEach((card) => {
      card.addEventListener('click', () => {
        const newType = card.dataset.type;
        const oldType = state.householdType;

        if (PERSON_COUNT[newType] < PERSON_COUNT[oldType]) {
          const hiddenNames = [];
          for (let i = PERSON_COUNT[newType]; i < PERSON_COUNT[oldType]; i++) {
            hiddenNames.push(state.personNames[i]);
          }
          showToast(hiddenNames.join(' & ') + ' data kept but hidden.', 'info');
        }

        state.householdType = newType;
        cards.forEach((c) => c.classList.toggle('active', c.dataset.type === newType));

        buildAll();
        render();
      });
    });

    cards.forEach((c) => c.classList.toggle('active', c.dataset.type === state.householdType));
  }

  /* ------------------------------------------------------------------
     THEME TOGGLE
  ------------------------------------------------------------------ */

  function initTheme() {
    const saved = localStorage.getItem('fire_theme');
    if (saved === 'dark') {
      document.documentElement.setAttribute('data-theme', 'dark');
    } else if (saved === 'light') {
      document.documentElement.removeAttribute('data-theme');
    } else if (window.matchMedia('(prefers-color-scheme: dark)').matches) {
      document.documentElement.setAttribute('data-theme', 'dark');
    }

    const themeToggle = document.getElementById('ie-theme-toggle');
    if (themeToggle) {
      updateThemeIcon(themeToggle);
      themeToggle.addEventListener('click', () => {
        const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
        if (isDark) {
          document.documentElement.removeAttribute('data-theme');
          localStorage.setItem('fire_theme', 'light');
        } else {
          document.documentElement.setAttribute('data-theme', 'dark');
          localStorage.setItem('fire_theme', 'dark');
        }
        updateThemeIcon(themeToggle);
      });
    }
  }

  function updateThemeIcon(btn) {
    if (!btn) return;
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    btn.querySelector('span').textContent = isDark ? '\u2600\uFE0F' : '\uD83C\uDF19';
  }

  /* ------------------------------------------------------------------
     TOAST NOTIFICATIONS
  ------------------------------------------------------------------ */

  function showToast(message, type) {
    type = type || 'info';
    const container = document.getElementById('ie-toast-container');
    if (!container) return;

    const toast = document.createElement('div');
    toast.className = 'ie-toast ' + type;
    const icon = type === 'success' ? '\u2713' : type === 'error' ? '\u2715' : '\u2139';
    toast.innerHTML = '<span>' + icon + '</span> <span>' + escHtml(message) + '</span>';
    container.appendChild(toast);

    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateX(20px)';
      toast.style.transition = 'all 300ms ease';
      setTimeout(() => toast.remove(), 300);
    }, 4000);
  }

  /* ------------------------------------------------------------------
     INITIALIZATION
  ------------------------------------------------------------------ */

  function init() {
    loadState();

    // Restore entry mode toggle state
    const entryPaycheck = document.getElementById('ie-entry-paycheck');
    const entryAnnual = document.getElementById('ie-entry-annual');
    if (state.entryMode === 'annual') {
      if (entryPaycheck) entryPaycheck.classList.remove('active');
      if (entryAnnual) entryAnnual.classList.add('active');
    }

    // Restore view mode toggle state
    const viewPaycheck = document.getElementById('ie-view-paycheck');
    const viewAnnual = document.getElementById('ie-view-annual');
    if (state.viewMode === 'annual') {
      if (viewPaycheck) viewPaycheck.classList.remove('active');
      if (viewAnnual) viewAnnual.classList.add('active');
    }

    // Build the grid + mobile layout
    buildAll();

    // Init global controls
    initEntryModeToggle();
    initViewModeToggle();
    initHouseholdSelector();
    initTheme();

    // Initial render
    render();

    console.log('Income & Expenses module initialized (shared-label grid layout).');
    initYnabImport();
  }

  // Auto-init
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  /* ------------------------------------------------------------------
     YNAB IMPORT INTEGRATION
  ------------------------------------------------------------------ */

  function initYnabImport() {
    var YNAB_KEY = 'ynab-import-transactions';
    var btn = document.getElementById('ie-ynab-import-btn');
    if (!btn) return;

    var transactions = null;
    try { transactions = JSON.parse(localStorage.getItem(YNAB_KEY)); } catch (e) {}
    if (!transactions || transactions.length === 0) return;

    btn.hidden = false;

    btn.addEventListener('click', function() { showYnabModal(transactions); });

    document.getElementById('ie-ynab-cancel-btn').addEventListener('click', function() {
      document.getElementById('ie-ynab-modal').hidden = true;
    });
    document.getElementById('ie-ynab-modal-cancel').addEventListener('click', function() {
      document.getElementById('ie-ynab-modal').hidden = true;
    });
    document.getElementById('ie-ynab-apply-btn').addEventListener('click', function() {
      var ok = applyYnabSelections();
      if (ok) document.getElementById('ie-ynab-modal').hidden = true;
    });

    // Click outside modal to close
    document.getElementById('ie-ynab-modal').addEventListener('click', function(e) {
      if (e.target === this) this.hidden = true;
    });
  }

  function parseYnabDate(str) {
    var p = (str || '').split('/');
    if (p.length === 3) return new Date(p[2], p[0] - 1, p[1]).getTime();
    var ts = new Date(str).getTime();
    return isNaN(ts) ? null : ts;
  }

  function showYnabModal(transactions) {
    var timestamps = transactions.map(function(t) { return parseYnabDate(t.date); }).filter(Boolean);
    var minDate = timestamps.length ? new Date(Math.min.apply(null, timestamps)) : new Date();
    var maxDate = timestamps.length ? new Date(Math.max.apply(null, timestamps)) : new Date();
    var months = Math.max(1, Math.round((maxDate - minDate) / (1000 * 60 * 60 * 24 * 30.44)));

    document.getElementById('ie-ynab-modal-range').textContent =
      'Data range: ' + minDate.toLocaleDateString() + ' \u2013 ' + maxDate.toLocaleDateString() +
      ' (' + months + ' month' + (months !== 1 ? 's' : '') + ' of data)';

    // Load category map to exclude Income-tagged rows
    var catMap = {};
    try { catMap = JSON.parse(localStorage.getItem('ynab-expense-categories') || '{}'); } catch(e) {}

    var groups = {};
    transactions.forEach(function(t) {
      if ((t.amountNum || 0) <= 0) return;
      var ieCat = catMap[t.expenseType] || 'Expense';
      if (ieCat === 'Income' || ieCat === 'Asset Purchase' || ieCat === 'Debt Payment') return;
      var g = t.expenseGroup || t.expenseType || 'Uncategorized';
      groups[g] = (groups[g] || 0) + t.amountNum;
    });

    var listEl = document.getElementById('ie-ynab-group-list');
    listEl.innerHTML = '';

    if (Object.keys(groups).length === 0) {
      listEl.innerHTML = '<p style="color:#92400e;font-size:0.83rem;padding:10px 0;">No expense transactions found. All rows may be tagged as Income or have $0 amounts. Check your Categorize Expense Types in YNAB Import.</p>';
    }

    Object.keys(groups).sort().forEach(function(g) {
      var monthly = (groups[g] / months).toFixed(2);
      var row = document.createElement('div');
      row.style.cssText = 'display:flex;align-items:center;gap:10px;padding:8px 0;border-bottom:1px solid var(--border);font-size:0.85rem;';
      row.innerHTML =
        '<span style="flex:1;font-weight:600;color:var(--text-primary);">' + g + '</span>' +
        '<span style="min-width:90px;text-align:right;color:var(--text-secondary);">$' + monthly + '/mo</span>' +
        '<select data-group="' + g + '" data-monthly="' + monthly + '" ' +
          'style="padding:4px 8px;border:1px solid var(--border);border-radius:6px;font-size:0.8rem;background:var(--bg-secondary);color:var(--text-primary);font-family:inherit;">' +
          '<option value="skip">Skip</option>' +
          '<option value="essential">Essential</option>' +
          '<option value="discretionary">Discretionary</option>' +
        '</select>';
      listEl.appendChild(row);
    });

    document.getElementById('ie-ynab-modal').hidden = false;
  }

  function applyYnabSelections() {
    var essential = 0, discretionary = 0;
    document.querySelectorAll('#ie-ynab-group-list select').forEach(function(sel) {
      var monthly = parseFloat(sel.getAttribute('data-monthly')) || 0;
      if (sel.value === 'essential') essential += monthly;
      else if (sel.value === 'discretionary') discretionary += monthly;
    });

    if (essential === 0 && discretionary === 0) {
      showToast('Nothing selected \u2014 set at least one group to Essential or Discretionary.', 'warn');
      return false;
    }

    try {
      var appData = JSON.parse(localStorage.getItem('fire-app-data')) || {};
      if (essential > 0) appData.monthlyEssentialExpenses = Math.round(essential);
      if (discretionary > 0) appData.monthlyDiscretionaryExpenses = Math.round(discretionary);
      localStorage.setItem('fire-app-data', JSON.stringify(appData));
    } catch (e) {}

    var msg = 'Applied to FIRE Sandbox \u2014 ';
    if (essential > 0) msg += 'Essential $' + Math.round(essential) + '/mo';
    if (discretionary > 0) msg += (essential > 0 ? ', ' : '') + 'Discretionary $' + Math.round(discretionary) + '/mo';
    msg += '. Open the FIRE Sandbox to see updated projections.';
    showToast(msg, 'success');
    return true;
  }

  /* ------------------------------------------------------------------
     PUBLIC API
  ------------------------------------------------------------------ */

  window.IncomeExpenses = {
    init: init,
    getState: function () { return JSON.parse(JSON.stringify(state)); },
    getPersonTotals: getPersonTotals,
    getHouseholdTotals: getHouseholdTotals,
    render: render,
    fmt: fmt,
    showToast: showToast,
    initYnabImport: initYnabImport,
    showYnabModal: showYnabModal,
    applyYnabSelections: applyYnabSelections
  };

})();
