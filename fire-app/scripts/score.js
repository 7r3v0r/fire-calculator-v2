/**
 * FireScore - 0-100 FIRE readiness score + flame visualization
 */
(function() {
  var flameStages = [
    { min: 0,  max: 20,  label: 'Matchstick',  emoji: '🪔', desc: 'Just getting started' },
    { min: 21, max: 40,  label: 'Candle',       emoji: '🕯️', desc: 'A steady light' },
    { min: 41, max: 60,  label: 'Campfire',     emoji: '🔥', desc: 'Building momentum' },
    { min: 61, max: 80,  label: 'Bonfire',      emoji: '🔥', desc: 'Burning bright' },
    { min: 81, max: 100, label: 'Inferno',      emoji: '🔥', desc: 'Unstoppable!' }
  ];

  function init() {}

  function calculate(inputs) {
    if (!inputs || !inputs.annualSpending) {
      return { score: 0, components: {} };
    }
    return window.FireEngine.calculateReadinessScore(inputs);
  }

  function renderFlame(score) {
    var pctEl = document.getElementById('readiness-percentage');
    var fillEl = document.getElementById('readiness-fill');
    var textEl = document.getElementById('readiness-text');
    var flameEl = document.querySelector('.score-flame');

    if (pctEl) pctEl.textContent = score + '%';
    if (fillEl) fillEl.style.width = score + '%';

    var stage = flameStages[0];
    for (var i = flameStages.length - 1; i >= 0; i--) {
      if (score >= flameStages[i].min) { stage = flameStages[i]; break; }
    }

    if (textEl) textEl.textContent = stage.label + ' — ' + stage.desc;
    if (flameEl) {
      flameEl.textContent = stage.emoji;
      // Scale flame size based on score
      var scale = 1 + (score / 100) * 1.5;
      flameEl.style.fontSize = (2 + scale) + 'rem';
    }

    // Update fill color based on score
    if (fillEl) {
      if (score >= 80) fillEl.style.background = 'linear-gradient(90deg, var(--accent-amber), var(--accent-green))';
      else if (score >= 60) fillEl.style.background = 'linear-gradient(90deg, var(--accent-amber), var(--accent-orange))';
      else if (score >= 40) fillEl.style.background = 'linear-gradient(90deg, var(--accent-orange), var(--accent-amber))';
      else fillEl.style.background = 'linear-gradient(90deg, var(--accent-red), var(--accent-orange))';
    }
  }

  window.FireScore = {
    init: init,
    calculate: calculate,
    renderFlame: renderFlame
  };
})();
