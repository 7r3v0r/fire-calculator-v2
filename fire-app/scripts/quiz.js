/**
 * FireQuiz - 5-question FIRE Type discovery quiz
 */
(function() {
  var STORAGE_KEY = 'fire-quiz-result';
  var currentQuestion = 0;
  var answers = [];
  var result = null;

  var questions = [
    {
      text: "What does your ideal Tuesday look like in retirement?",
      options: [
        { icon: "📖", text: "Reading on a porch in a small town", types: ["lean"] },
        { icon: "☕", text: "Working on a passion project at a coffee shop", types: ["barista"] },
        { icon: "✈️", text: "Traveling internationally", types: ["fat"] },
        { icon: "🏠", text: "Same as now, but without the commute", types: ["regular"] },
        { icon: "🌴", text: "Living off investments I built early", types: ["coast"] }
      ]
    },
    {
      text: "How do you feel about work?",
      options: [
        { icon: "🚪", text: "I want to be completely done ASAP", types: ["lean"] },
        { icon: "☕", text: "I'd love part-time work I enjoy", types: ["barista"] },
        { icon: "💼", text: "I like it — I just want it optional", types: ["regular", "coast"] },
        { icon: "🎯", text: "I want freedom for expensive experiences", types: ["fat"] }
      ]
    },
    {
      text: "Pick a retirement home:",
      options: [
        { icon: "🏡", text: "A paid-off cabin or tiny house", types: ["lean"] },
        { icon: "🏢", text: "A cozy apartment in a walkable city", types: ["regular", "barista"] },
        { icon: "🏖️", text: "A beachfront property somewhere warm", types: ["fat"] },
        { icon: "🗺️", text: "Wherever — I'll figure it out later", types: ["coast"] }
      ]
    },
    {
      text: "What's your relationship with spending?",
      options: [
        { icon: "🪙", text: "Naturally frugal — I could live on little", types: ["lean"] },
        { icon: "⚖️", text: "Comfortable but not extravagant", types: ["regular"] },
        { icon: "💎", text: "Enjoy life without counting every dollar", types: ["fat"] },
        { icon: "⏳", text: "Front-load sacrifice now for freedom later", types: ["coast"] }
      ]
    },
    {
      text: "Would you keep earning money in retirement?",
      options: [
        { icon: "🚫", text: "Absolutely not — that defeats the purpose", types: ["lean", "regular", "fat"] },
        { icon: "☕", text: "Yes — part-time work I love", types: ["barista"] },
        { icon: "💻", text: "Maybe freelancing occasionally", types: ["barista", "coast"] }
      ]
    }
  ];

  var typeInfo = {
    lean:    { icon: "🍃", name: "Lean FIRE",    desc: "You want freedom fast and don't need luxury to be happy. Minimal spending, maximum independence." },
    regular: { icon: "📊", name: "Regular FIRE",  desc: "You want a balanced approach — comfortable retirement without extremes in either direction." },
    fat:     { icon: "🎯", name: "Fat FIRE",      desc: "You want freedom AND abundance. No compromises on lifestyle in retirement." },
    barista: { icon: "☕", name: "Barista FIRE",   desc: "You want freedom, not a full stop. Part-time work you enjoy while investments cover the rest." },
    coast:   { icon: "🌊", name: "Coast FIRE",    desc: "You want to front-load your investing, then coast to retirement without worrying about savings." }
  };

  function init() {
    var saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      try { result = JSON.parse(saved); } catch (e) {}
    }

    var btn = document.getElementById('btn-quiz');
    if (btn) btn.addEventListener('click', show);

    var closeBtn = document.getElementById('quiz-close');
    if (closeBtn) closeBtn.addEventListener('click', hide);

    var skipBtn = document.getElementById('quiz-skip');
    if (skipBtn) skipBtn.addEventListener('click', function() {
      if (!result) result = { type: 'regular', date: new Date().toISOString() };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(result));
      hide();
    });

    // Apply saved result to variant cards
    if (result) applyResult(result.type);
  }

  function show() {
    currentQuestion = 0;
    answers = [];
    var overlay = document.getElementById('quiz-overlay');
    if (overlay) {
      overlay.hidden = false;
      document.getElementById('quiz-results').hidden = true;
      renderQuestion();
    }
  }

  function hide() {
    var overlay = document.getElementById('quiz-overlay');
    if (overlay) overlay.hidden = true;
  }

  function renderQuestion() {
    var q = questions[currentQuestion];
    document.getElementById('quiz-question').textContent = q.text;

    // Progress dots
    var progressEl = document.getElementById('quiz-progress');
    progressEl.innerHTML = '';
    for (var i = 0; i < questions.length; i++) {
      var dot = document.createElement('div');
      dot.className = 'progress-dot' + (i < currentQuestion ? ' completed' : '') + (i === currentQuestion ? ' active' : '');
      progressEl.appendChild(dot);
    }

    // Answer cards
    var answersEl = document.getElementById('quiz-answers');
    answersEl.innerHTML = '';
    q.options.forEach(function(opt, idx) {
      var card = document.createElement('div');
      card.className = 'answer-card';
      card.innerHTML = '<div class="answer-icon">' + opt.icon + '</div><div class="answer-text">' + opt.text + '</div>';
      card.addEventListener('click', function() { selectAnswer(opt.types); });
      answersEl.appendChild(card);
    });
  }

  function selectAnswer(types) {
    answers.push(types);
    currentQuestion++;
    if (currentQuestion < questions.length) {
      renderQuestion();
    } else {
      calculateResult();
    }
  }

  function calculateResult() {
    var scores = { lean: 0, regular: 0, fat: 0, barista: 0, coast: 0 };
    answers.forEach(function(types) {
      types.forEach(function(t) { scores[t] = (scores[t] || 0) + 1; });
    });

    var winner = 'regular';
    var maxScore = 0;
    Object.keys(scores).forEach(function(t) {
      if (scores[t] > maxScore) { maxScore = scores[t]; winner = t; }
    });

    result = { type: winner, scores: scores, date: new Date().toISOString() };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(result));
    showResults(winner);
    applyResult(winner);
  }

  function showResults(type) {
    var info = typeInfo[type];
    var resultsEl = document.getElementById('quiz-results');
    resultsEl.hidden = false;
    document.querySelector('.quiz-container').style.display = 'none';
    document.querySelector('.quiz-actions').style.display = 'none';

    var content = resultsEl.querySelector('.results-content');
    content.innerHTML =
      '<div style="font-size:4rem">' + info.icon + '</div>' +
      '<h3 style="color:var(--accent-orange);font-size:1.5rem">' + info.name + '</h3>' +
      '<p style="max-width:400px;color:var(--text-secondary)">' + info.desc + '</p>' +
      '<button class="btn-primary" id="quiz-done">Let\'s Go!</button>';

    document.getElementById('quiz-done').addEventListener('click', function() {
      hide();
      document.querySelector('.quiz-container').style.display = '';
      document.querySelector('.quiz-actions').style.display = '';
      if (window.FireGamification) window.FireGamification.awardXP(50, 'Completed FIRE Type Quiz');
    });
  }

  function applyResult(type) {
    document.querySelectorAll('.variant-card').forEach(function(card) {
      card.classList.toggle('active', card.getAttribute('data-variant') === type);
    });
  }

  function getResult() { return result; }

  window.FireQuiz = {
    init: init,
    show: show,
    getResult: getResult
  };
})();
