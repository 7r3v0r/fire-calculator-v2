/**
 * FireStory - Narrative generator + timeline
 */
(function() {
  function init() {}

  function generate(inputs, projection) {
    renderNarrative(inputs, projection);
    renderTimeline(inputs, projection);
  }

  function renderNarrative(inputs, projection) {
    var el = document.getElementById('story-short');
    if (!el) return;

    if (!inputs || !inputs.annualSpending || inputs.annualSpending === 0) {
      el.innerHTML = '<p>Once upon a time, someone entered their income... (that\'s your cue)</p>';
      return;
    }

    var fireNumber = window.FireEngine.calculateFireNumber(
      inputs.annualSpending * inputs.retirementSpendingRate,
      inputs.safeWithdrawalRate
    );
    var yearsToFire = window.FireEngine.calculateYearsToFire(
      inputs.netWorth, inputs.annualSavings, fireNumber, inputs.annualReturn
    );
    var pctComplete = fireNumber > 0 ? Math.min(100, Math.round(inputs.netWorth / fireNumber * 100)) : 0;
    var fireAge = Math.round(inputs.currentAge + yearsToFire);

    var parts = [];

    if (yearsToFire === Infinity || yearsToFire > 100) {
      parts.push("Based on your current numbers, reaching financial independence will take some work. " +
        "But that's exactly what this tool is for — let's find the levers that make the biggest difference.");
    } else {
      parts.push("Based on your current savings rate, you're on track to reach financial independence at <strong>age " +
        fireAge + "</strong> — about <strong>" + formatYears(yearsToFire) + "</strong> from now.");
    }

    parts.push("Your FIRE number is <strong>" + fmtCurrency(fireNumber) + "</strong>, and you're <strong>" +
      pctComplete + "%</strong> of the way there.");

    if (inputs.annualSavings > 0 && yearsToFire < 100) {
      var extraSavings = 500 * 12;
      var newYears = window.FireEngine.calculateYearsToFire(
        inputs.netWorth, inputs.annualSavings + extraSavings, fireNumber, inputs.annualReturn
      );
      var monthsSaved = Math.round((yearsToFire - newYears) * 12);
      if (monthsSaved > 0) {
        parts.push("Every extra <strong>$500/month</strong> you save moves your date up by about <strong>" +
          monthsSaved + " months</strong>.");
      }
    }

    el.innerHTML = '<p>' + parts.join(' ') + '</p>';
  }

  function renderTimeline(inputs, projection) {
    var el = document.getElementById('story-timeline');
    if (!el) return;
    el.innerHTML = '';

    if (!inputs || !projection || projection.length === 0) return;

    var fireNumber = window.FireEngine.calculateFireNumber(
      inputs.annualSpending * inputs.retirementSpendingRate,
      inputs.safeWithdrawalRate
    );
    var coastNumber = window.FireEngine.calculateCoastFireNumber(
      inputs.targetRetirementAge, inputs.currentAge, fireNumber, inputs.annualReturn
    );

    var nodes = [];

    // NOW
    nodes.push({
      age: inputs.currentAge,
      icon: '📍',
      title: 'NOW',
      text: "You started tracking today. Net worth: " + fmtCurrency(inputs.netWorth) +
        ". FIRE number: " + fmtCurrency(fireNumber) + ".",
      current: true
    });

    // Key thresholds
    var thresholds = [
      { val: 100000, label: 'First $100k', icon: '💯',
        text: "The first $100k is the hardest — after this, compounding does the heavy lifting." },
      { val: 500000, label: '$500k', icon: '🏔️',
        text: "Half a million. You're well on your way." }
    ];

    thresholds.forEach(function(t) {
      if (t.val <= inputs.netWorth) return;
      var entry = projection.find(function(p) { return p.netWorth >= t.val; });
      if (entry) {
        nodes.push({ age: entry.age, icon: t.icon, title: t.label, text: t.text });
      }
    });

    // Coast FIRE
    if (coastNumber > 0 && coastNumber < fireNumber) {
      var coastEntry = projection.find(function(p) { return p.netWorth >= coastNumber; });
      if (coastEntry && coastEntry.age > inputs.currentAge) {
        nodes.push({
          age: coastEntry.age, icon: '🌊', title: 'COAST FIRE',
          text: "Even if you stopped contributing, you'd still reach your FIRE number by " +
            inputs.targetRetirementAge + ". The coast is clear."
        });
      }
    }

    // Crossover point
    var crossover = projection.find(function(p) {
      return p.netWorth * inputs.safeWithdrawalRate >= inputs.annualSpending;
    });
    if (crossover && crossover.age > inputs.currentAge) {
      nodes.push({
        age: crossover.age, icon: '🎯', title: 'CROSSOVER POINT',
        text: "Your investment income exceeds your expenses. Technically, you could stop."
      });
    }

    // FIRE
    var fireEntry = projection.find(function(p) { return p.netWorth >= fireNumber; });
    if (fireEntry && fireEntry.age > inputs.currentAge) {
      var passiveIncome = fireNumber * inputs.safeWithdrawalRate;
      nodes.push({
        age: fireEntry.age, icon: '🔥', title: 'FIRE',
        text: "You're free. Your portfolio generates " + fmtCurrency(passiveIncome) +
          "/year. What you do next is entirely up to you."
      });
    }

    // Sort by age, dedupe
    nodes.sort(function(a, b) { return a.age - b.age; });

    nodes.forEach(function(node) {
      var div = document.createElement('div');
      div.className = 'timeline-node' + (node.current ? ' current' : '');
      div.innerHTML =
        '<div class="timeline-content">' +
          '<strong>' + node.icon + ' Age ' + node.age + ' — ' + node.title + '</strong>' +
          '<p style="margin:0.25rem 0 0">' + node.text + '</p>' +
        '</div>';
      el.appendChild(div);
    });
  }

  function fmtCurrency(n) {
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (n >= 1e3) return '$' + Math.round(n / 1e3).toLocaleString() + 'k';
    return '$' + Math.round(n).toLocaleString();
  }

  function formatYears(y) {
    if (y === Infinity || isNaN(y)) return 'a long time';
    var yrs = Math.floor(y);
    var mos = Math.round((y - yrs) * 12);
    if (mos === 12) { yrs++; mos = 0; }
    if (yrs === 0) return mos + ' months';
    if (mos === 0) return yrs + ' year' + (yrs !== 1 ? 's' : '');
    return yrs + ' year' + (yrs !== 1 ? 's' : '') + ', ' + mos + ' month' + (mos !== 1 ? 's' : '');
  }

  window.FireStory = {
    init: init,
    generate: generate
  };
})();
