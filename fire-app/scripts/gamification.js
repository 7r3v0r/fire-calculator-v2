/**
 * FireGamification - XP, levels, badges, streaks, quests, milestone celebrations
 */
(function() {
  var STORAGE_KEY = 'fire-gamification';
  var state = {
    xp: 0,
    level: 1,
    badges: {},          // badgeId → { unlockedAt }
    streakWeeks: 0,
    longestStreak: 0,
    lastVisit: null,
    celebratedMilestones: {},  // threshold → true
    completedQuests: {},
    completedChallenges: {},
    xpActions: {},       // actionKey → true (for one-time XP)
    playgroundUses: 0
  };

  var badgeDefinitions = [];

  var LEVELS = [
    { level: 1, xp: 0,     title: 'Spark',     icon: '🪔' },
    { level: 2, xp: 100,   title: 'Kindling',   icon: '🕯️' },
    { level: 3, xp: 300,   title: 'Ember',      icon: '🔥' },
    { level: 4, xp: 600,   title: 'Flame',      icon: '🔥' },
    { level: 5, xp: 1000,  title: 'Blaze',      icon: '🔥' },
    { level: 6, xp: 1500,  title: 'Bonfire',    icon: '🔥' },
    { level: 7, xp: 2500,  title: 'Wildfire',   icon: '🔥' },
    { level: 8, xp: 4000,  title: 'Inferno',    icon: '🔥' },
    { level: 9, xp: 6000,  title: 'Supernova',  icon: '💫' },
    { level: 10, xp: 10000, title: 'Phoenix',   icon: '🦅' }
  ];

  var MILESTONES = [
    { threshold: 100000,  label: '$100k',  msg: "Six figures! The first $100k is the hardest. You're officially building momentum.", icon: '💯' },
    { threshold: 250000,  label: '$250k',  msg: "Quarter millionaire! Your money is making money now.", icon: '💰' },
    { threshold: 500000,  label: '$500k',  msg: "Half a million. Most people never get here. You're not most people.", icon: '🏔️' },
    { threshold: 750000,  label: '$750k',  msg: "Three quarters of a million. The finish line is getting closer.", icon: '⭐' },
    { threshold: 1000000, label: '$1M',    msg: "MILLIONAIRE. Let that sink in for a second.", icon: '🎉' }
  ];

  function init() {
    load();
    loadBadges();
    recordStreak();
    updateUI();
  }

  function load() {
    try {
      var saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        var parsed = JSON.parse(saved);
        Object.keys(parsed).forEach(function(k) { state[k] = parsed[k]; });
      }
    } catch (e) {}
  }

  function save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) {}
  }

  function loadBadges() {
    try {
      var xhr = new XMLHttpRequest();
      xhr.open('GET', 'data/badges.json', false);
      xhr.send();
      if (xhr.status === 200) badgeDefinitions = JSON.parse(xhr.responseText);
    } catch (e) { badgeDefinitions = []; }
  }

  // ========== XP ==========
  function awardXP(amount, reason, oneTimeKey) {
    if (oneTimeKey && state.xpActions[oneTimeKey]) return;
    if (oneTimeKey) state.xpActions[oneTimeKey] = true;

    state.xp += amount;
    var oldLevel = state.level;
    state.level = calculateLevel(state.xp);
    save();
    updateUI();
    showXPGain(amount);

    if (state.level > oldLevel) {
      showLevelUp(state.level);
      if (window.FireSound) window.FireSound.play('levelUp');
    }
  }

  function calculateLevel(xp) {
    var lvl = 1;
    for (var i = LEVELS.length - 1; i >= 0; i--) {
      if (xp >= LEVELS[i].xp) { lvl = LEVELS[i].level; break; }
    }
    return lvl;
  }

  function showXPGain(amount) {
    var el = document.createElement('div');
    el.className = 'xp-gain';
    el.textContent = '+' + amount + ' XP';
    el.style.right = '200px';
    el.style.top = '30px';
    document.body.appendChild(el);
    setTimeout(function() { el.remove(); }, 1500);
  }

  function showLevelUp(level) {
    var info = LEVELS.find(function(l) { return l.level === level; });
    var modal = document.getElementById('modal-level-up');
    if (!modal || !info) return;

    document.getElementById('modal-new-level').textContent = level;
    document.getElementById('modal-level-message').textContent = "You've reached Level " + level + ': ' + info.title + '!';
    var rewards = document.getElementById('modal-level-rewards');
    rewards.innerHTML = '<li>' + info.icon + ' Title: ' + info.title + '</li>';
    modal.hidden = false;

    document.getElementById('modal-level-close').onclick = function() { modal.hidden = true; };
    fireConfetti();
  }

  // ========== BADGES ==========
  function checkBadges(inputs) {
    if (!inputs) return;

    var checks = {
      'quiz_complete': function() { return window.FireQuiz && window.FireQuiz.getResult(); },
      'all_inputs_filled': function() { return inputs.incomeGross > 0 && inputs.annualSpending > 0 && inputs.totalAssets > 0; },
      'view_fire_number': function() { return inputs.annualSpending > 0; },
      'first_monte_carlo': function() { return state.xpActions['monte_carlo']; },
      'first_upload': function() { return state.xpActions['first_upload']; },
      'net_worth_100k': function() { return inputs.netWorth >= 100000; },
      'fire_50_percent': function() {
        if (!inputs.annualSpending) return false;
        var fn = window.FireEngine.calculateFireNumber(inputs.annualSpending * inputs.retirementSpendingRate, inputs.safeWithdrawalRate);
        return inputs.netWorth >= fn * 0.5;
      },
      'coast_fire_reached': function() {
        if (!inputs.annualSpending) return false;
        var fn = window.FireEngine.calculateFireNumber(inputs.annualSpending * inputs.retirementSpendingRate, inputs.safeWithdrawalRate);
        var coast = window.FireEngine.calculateCoastFireNumber(inputs.targetRetirementAge, inputs.currentAge, fn, inputs.annualReturn);
        return inputs.netWorth >= coast;
      },
      'fire_number_reached': function() {
        if (!inputs.annualSpending) return false;
        var fn = window.FireEngine.calculateFireNumber(inputs.annualSpending * inputs.retirementSpendingRate, inputs.safeWithdrawalRate);
        return inputs.netWorth >= fn;
      },
      'savings_rate_50': function() { return inputs.savingsRate >= 0.5; },
      'emergency_fund_6mo': function() {
        var monthly = inputs.monthlyEssentialExpenses + inputs.monthlyDiscretionaryExpenses;
        return monthly > 0 && inputs.cashEmergencyFund >= monthly * 6;
      },
      'debt_paid_off': function() { return state.xpActions['debt_paid']; },
      'all_debt_zero': function() { return inputs.totalLiabilities === 0 && inputs.totalAssets > 0; },
      'streak_1_week': function() { return state.streakWeeks >= 1; },
      'streak_4_weeks': function() { return state.streakWeeks >= 4; },
      'streak_12_weeks': function() { return state.streakWeeks >= 12; },
      'streak_52_weeks': function() { return state.streakWeeks >= 52; },
      'playground_10_uses': function() { return state.playgroundUses >= 10; },
      'compare_5_locations': function() { return false; } // Location feature not yet implemented
    };

    badgeDefinitions.forEach(function(badge) {
      if (state.badges[badge.id]) return;
      var check = checks[badge.condition];
      if (check && check()) {
        state.badges[badge.id] = { unlockedAt: new Date().toISOString() };
        save();
        showBadgeUnlock(badge);
        awardXP(20, 'Badge: ' + badge.name);
        if (window.FireSound) window.FireSound.play('badge');
      }
    });

    renderBadgeGrid();
  }

  function showBadgeUnlock(badge) {
    var modal = document.getElementById('modal-badge');
    if (!modal) return;
    document.getElementById('modal-badge-icon').textContent = badge.icon;
    document.getElementById('modal-badge-name').textContent = badge.name;
    document.getElementById('modal-badge-description').textContent = badge.flavor;
    modal.hidden = false;
    document.getElementById('modal-badge-close').onclick = function() { modal.hidden = true; };
    fireConfetti();
  }

  function renderBadgeGrid() {
    var grid = document.getElementById('badge-grid');
    if (!grid) return;
    grid.innerHTML = '';

    badgeDefinitions.forEach(function(badge) {
      var unlocked = !!state.badges[badge.id];
      var el = document.createElement('div');
      el.className = 'badge ' + (unlocked ? 'unlocked' : 'locked');
      el.innerHTML =
        '<div class="badge-icon">' + (unlocked ? badge.icon : '') + '</div>' +
        '<div class="badge-name">' + (unlocked ? badge.name : '???') + '</div>' +
        '<div class="badge-level">' + (unlocked ? badge.flavor : badge.hint) + '</div>';
      el.title = unlocked ? badge.flavor : badge.hint;
      grid.appendChild(el);
    });
  }

  // ========== MILESTONES ==========
  function checkMilestones(projectedNetWorth) {
    MILESTONES.forEach(function(m) {
      if (state.celebratedMilestones[m.threshold]) return;
      if (projectedNetWorth >= m.threshold) {
        state.celebratedMilestones[m.threshold] = true;
        save();
        showMilestoneCelebration(m);
        awardXP(30, 'Milestone: ' + m.label);
        if (window.FireSound) window.FireSound.play('milestone');
      }
    });
  }

  function showMilestoneCelebration(milestone) {
    var modal = document.getElementById('modal-milestone');
    if (!modal) return;
    document.getElementById('modal-milestone-message').textContent = milestone.msg;
    document.getElementById('modal-milestone-icon').textContent = milestone.icon;
    document.getElementById('modal-milestone-details').textContent = 'You crossed ' + milestone.label + '!';
    modal.hidden = false;
    document.getElementById('modal-milestone-close').onclick = function() { modal.hidden = true; };
    fireConfetti();
  }

  // ========== STREAKS ==========
  function recordStreak() {
    var now = new Date();
    var weekStart = getWeekStart(now);
    var lastWeek = state.lastVisit ? getWeekStart(new Date(state.lastVisit)) : null;

    if (lastWeek) {
      var diff = (weekStart - lastWeek) / (7 * 24 * 60 * 60 * 1000);
      if (diff === 1) {
        state.streakWeeks++;
        if (window.FireSound) window.FireSound.play('streak');
      } else if (diff > 1) {
        state.streakWeeks = 1;
      }
      // diff === 0: same week, no change
    } else {
      state.streakWeeks = 1;
    }

    if (state.streakWeeks > state.longestStreak) state.longestStreak = state.streakWeeks;
    state.lastVisit = now.toISOString();
    save();
    updateStreakUI();
  }

  function getWeekStart(date) {
    var d = new Date(date);
    var day = d.getDay();
    var diff = d.getDate() - day + (day === 0 ? -6 : 1);
    d.setDate(diff);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  }

  function updateStreakUI() {
    var countEl = document.getElementById('streak-count');
    if (countEl) countEl.textContent = state.streakWeeks;

    var container = document.getElementById('header-streak');
    if (container) {
      container.className = 'header-streak';
      if (state.streakWeeks >= 52) container.classList.add('streak-flame-4');
      else if (state.streakWeeks >= 12) container.classList.add('streak-flame-3');
      else if (state.streakWeeks >= 4) container.classList.add('streak-flame-2');
      else container.classList.add('streak-flame-1');
    }
  }

  // ========== QUESTS ==========
  function generateQuests(inputs) {
    var quests = [];
    if (!inputs) return quests;

    if (inputs.savingsRate < 0.3 && inputs.incomeGross > 0) {
      quests.push({ id: 'boost-savings', icon: '📈', title: 'Boost Your Savings', desc: 'Increase your savings rate by 2% — it could move your FIRE date up significantly.', reward: 20 });
    }
    var monthlyExpenses = inputs.monthlyEssentialExpenses + inputs.monthlyDiscretionaryExpenses;
    if (monthlyExpenses > 0 && inputs.cashEmergencyFund < monthlyExpenses * 6) {
      var months = monthlyExpenses > 0 ? (inputs.cashEmergencyFund / monthlyExpenses).toFixed(1) : 0;
      quests.push({ id: 'emergency-fund', icon: '🛡️', title: 'Build Your Safety Net', desc: "You're at " + months + " months. Get to 6 months of expenses.", reward: 20 });
    }
    if (inputs.annualRothContribution > 0 && inputs.annualRothContribution < 7000) {
      quests.push({ id: 'max-roth', icon: '🚀', title: 'Max Your Roth IRA', desc: "You're contributing $" + inputs.annualRothContribution.toLocaleString() + " of the $7,000 limit.", reward: 20 });
    }
    if (inputs.creditCardBalance > 0) {
      quests.push({ id: 'slay-cc', icon: '⚔️', title: 'Slay the Credit Card', desc: 'Pay off $' + inputs.creditCardBalance.toLocaleString() + ' in credit card debt.', reward: 30 });
    }
    if (state.playgroundUses < 3) {
      quests.push({ id: 'try-playground', icon: '🧪', title: 'Explore the Playground', desc: 'Run 3 scenarios in the FIRE Playground.', reward: 15 });
    }

    renderQuests(quests);
    return quests;
  }

  function renderQuests(quests) {
    var list = document.getElementById('quests-list');
    if (!list) return;
    list.innerHTML = '';

    if (quests.length === 0) {
      list.innerHTML = '<p style="color:var(--text-muted);text-align:center;padding:1rem">No active quests — you\'re doing great!</p>';
      return;
    }

    quests.forEach(function(q) {
      var completed = !!state.completedQuests[q.id];
      var card = document.createElement('div');
      card.className = 'quest-card' + (completed ? ' completed' : '');
      card.innerHTML =
        '<div class="quest-icon">' + q.icon + '</div>' +
        '<div class="quest-content">' +
          '<div class="quest-title">' + q.title + '</div>' +
          '<div class="quest-description">' + q.desc + '</div>' +
          '<div class="quest-reward">⭐ ' + q.reward + ' XP</div>' +
        '</div>';
      list.appendChild(card);
    });
  }

  // ========== CONFETTI ==========
  function fireConfetti() {
    if (typeof confetti === 'function') {
      confetti({ particleCount: 80, spread: 70, origin: { y: 0.6 } });
      return;
    }
    // Fallback: simple canvas confetti
    var canvas = document.getElementById('confetti-canvas');
    if (!canvas) return;
    canvas.hidden = false;
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    var ctx = canvas.getContext('2d');
    var particles = [];
    var colors = ['#f59e0b', '#22c55e', '#3b82f6', '#ef4444', '#a855f7', '#f97316'];

    for (var i = 0; i < 80; i++) {
      particles.push({
        x: canvas.width / 2 + (Math.random() - 0.5) * 200,
        y: canvas.height * 0.5,
        vx: (Math.random() - 0.5) * 12,
        vy: -8 - Math.random() * 8,
        size: 4 + Math.random() * 6,
        color: colors[Math.floor(Math.random() * colors.length)],
        rotation: Math.random() * 360,
        rotSpeed: (Math.random() - 0.5) * 10
      });
    }

    var frames = 0;
    function animateConfetti() {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      particles.forEach(function(p) {
        p.x += p.vx;
        p.vy += 0.3;
        p.y += p.vy;
        p.rotation += p.rotSpeed;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation * Math.PI / 180);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.6);
        ctx.restore();
      });
      frames++;
      if (frames < 120) {
        requestAnimationFrame(animateConfetti);
      } else {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        canvas.hidden = true;
      }
    }
    requestAnimationFrame(animateConfetti);
  }

  // ========== UI ==========
  function updateUI() {
    var levelEl = document.getElementById('level-number');
    if (levelEl) levelEl.textContent = state.level;

    var xpBar = document.getElementById('xp-bar');
    if (xpBar) {
      var currentLevelInfo = LEVELS.find(function(l) { return l.level === state.level; });
      var nextLevelInfo = LEVELS.find(function(l) { return l.level === state.level + 1; });
      if (currentLevelInfo && nextLevelInfo) {
        var progress = (state.xp - currentLevelInfo.xp) / (nextLevelInfo.xp - currentLevelInfo.xp) * 100;
        xpBar.style.width = Math.min(100, progress) + '%';
      } else {
        xpBar.style.width = '100%';
      }
    }

    updateStreakUI();
    renderBadgeGrid();
  }

  // ========== TOAST ==========
  function showToast(message, type) {
    var container = document.getElementById('toast-container');
    if (!container) return;
    var toast = document.createElement('div');
    toast.className = 'toast toast-' + (type || 'info') + ' toast-enter';
    toast.innerHTML = '<span>' + message + '</span>';
    container.appendChild(toast);
    setTimeout(function() {
      toast.className = toast.className.replace('toast-enter', 'toast-exit');
      setTimeout(function() { toast.remove(); }, 300);
    }, 4000);
  }

  function recordPlaygroundUse() {
    state.playgroundUses++;
    save();
  }

  window.FireGamification = {
    init: init,
    awardXP: awardXP,
    checkBadges: checkBadges,
    checkMilestones: checkMilestones,
    recordStreak: recordStreak,
    generateQuests: generateQuests,
    showToast: showToast,
    recordPlaygroundUse: recordPlaygroundUse,
    fireConfetti: fireConfetti,
    getState: function() { return state; }
  };
})();
