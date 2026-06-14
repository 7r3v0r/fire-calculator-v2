// ============================================================================
// Retirement Builder — Onboarding Wizard
// A magical, step-by-step guide to building your retirement expense budget
// ============================================================================
window.RetirementWizard = (function() {
  'use strict';

  var currentStep = 0;
  var totalSteps = 5;
  var overlayEl = null;
  var stylesInjected = false;

  // Wizard data store — populated as user progresses
  var wizardData = {
    currentAge: 30,
    lifeExpectancy: 90,
    expenses: {
      housing: 1800,
      food: 600,
      healthcare: 500,
      utilities: 350,
      transportation: 400,
      personal: 200,
      entertainment: 300,
      travel: 200,
      subscriptions: 100,
      gifts: 100,
      misc: 150
    },
    fireType: 'regular',
    baristaIncome: 1500
  };

  // FIRE type definitions
  var fireTypes = [
    { key: 'lean',    emoji: '\uD83E\uDEB5', name: 'Lean FIRE',    mult: 0.6, desc: 'Live frugally on 60% of your planned expenses. Maximum savings rate, minimal lifestyle.' },
    { key: 'regular', emoji: '\uD83D\uDD25', name: 'Regular FIRE', mult: 1.0, desc: 'Cover your full planned expenses. The classic path to financial independence.' },
    { key: 'fat',     emoji: '\uD83C\uDFAF', name: 'Fat FIRE',     mult: 1.5, desc: 'Live lavishly on 150% of expenses. More cushion, more comfort, bigger number.' },
    { key: 'barista', emoji: '\u2615',        name: 'Barista FIRE', mult: 0.8, desc: 'Semi-retire with part-time work covering some expenses. Best of both worlds.' },
    { key: 'coast',   emoji: '\uD83C\uDF0A',  name: 'Coast FIRE',  mult: 1.0, desc: 'Save enough early, then let compounding do the rest. Coast to retirement.' }
  ];

  // ============================================================================
  // CSS injection
  // ============================================================================
  function injectStyles() {
    if (stylesInjected) return;
    stylesInjected = true;

    var css = '' +
      /* Overlay */
      '.wizard-overlay {' +
        'position: fixed; inset: 0;' +
        'background: rgba(0,0,0,0.6);' +
        'display: flex; align-items: center; justify-content: center;' +
        'z-index: 2000;' +
        'backdrop-filter: blur(4px);' +
        'opacity: 0; transition: opacity 0.3s ease;' +
      '}' +
      '.wizard-overlay.visible { opacity: 1; }' +

      /* Card */
      '.wizard-card {' +
        'background: linear-gradient(135deg, #fffbf0 0%, #fff 50%, #faf5eb 100%);' +
        'border-radius: 16px; padding: 32px;' +
        'max-width: 640px; width: 95%; max-height: 85vh;' +
        'overflow-y: auto; position: relative;' +
        'box-shadow: 0 24px 80px rgba(0,0,0,0.25);' +
        'transform: scale(0.95); transition: transform 0.3s ease;' +
      '}' +
      '.wizard-overlay.visible .wizard-card { transform: scale(1); }' +

      /* Progress bar */
      '.wizard-progress {' +
        'display: flex; align-items: center; justify-content: center;' +
        'gap: 0; margin-bottom: 28px; position: relative;' +
      '}' +
      '.wizard-progress-line {' +
        'position: absolute; top: 50%; left: 15%; right: 15%;' +
        'height: 2px; background: #e7e5e4;' +
        'transform: translateY(-50%); z-index: 0;' +
      '}' +
      '.wizard-dot-wrap {' +
        'display: flex; align-items: center; justify-content: center;' +
        'flex: 1; z-index: 1;' +
      '}' +
      '.wizard-dot {' +
        'width: 12px; height: 12px; border-radius: 50%;' +
        'background: #e7e5e4; border: 2px solid #e7e5e4;' +
        'transition: all 0.3s ease; position: relative;' +
      '}' +
      '.wizard-dot.active {' +
        'background: #f59e0b; border-color: #f59e0b;' +
        'box-shadow: 0 0 0 4px rgba(245,158,11,0.2);' +
        'animation: wizardDotPulse 1.5s ease-in-out infinite;' +
      '}' +
      '.wizard-dot.completed {' +
        'background: #22c55e; border-color: #22c55e;' +
      '}' +
      '@keyframes wizardDotPulse {' +
        '0%, 100% { box-shadow: 0 0 0 4px rgba(245,158,11,0.2); }' +
        '50% { box-shadow: 0 0 0 8px rgba(245,158,11,0.1); }' +
      '}' +

      /* Step indicator */
      '.wizard-step-label {' +
        'text-align: center; font-size: 0.72rem; color: #57534e;' +
        'margin-bottom: 8px; letter-spacing: 0.05em;' +
        'text-transform: uppercase; font-weight: 500;' +
      '}' +

      /* Wizard character */
      '.wizard-character {' +
        'font-size: 3.5rem; line-height: 1;' +
        'margin-bottom: 12px; text-align: center;' +
      '}' +

      /* Step content area */
      '.wizard-step-content {' +
        'animation: wizardSlideIn 0.3s ease both;' +
      '}' +
      '@keyframes wizardSlideIn {' +
        'from { opacity: 0; transform: translateX(30px); }' +
        'to { opacity: 1; transform: translateX(0); }' +
      '}' +

      /* Heading */
      '.wizard-heading {' +
        'font-size: 1.35rem; font-weight: 700; color: #1c1917;' +
        'text-align: center; margin-bottom: 6px; letter-spacing: -0.01em;' +
      '}' +
      '.wizard-subheading {' +
        'font-size: 0.88rem; color: #57534e; text-align: center;' +
        'margin-bottom: 24px; line-height: 1.5;' +
      '}' +

      /* Tip box */
      '.wizard-tip {' +
        'background: rgba(245,158,11,0.08);' +
        'border: 1px solid rgba(245,158,11,0.2);' +
        'border-radius: 10px; padding: 12px 16px;' +
        'margin-top: 20px; font-size: 0.82rem;' +
        'color: #57534e; display: flex; gap: 8px;' +
        'align-items: flex-start; line-height: 1.5;' +
        'background-image: url("data:image/svg+xml,' +
          '%3Csvg width=\'60\' height=\'60\' viewBox=\'0 0 60 60\' xmlns=\'http://www.w3.org/2000/svg\'%3E' +
          '%3Cpath d=\'M30 5 L33 25 L40 10 Z\' fill=\'%23f59e0b\' opacity=\'0.03\'/%3E%3C/svg%3E");' +
      '}' +
      '.wizard-tip-icon {' +
        'font-size: 1.3rem; flex-shrink: 0; line-height: 1;' +
      '}' +

      /* Form elements inside wizard */
      '.wizard-form-group {' +
        'margin-bottom: 16px;' +
      '}' +
      '.wizard-form-label {' +
        'display: block; font-size: 0.82rem; font-weight: 500;' +
        'color: #57534e; margin-bottom: 5px;' +
      '}' +
      '.wizard-input {' +
        'width: 100%; padding: 8px 12px; font-family: inherit;' +
        'font-size: 0.85rem; font-weight: 500;' +
        'border: 1px solid #e7e5e4; border-radius: 8px;' +
        'background: #fff; color: #1c1917; outline: none;' +
        'transition: border-color 0.2s ease, box-shadow 0.2s ease;' +
      '}' +
      '.wizard-input:focus {' +
        'border-color: #f59e0b;' +
        'box-shadow: 0 0 0 3px rgba(245,158,11,0.12);' +
      '}' +

      /* Slider in wizard */
      '.wizard-slider-row {' +
        'display: flex; align-items: center; gap: 12px; margin-bottom: 14px;' +
      '}' +
      '.wizard-slider-label {' +
        'font-size: 0.82rem; font-weight: 500; color: #57534e;' +
        'min-width: 130px; flex-shrink: 0;' +
      '}' +
      '.wizard-slider {' +
        '-webkit-appearance: none; appearance: none;' +
        'flex: 1; height: 6px; border-radius: 3px;' +
        'background: #e7e5e4; outline: none;' +
      '}' +
      '.wizard-slider::-webkit-slider-thumb {' +
        '-webkit-appearance: none; appearance: none;' +
        'width: 18px; height: 18px; border-radius: 50%;' +
        'background: #f59e0b; cursor: pointer;' +
        'box-shadow: 0 1px 4px rgba(0,0,0,0.15);' +
      '}' +
      '.wizard-slider::-moz-range-thumb {' +
        'width: 18px; height: 18px; border: none; border-radius: 50%;' +
        'background: #f59e0b; cursor: pointer;' +
      '}' +
      '.wizard-slider-value {' +
        'font-size: 0.9rem; font-weight: 600; color: #f59e0b;' +
        'min-width: 36px; text-align: right;' +
      '}' +
      '.wizard-number-input {' +
        'width: 90px; padding: 6px 10px; font-size: 0.95rem; font-weight: 600;' +
        'font-family: inherit; border: 1px solid #e7e5e4; border-radius: 8px;' +
        'background: #fafaf9; color: #1c1917; text-align: center; outline: none;' +
        'transition: border-color 0.2s ease, box-shadow 0.2s ease;' +
      '}' +
      '.wizard-number-input:focus {' +
        'border-color: #f59e0b; box-shadow: 0 0 0 3px rgba(245,158,11,0.15);' +
      '}' +

      /* Expense groups */
      '.wizard-expense-group {' +
        'margin-bottom: 18px;' +
      '}' +
      '.wizard-expense-group-title {' +
        'font-size: 0.78rem; font-weight: 600; color: #1c1917;' +
        'text-transform: uppercase; letter-spacing: 0.04em;' +
        'margin-bottom: 8px; padding-bottom: 4px;' +
        'border-bottom: 1px solid rgba(0,0,0,0.06);' +
      '}' +
      '.wizard-expense-row {' +
        'display: flex; align-items: center; gap: 10px;' +
        'margin-bottom: 6px;' +
      '}' +
      '.wizard-expense-label {' +
        'flex: 1; font-size: 0.84rem; color: #1c1917;' +
      '}' +
      '.wizard-currency-wrap {' +
        'position: relative; width: 120px; flex-shrink: 0;' +
      '}' +
      '.wizard-currency-prefix {' +
        'position: absolute; left: 10px; top: 50%;' +
        'transform: translateY(-50%); font-size: 0.8rem;' +
        'color: #57534e; pointer-events: none; font-weight: 500;' +
      '}' +
      '.wizard-currency-input {' +
        'width: 100%; padding: 6px 10px 6px 22px;' +
        'font-family: inherit; font-size: 0.84rem; font-weight: 500;' +
        'border: 1px solid #e7e5e4; border-radius: 8px;' +
        'background: #fff; color: #1c1917; text-align: right;' +
        'outline: none; transition: border-color 0.2s ease;' +
      '}' +
      '.wizard-currency-input:focus {' +
        'border-color: #f59e0b;' +
        'box-shadow: 0 0 0 3px rgba(245,158,11,0.12);' +
      '}' +
      '.wizard-group-subtotal {' +
        'text-align: right; font-size: 0.78rem; color: #57534e;' +
        'margin-top: 4px; padding-right: 4px;' +
      '}' +
      '.wizard-running-total {' +
        'background: linear-gradient(135deg, #1c1917, #292524);' +
        'color: #fff; border-radius: 10px; padding: 12px 16px;' +
        'display: flex; justify-content: space-between;' +
        'align-items: center; margin-top: 16px; font-size: 0.88rem;' +
      '}' +
      '.wizard-running-total .wizard-total-value {' +
        'font-weight: 700; color: #f59e0b;' +
      '}' +

      /* FIRE type cards */
      '.wizard-fire-grid {' +
        'display: grid; grid-template-columns: 1fr 1fr; gap: 10px;' +
        'margin-bottom: 16px;' +
      '}' +
      '.wizard-fire-card {' +
        'border: 2px solid #e7e5e4; border-radius: 12px;' +
        'padding: 14px; cursor: pointer;' +
        'transition: all 0.2s ease; background: #fff;' +
      '}' +
      '.wizard-fire-card:last-child:nth-child(odd) {' +
        'grid-column: 1 / -1; max-width: 50%; justify-self: center;' +
      '}' +
      '.wizard-fire-card:hover {' +
        'border-color: #d6d3d1;' +
        'box-shadow: 0 4px 12px rgba(0,0,0,0.08);' +
      '}' +
      '.wizard-fire-card.selected {' +
        'border-color: #f59e0b;' +
        'background: linear-gradient(135deg, rgba(245,158,11,0.06), rgba(249,115,22,0.04));' +
        'box-shadow: 0 0 0 3px rgba(245,158,11,0.1);' +
      '}' +
      '.wizard-fire-card-emoji {' +
        'font-size: 1.8rem; margin-bottom: 4px;' +
      '}' +
      '.wizard-fire-card-name {' +
        'font-size: 0.88rem; font-weight: 600; color: #1c1917;' +
        'margin-bottom: 4px;' +
      '}' +
      '.wizard-fire-card-mult {' +
        'font-size: 0.72rem; color: #f59e0b; font-weight: 600;' +
        'margin-bottom: 4px;' +
      '}' +
      '.wizard-fire-card-desc {' +
        'font-size: 0.76rem; color: #57534e; line-height: 1.4;' +
      '}' +

      /* Barista income in wizard */
      '.wizard-barista-income {' +
        'margin-top: 14px; padding: 14px;' +
        'background: rgba(245,158,11,0.06); border-radius: 10px;' +
        'border: 1px solid rgba(245,158,11,0.15);' +
        'display: none;' +
      '}' +
      '.wizard-barista-income.visible { display: block; }' +
      '.wizard-barista-label {' +
        'font-size: 0.82rem; font-weight: 500; color: #57534e;' +
        'margin-bottom: 6px; display: block;' +
      '}' +

      /* Final reveal */
      '.wizard-reveal-number {' +
        'font-size: 3rem; font-weight: 800; color: #f59e0b;' +
        'text-align: center; margin: 24px 0 8px;' +
        'letter-spacing: -0.02em; position: relative;' +
        'animation: countUpFade 0.6s ease both;' +
      '}' +
      '@keyframes countUpFade {' +
        'from { opacity: 0; transform: translateY(20px); }' +
        'to { opacity: 1; transform: translateY(0); }' +
      '}' +
      '.wizard-reveal-subtitle {' +
        'font-size: 0.92rem; color: #57534e; text-align: center;' +
        'margin-bottom: 20px; line-height: 1.5;' +
      '}' +
      '.wizard-reveal-breakdown {' +
        'background: rgba(0,0,0,0.04); border-radius: 10px;' +
        'padding: 14px 18px; margin: 16px 0;' +
        'font-size: 0.84rem; color: #57534e; line-height: 1.7;' +
        'text-align: center;' +
      '}' +
      '.wizard-reveal-breakdown code {' +
        'background: rgba(245,158,11,0.12); padding: 2px 6px;' +
        'border-radius: 4px; font-size: 0.82rem;' +
        'color: #1c1917; font-weight: 600;' +
      '}' +

      /* Sparkle particles */
      '.wizard-sparkle-container {' +
        'position: relative; display: inline-block;' +
      '}' +
      '.sparkle {' +
        'position: absolute; font-size: 1.5rem;' +
        'animation: sparkle 1.5s ease-in-out infinite;' +
        'pointer-events: none;' +
      '}' +
      '@keyframes sparkle {' +
        '0%, 100% { opacity: 0; transform: scale(0.5) rotate(0deg); }' +
        '50% { opacity: 1; transform: scale(1) rotate(180deg); }' +
      '}' +

      /* Stars on final step */
      '.wizard-stars {' +
        'position: absolute; inset: 0; pointer-events: none; overflow: hidden;' +
      '}' +
      '.wizard-star {' +
        'position: absolute; font-size: 1rem;' +
        'animation: wizardStarFloat 3s ease-in-out infinite;' +
        'opacity: 0;' +
      '}' +
      '@keyframes wizardStarFloat {' +
        '0% { opacity: 0; transform: translateY(20px) scale(0.5); }' +
        '30% { opacity: 1; }' +
        '100% { opacity: 0; transform: translateY(-40px) scale(0.3); }' +
      '}' +

      /* Buttons */
      '.wizard-btn-row {' +
        'display: flex; justify-content: space-between;' +
        'align-items: center; margin-top: 24px; gap: 12px;' +
      '}' +
      '.wizard-btn-primary {' +
        'background: linear-gradient(135deg, #f59e0b, #f97316);' +
        'color: #fff; border: none; border-radius: 10px;' +
        'padding: 10px 24px; font-family: inherit;' +
        'font-size: 0.88rem; font-weight: 600; cursor: pointer;' +
        'transition: all 0.2s ease; box-shadow: 0 2px 8px rgba(245,158,11,0.3);' +
      '}' +
      '.wizard-btn-primary:hover {' +
        'transform: translateY(-1px);' +
        'box-shadow: 0 4px 16px rgba(245,158,11,0.4);' +
      '}' +
      '.wizard-btn-secondary {' +
        'background: transparent; color: #57534e;' +
        'border: 1px solid #e7e5e4; border-radius: 10px;' +
        'padding: 10px 20px; font-family: inherit;' +
        'font-size: 0.85rem; font-weight: 500; cursor: pointer;' +
        'transition: all 0.2s ease;' +
      '}' +
      '.wizard-btn-secondary:hover {' +
        'background: #f5f5f4; border-color: #d6d3d1;' +
      '}' +
      '.wizard-skip-link {' +
        'display: block; text-align: center; margin-top: 16px;' +
        'font-size: 0.78rem; color: #a8a29e; cursor: pointer;' +
        'background: none; border: none; font-family: inherit;' +
        'text-decoration: underline; text-decoration-color: transparent;' +
        'transition: all 0.2s ease;' +
      '}' +
      '.wizard-skip-link:hover {' +
        'color: #57534e; text-decoration-color: #57534e;' +
      '}' +

      /* Restart wizard button on main page */
      '.wizard-restart-btn {' +
        'display: flex; align-items: center; justify-content: center;' +
        'gap: 8px; margin: 32px auto 0; padding: 10px 20px;' +
        'background: transparent; border: 1px dashed #d6d3d1;' +
        'border-radius: 10px; font-family: inherit;' +
        'font-size: 0.82rem; color: #78716c; cursor: pointer;' +
        'transition: all 0.2s ease; max-width: 300px; width: 100%;' +
      '}' +
      '.wizard-restart-btn:hover {' +
        'background: rgba(245,158,11,0.06);' +
        'border-color: #f59e0b; color: #f59e0b;' +
      '}' +
      '.wizard-restart-btn .wizard-restart-emoji {' +
        'font-size: 1.2rem;' +
      '}' +

      /* Responsive */
      '@media (max-width: 600px) {' +
        '.wizard-card { padding: 20px; }' +
        '.wizard-heading { font-size: 1.15rem; }' +
        '.wizard-reveal-number { font-size: 2.2rem; }' +
        '.wizard-fire-grid { grid-template-columns: 1fr; }' +
        '.wizard-fire-card:last-child:nth-child(odd) { max-width: 100%; }' +
        '.wizard-slider-row { flex-wrap: wrap; }' +
        '.wizard-slider-label { min-width: 100%; margin-bottom: 2px; }' +
      '}';

    var style = document.createElement('style');
    style.id = 'wizard-styles';
    style.textContent = css;
    document.head.appendChild(style);
  }

  // ============================================================================
  // Utility helpers
  // ============================================================================
  function fmtCurrency(n) {
    return '$' + Math.round(n).toLocaleString('en-US');
  }

  function parseCurrencyVal(str) {
    if (typeof str === 'number') return str;
    return parseInt(String(str).replace(/[^0-9.-]/g, ''), 10) || 0;
  }

  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function(k) {
        if (k === 'className') node.className = attrs[k];
        else if (k === 'style' && typeof attrs[k] === 'object') {
          Object.keys(attrs[k]).forEach(function(s) { node.style[s] = attrs[k][s]; });
        }
        else if (k.indexOf('on') === 0) node.addEventListener(k.slice(2).toLowerCase(), attrs[k]);
        else if (k === 'htmlContent') node.innerHTML = attrs[k];
        else node.setAttribute(k, attrs[k]);
      });
    }
    if (children) {
      if (!Array.isArray(children)) children = [children];
      children.forEach(function(c) {
        if (typeof c === 'string') node.appendChild(document.createTextNode(c));
        else if (c) node.appendChild(c);
      });
    }
    return node;
  }

  // ============================================================================
  // Expense group definitions
  // ============================================================================
  var expenseGroups = [
    {
      title: '\uD83C\uDFE0 The Big Three',
      items: [
        { key: 'housing',    label: 'Housing',    default: 1800 },
        { key: 'food',       label: 'Food',       default: 600 },
        { key: 'healthcare', label: 'Healthcare', default: 500 }
      ]
    },
    {
      title: '\u26A1 Daily Living',
      items: [
        { key: 'utilities',      label: 'Utilities',      default: 350 },
        { key: 'transportation', label: 'Transportation', default: 400 },
        { key: 'personal',       label: 'Personal',       default: 200 }
      ]
    },
    {
      title: '\uD83C\uDF89 Fun Stuff',
      items: [
        { key: 'entertainment',  label: 'Entertainment',  default: 300 },
        { key: 'travel',         label: 'Travel',         default: 200 },
        { key: 'subscriptions',  label: 'Subscriptions',  default: 100 }
      ]
    },
    {
      title: '\uD83D\uDCE6 Other',
      items: [
        { key: 'gifts', label: 'Gifts',         default: 100 },
        { key: 'misc',  label: 'Miscellaneous', default: 150 }
      ]
    }
  ];

  // ============================================================================
  // Progress bar
  // ============================================================================
  function renderProgress() {
    var container = el('div', { className: 'wizard-progress' });
    container.appendChild(el('div', { className: 'wizard-progress-line' }));
    for (var i = 0; i < totalSteps; i++) {
      var cls = 'wizard-dot';
      if (i < currentStep) cls += ' completed';
      else if (i === currentStep) cls += ' active';
      var wrap = el('div', { className: 'wizard-dot-wrap' });
      wrap.appendChild(el('div', { className: cls }));
      container.appendChild(wrap);
    }
    return container;
  }

  // ============================================================================
  // Step 1: Welcome
  // ============================================================================
  function renderStep1() {
    var content = el('div', { className: 'wizard-step-content' });
    content.appendChild(el('div', { className: 'wizard-character' }, '\uD83E\uDDD9\u200D\u2642\uFE0F'));
    content.appendChild(el('h2', { className: 'wizard-heading' }, 'Welcome, Future Retiree!'));
    content.appendChild(el('p', { className: 'wizard-subheading' },
      "I'm your FIRE Wizard! Let's figure out how much you need to save for retirement. It takes about 2 minutes."
    ));

    var btnRow = el('div', { className: 'wizard-btn-row', style: { justifyContent: 'center' } });
    btnRow.appendChild(el('button', {
      className: 'wizard-btn-primary',
      onClick: function() { nextStep(); }
    }, "Let's Begin \u2192"));
    content.appendChild(btnRow);

    content.appendChild(el('button', {
      className: 'wizard-skip-link',
      onClick: function() { hide(); }
    }, 'Skip wizard'));

    return content;
  }

  // ============================================================================
  // Step 2: About You
  // ============================================================================
  function renderStep2() {
    var content = el('div', { className: 'wizard-step-content' });
    content.appendChild(el('div', { className: 'wizard-character' }, '\uD83D\uDD2E'));
    content.appendChild(el('h2', { className: 'wizard-heading' }, 'Tell me about yourself'));

    function makeSlider(label, key, min, max, suffix) {
      suffix = suffix || '';
      var row = el('div', { className: 'wizard-slider-row' });
      row.appendChild(el('span', { className: 'wizard-slider-label' }, label));
      var valSpan = el('span', { className: 'wizard-slider-value' }, String(wizardData[key]) + suffix);
      var slider = el('input', {
        type: 'range', className: 'wizard-slider',
        min: String(min), max: String(max), value: String(wizardData[key]),
        'data-key': key
      });
      slider.addEventListener('input', function() {
        wizardData[key] = parseInt(slider.value, 10);
        valSpan.textContent = slider.value + suffix;
      });
      row.appendChild(slider);
      row.appendChild(valSpan);
      return row;
    }

    // Current age — number input with arrows (more precise than a slider)
    var ageGroup = el('div', { className: 'wizard-slider-row' });
    ageGroup.appendChild(el('span', { className: 'wizard-slider-label' }, 'Current Age'));
    var ageInput = el('input', {
      type: 'number', className: 'wizard-number-input',
      min: '18', max: '80', step: '1', value: String(wizardData.currentAge)
    });
    ageInput.addEventListener('input', function() {
      var v = parseInt(ageInput.value, 10);
      if (!isNaN(v) && v >= 18 && v <= 80) wizardData.currentAge = v;
    });
    ageGroup.appendChild(ageInput);
    content.appendChild(ageGroup);
    // Life expectancy stays at default (90) — exposed in Advanced Settings on the builder page

    var tip = el('div', { className: 'wizard-tip' });
    tip.appendChild(el('span', { className: 'wizard-tip-icon' }, '\uD83E\uDDD9\u200D\u2642\uFE0F'));
    tip.appendChild(el('span', null, 'The earlier you retire, the more you need \u2014 but also the more freedom you gain!'));
    content.appendChild(tip);

    var btnRow = el('div', { className: 'wizard-btn-row' });
    btnRow.appendChild(el('button', {
      className: 'wizard-btn-secondary',
      onClick: function() { prevStep(); }
    }, '\u2190 Back'));
    btnRow.appendChild(el('button', {
      className: 'wizard-btn-primary',
      onClick: function() {
        if (validateStep2()) nextStep();
      }
    }, 'Next \u2192'));
    content.appendChild(btnRow);

    return content;
  }

  function validateStep2() {
    var age = wizardData.currentAge;
    if (!age || age < 18 || age > 80) {
      alert('Please enter a valid age between 18 and 80.');
      return false;
    }
    return true;
  }

  // ============================================================================
  // Step 3: Expenses
  // ============================================================================
  function renderStep3() {
    var content = el('div', { className: 'wizard-step-content' });
    content.appendChild(el('div', { className: 'wizard-character' }, '\uD83D\uDCB0'));
    content.appendChild(el('h2', { className: 'wizard-heading' }, 'What will you spend?'));

    var totalEl = null; // forward ref

    function updateTotals() {
      var monthly = 0;
      Object.keys(wizardData.expenses).forEach(function(k) {
        monthly += wizardData.expenses[k];
      });
      if (totalEl) {
        totalEl.innerHTML = '';
        var monthSpan = el('span', null, 'Monthly: ');
        monthSpan.appendChild(el('span', { className: 'wizard-total-value' }, fmtCurrency(monthly)));
        totalEl.appendChild(monthSpan);

        var annualSpan = el('span', null, 'Annual: ');
        annualSpan.appendChild(el('span', { className: 'wizard-total-value' }, fmtCurrency(monthly * 12)));
        totalEl.appendChild(annualSpan);
      }
      // Update group subtotals
      expenseGroups.forEach(function(group) {
        var subEl = content.querySelector('[data-subtotal="' + group.title + '"]');
        if (subEl) {
          var sum = 0;
          group.items.forEach(function(item) { sum += wizardData.expenses[item.key]; });
          subEl.textContent = 'Subtotal: ' + fmtCurrency(sum);
        }
      });
    }

    expenseGroups.forEach(function(group) {
      var groupEl = el('div', { className: 'wizard-expense-group' });
      groupEl.appendChild(el('div', { className: 'wizard-expense-group-title' }, group.title));

      group.items.forEach(function(item) {
        var row = el('div', { className: 'wizard-expense-row' });
        row.appendChild(el('span', { className: 'wizard-expense-label' }, item.label));
        var wrap = el('div', { className: 'wizard-currency-wrap' });
        wrap.appendChild(el('span', { className: 'wizard-currency-prefix' }, '$'));
        var input = el('input', {
          type: 'text', className: 'wizard-currency-input',
          value: String(wizardData.expenses[item.key] || item.default),
          'data-expense-key': item.key
        });
        input.addEventListener('input', function() {
          wizardData.expenses[item.key] = parseCurrencyVal(input.value);
          updateTotals();
        });
        input.addEventListener('blur', function() {
          var v = parseCurrencyVal(input.value);
          wizardData.expenses[item.key] = v;
          input.value = v > 0 ? v.toLocaleString('en-US') : '0';
          updateTotals();
        });
        wrap.appendChild(input);
        row.appendChild(wrap);
        groupEl.appendChild(row);
      });

      var subtotal = el('div', {
        className: 'wizard-group-subtotal',
        'data-subtotal': group.title
      });
      groupEl.appendChild(subtotal);
      content.appendChild(groupEl);
    });

    totalEl = el('div', { className: 'wizard-running-total' });
    content.appendChild(totalEl);
    updateTotals();

    var tip = el('div', { className: 'wizard-tip' });
    tip.appendChild(el('span', { className: 'wizard-tip-icon' }, '\uD83E\uDDD9\u200D\u2642\uFE0F'));
    tip.appendChild(el('span', null, "Most people spend 70\u201380% of their pre-retirement budget. Don't forget healthcare costs tend to rise with age!"));
    content.appendChild(tip);

    var btnRow = el('div', { className: 'wizard-btn-row' });
    btnRow.appendChild(el('button', {
      className: 'wizard-btn-secondary',
      onClick: function() { prevStep(); }
    }, '\u2190 Back'));
    btnRow.appendChild(el('button', {
      className: 'wizard-btn-primary',
      onClick: function() { nextStep(); }
    }, 'Next \u2192'));
    content.appendChild(btnRow);

    return content;
  }

  // ============================================================================
  // Step 4: FIRE Type
  // ============================================================================
  function renderStep4() {
    var content = el('div', { className: 'wizard-step-content' });
    content.appendChild(el('div', { className: 'wizard-character' }, '\uD83D\uDD25'));
    content.appendChild(el('h2', { className: 'wizard-heading' }, 'Choose your FIRE path'));

    var grid = el('div', { className: 'wizard-fire-grid' });

    var baristaIncome = el('div', { className: 'wizard-barista-income' + (wizardData.fireType === 'barista' ? ' visible' : '') });
    baristaIncome.appendChild(el('label', { className: 'wizard-barista-label' }, 'Expected Part-Time Monthly Income'));
    var baristaWrap = el('div', { className: 'wizard-currency-wrap', style: { width: '100%' } });
    baristaWrap.appendChild(el('span', { className: 'wizard-currency-prefix' }, '$'));
    var baristaInput = el('input', {
      type: 'text', className: 'wizard-currency-input',
      value: String(wizardData.baristaIncome),
      style: { width: '100%' }
    });
    baristaInput.addEventListener('input', function() {
      wizardData.baristaIncome = parseCurrencyVal(baristaInput.value);
    });
    baristaInput.addEventListener('blur', function() {
      var v = parseCurrencyVal(baristaInput.value);
      wizardData.baristaIncome = v;
      baristaInput.value = v > 0 ? v.toLocaleString('en-US') : '0';
    });
    baristaWrap.appendChild(baristaInput);
    baristaIncome.appendChild(baristaWrap);

    fireTypes.forEach(function(ft) {
      var card = el('div', {
        className: 'wizard-fire-card' + (wizardData.fireType === ft.key ? ' selected' : ''),
        'data-fire-type': ft.key
      });
      card.appendChild(el('div', { className: 'wizard-fire-card-emoji' }, ft.emoji));
      card.appendChild(el('div', { className: 'wizard-fire-card-name' }, ft.name));
      card.appendChild(el('div', { className: 'wizard-fire-card-mult' }, ft.mult + 'x expenses'));
      card.appendChild(el('div', { className: 'wizard-fire-card-desc' }, ft.desc));
      card.addEventListener('click', function() {
        wizardData.fireType = ft.key;
        grid.querySelectorAll('.wizard-fire-card').forEach(function(c) { c.classList.remove('selected'); });
        card.classList.add('selected');
        if (ft.key === 'barista') {
          baristaIncome.classList.add('visible');
        } else {
          baristaIncome.classList.remove('visible');
        }
      });
      grid.appendChild(card);
    });

    content.appendChild(grid);
    content.appendChild(baristaIncome);

    var tip = el('div', { className: 'wizard-tip' });
    tip.appendChild(el('span', { className: 'wizard-tip-icon' }, '\uD83E\uDDD9\u200D\u2642\uFE0F'));
    tip.appendChild(el('span', null, 'Not sure? Regular FIRE is a great starting point. You can always adjust later!'));
    content.appendChild(tip);

    var btnRow = el('div', { className: 'wizard-btn-row' });
    btnRow.appendChild(el('button', {
      className: 'wizard-btn-secondary',
      onClick: function() { prevStep(); }
    }, '\u2190 Back'));
    btnRow.appendChild(el('button', {
      className: 'wizard-btn-primary',
      onClick: function() { nextStep(); }
    }, 'Next \u2192'));
    content.appendChild(btnRow);

    return content;
  }

  // ============================================================================
  // Step 5: The Reveal
  // ============================================================================
  function renderStep5() {
    var content = el('div', { className: 'wizard-step-content', style: { position: 'relative', overflow: 'hidden' } });

    // Sparkle stars background
    var starsContainer = el('div', { className: 'wizard-stars' });
    var starChars = ['\u2728', '\u2B50', '\u2734\uFE0F', '\uD83C\uDF1F'];
    for (var i = 0; i < 12; i++) {
      var star = el('span', {
        className: 'wizard-star',
        style: {
          left: Math.random() * 90 + 5 + '%',
          top: Math.random() * 80 + 10 + '%',
          animationDelay: (Math.random() * 3).toFixed(1) + 's',
          animationDuration: (2 + Math.random() * 2).toFixed(1) + 's',
          fontSize: (0.8 + Math.random() * 0.8).toFixed(1) + 'rem'
        }
      }, starChars[i % starChars.length]);
      starsContainer.appendChild(star);
    }
    content.appendChild(starsContainer);

    content.appendChild(el('div', { className: 'wizard-character' }, '\u2728'));
    content.appendChild(el('h2', { className: 'wizard-heading' }, 'Your Magic Number!'));

    // Calculate FIRE number
    var monthlyExpenses = 0;
    Object.keys(wizardData.expenses).forEach(function(k) {
      monthlyExpenses += wizardData.expenses[k];
    });
    var selectedType = fireTypes.filter(function(ft) { return ft.key === wizardData.fireType; })[0];
    var mult = selectedType ? selectedType.mult : 1.0;
    var adjustedMonthly = monthlyExpenses * mult;
    var annualExpenses = adjustedMonthly * 12;
    var swr = 0.04; // default 4%
    var fireNumber = annualExpenses / swr;

    // Big number with sparkles
    var numberWrap = el('div', { className: 'wizard-sparkle-container', style: { display: 'block', textAlign: 'center' } });
    // Sparkle emojis around the number
    var sparklePositions = [
      { left: '-10px', top: '-5px', delay: '0s' },
      { right: '-10px', top: '-5px', delay: '0.5s' },
      { left: '10px', bottom: '-5px', delay: '1s' },
      { right: '10px', bottom: '-5px', delay: '0.7s' }
    ];
    sparklePositions.forEach(function(pos) {
      var sparkle = el('span', {
        className: 'sparkle',
        style: {
          left: pos.left || 'auto',
          right: pos.right || 'auto',
          top: pos.top || 'auto',
          bottom: pos.bottom || 'auto',
          animationDelay: pos.delay
        }
      }, '\u2728');
      numberWrap.appendChild(sparkle);
    });

    var numberEl = el('div', { className: 'wizard-reveal-number', id: 'wizard-fire-number' }, '$0');
    numberWrap.appendChild(numberEl);
    content.appendChild(numberWrap);

    content.appendChild(el('p', { className: 'wizard-reveal-subtitle' },
      'You need ' + fmtCurrency(adjustedMonthly) + '/month from savings'
    ));

    content.appendChild(el('p', {
      className: 'wizard-reveal-subtitle',
      style: { fontSize: '0.84rem', marginBottom: '8px', fontStyle: 'italic' }
    }, "That's your FIRE Number \u2014 the amount invested that can sustain you forever at a 4% withdrawal rate."));

    var breakdown = el('div', { className: 'wizard-reveal-breakdown' });
    breakdown.innerHTML =
      '<code>' + fmtCurrency(adjustedMonthly) + '/mo</code> \u00D7 12 \u00F7 4% = <code>' + fmtCurrency(fireNumber) + '</code>';
    content.appendChild(breakdown);

    var btnRow = el('div', { className: 'wizard-btn-row', style: { justifyContent: 'center', flexWrap: 'wrap' } });
    btnRow.appendChild(el('button', {
      className: 'wizard-btn-primary',
      style: { padding: '12px 28px', fontSize: '0.92rem' },
      onClick: function() {
        applyToPage();
        localStorage.setItem('fire-wizard-completed', 'true');
        hide();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    }, 'Explore Your Plan \u2192'));
    content.appendChild(btnRow);

    content.appendChild(el('button', {
      className: 'wizard-skip-link',
      style: { marginTop: '12px' },
      onClick: function() {
        currentStep = 0;
        renderCurrentStep();
      }
    }, 'Restart Wizard'));

    // Trigger count-up animation after a brief delay
    setTimeout(function() {
      animateFireNumber(numberEl, fireNumber);
    }, 400);

    return content;
  }

  // ============================================================================
  // Count-up animation
  // ============================================================================
  function animateFireNumber(el, target) {
    var duration = 1500;
    var start = performance.now();
    function frame(now) {
      var elapsed = now - start;
      var progress = Math.min(elapsed / duration, 1);
      // Ease out cubic
      var eased = 1 - Math.pow(1 - progress, 3);
      var current = Math.round(eased * target);
      el.textContent = fmtCurrency(current);
      if (progress < 1) requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  // ============================================================================
  // Render current step
  // ============================================================================
  function renderCurrentStep() {
    if (!overlayEl) return;
    var card = overlayEl.querySelector('.wizard-card');
    if (!card) return;

    card.innerHTML = '';
    // Step label
    if (currentStep > 0) {
      card.appendChild(el('div', { className: 'wizard-step-label' },
        '\u2728 Step ' + (currentStep + 1) + ' of ' + totalSteps));
    }
    card.appendChild(renderProgress());

    var stepRenderers = [renderStep1, renderStep2, renderStep3, renderStep4, renderStep5];
    card.appendChild(stepRenderers[currentStep]());
  }

  // ============================================================================
  // Navigation
  // ============================================================================
  function nextStep() {
    if (currentStep < totalSteps - 1) {
      currentStep++;
      renderCurrentStep();
    }
  }

  function prevStep() {
    if (currentStep > 0) {
      currentStep--;
      renderCurrentStep();
    }
  }

  // ============================================================================
  // Show / Hide
  // ============================================================================
  function show() {
    injectStyles();
    currentStep = 0;

    overlayEl = el('div', { className: 'wizard-overlay', id: 'retirement-wizard-overlay' });
    var card = el('div', { className: 'wizard-card' });
    overlayEl.appendChild(card);

    // Close on overlay click (not card)
    overlayEl.addEventListener('click', function(e) {
      if (e.target === overlayEl) hide();
    });

    // Keyboard
    document.addEventListener('keydown', handleKeydown);

    document.body.appendChild(overlayEl);

    // Trigger transition
    requestAnimationFrame(function() {
      overlayEl.classList.add('visible');
    });

    renderCurrentStep();
  }

  function hide() {
    document.removeEventListener('keydown', handleKeydown);
    if (overlayEl) {
      overlayEl.classList.remove('visible');
      setTimeout(function() {
        if (overlayEl && overlayEl.parentNode) {
          overlayEl.parentNode.removeChild(overlayEl);
        }
        overlayEl = null;
      }, 300);
    }
  }

  function handleKeydown(e) {
    if (e.key === 'Escape') {
      hide();
    } else if (e.key === 'Enter') {
      // Don't advance if focus is on an input
      var tag = document.activeElement ? document.activeElement.tagName : '';
      if (tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') {
        if (currentStep === 0) nextStep();
        else if (currentStep === totalSteps - 1) {
          // On the final step, Enter triggers "Explore Your Plan"
          applyToPage();
          localStorage.setItem('fire-wizard-completed', 'true');
          hide();
          window.scrollTo({ top: 0, behavior: 'smooth' });
        } else {
          nextStep();
        }
      }
    }
  }

  // ============================================================================
  // Apply wizard values to main page inputs
  // ============================================================================
  function applyToPage() {
    // Personal info
    var ageEl = document.getElementById('current-age');
    var lifeEl = document.getElementById('life-expectancy');
    if (ageEl) ageEl.value = wizardData.currentAge;
    if (lifeEl) lifeEl.value = wizardData.lifeExpectancy;

    // Expenses
    var expenseMap = {
      housing: 'exp-housing',
      food: 'exp-food',
      healthcare: 'exp-healthcare',
      utilities: 'exp-utilities',
      transportation: 'exp-transportation',
      personal: 'exp-personal',
      entertainment: 'exp-entertainment',
      travel: 'exp-travel',
      subscriptions: 'exp-subscriptions',
      gifts: 'exp-gifts',
      misc: 'exp-misc'
    };
    Object.keys(expenseMap).forEach(function(key) {
      var input = document.getElementById(expenseMap[key]);
      if (input) {
        var val = wizardData.expenses[key] || 0;
        input.value = val > 0 ? val.toLocaleString('en-US') : '0';
      }
    });

    // FIRE type
    var fireCards = document.querySelectorAll('.fire-type-card');
    fireCards.forEach(function(card) {
      card.classList.remove('selected');
      if (card.dataset.type === wizardData.fireType) {
        card.classList.add('selected');
      }
    });
    // Show/hide barista income
    var baristaGroup = document.getElementById('barista-income-group');
    if (baristaGroup) {
      baristaGroup.style.display = wizardData.fireType === 'barista' ? 'block' : 'none';
    }
    var baristaIncome = document.getElementById('barista-income');
    if (baristaIncome && wizardData.fireType === 'barista') {
      baristaIncome.value = wizardData.baristaIncome.toLocaleString('en-US');
    }

    // Store values in RetirementStore (reliable even if DOM elements are absent)
    if (window.RetirementStore) {
      window.RetirementStore.set('fireType', wizardData.fireType);
      window.RetirementStore.set('currentAge', wizardData.currentAge);
      window.RetirementStore.set('lifeExpectancy', wizardData.lifeExpectancy);
    }

    // Trigger recalculation
    if (typeof window.recalculate === 'function') {
      window.recalculate();
    } else {
      // Try dispatching input events to trigger any listeners
      var inputs = document.querySelectorAll('.exp-input');
      if (inputs.length > 0) {
        inputs[0].dispatchEvent(new Event('input', { bubbles: true }));
      }
    }
  }

  // ============================================================================
  // Add restart button to page
  // ============================================================================
  function addRestartButton() {
    // Only add if not already present
    if (document.getElementById('wizard-restart-container')) return;

    var container = el('div', {
      id: 'wizard-restart-container',
      style: { maxWidth: '1200px', margin: '0 auto', padding: '0 0 32px' }
    });
    var btn = el('button', {
      className: 'wizard-restart-btn',
      onClick: function() {
        // Reset wizard data to defaults
        wizardData.currentAge = 30;
        wizardData.lifeExpectancy = 90;
        wizardData.expenses = {
          housing: 1800, food: 600, healthcare: 500,
          utilities: 350, transportation: 400, personal: 200,
          entertainment: 300, travel: 200, subscriptions: 100,
          gifts: 100, misc: 150
        };
        wizardData.fireType = 'regular';
        wizardData.baristaIncome = 1500;
        show();
      }
    });
    btn.appendChild(el('span', { className: 'wizard-restart-emoji' }, '\uD83E\uDDD9\u200D\u2642\uFE0F'));
    btn.appendChild(document.createTextNode('Restart Wizard'));
    container.appendChild(btn);

    // Insert before closing body or after .layout
    var layout = document.querySelector('.layout');
    if (layout && layout.nextSibling) {
      layout.parentNode.insertBefore(container, layout.nextSibling);
    } else {
      document.body.appendChild(container);
    }
  }

  // ============================================================================
  // Init
  // ============================================================================
  function init() {
    injectStyles();
    addRestartButton();

    // Auto-show on first visit is disabled for now. Open the wizard manually
    // with the restart button. To re-enable, uncomment the block below.
    // if (!localStorage.getItem('fire-wizard-completed')) {
    //   setTimeout(function() {
    //     show();
    //   }, 1000);
    // }
  }

  // ============================================================================
  // Public API
  // ============================================================================
  return {
    init: init,
    show: show,
    hide: hide,
    nextStep: nextStep,
    prevStep: prevStep,
    renderStep: renderCurrentStep,
    applyToPage: applyToPage,
    animateFireNumber: animateFireNumber
  };

})();
