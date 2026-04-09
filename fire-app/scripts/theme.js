/**
 * FireTheme - Dark/light mode, ember particles, star field, reduce-motion
 */
(function() {
  var isDark = false;
  var reduceMotion = false;
  var emberCanvas, emberCtx, embers = [];
  var starCanvas, starCtx, stars = [];
  var animationId = null;
  var EMBER_COUNT = 20;
  var STAR_COUNT = 80;

  function init() {
    var saved = localStorage.getItem('fire-theme');
    if (saved) {
      isDark = saved === 'dark';
    } else {
      isDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    }

    reduceMotion = localStorage.getItem('fire-reduce-motion') === 'true' ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    createCanvases();
    applyTheme();
    applyReduceMotion();

    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', function(e) {
      if (!localStorage.getItem('fire-theme')) {
        isDark = e.matches;
        applyTheme();
      }
    });

    var themeBtn = document.getElementById('theme-toggle');
    if (themeBtn) themeBtn.addEventListener('click', toggle);

    var motionBtn = document.getElementById('motion-toggle');
    if (motionBtn) motionBtn.addEventListener('click', function() {
      setReduceMotion(!reduceMotion);
    });
  }

  function applyTheme() {
    document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
    var themeBtn = document.getElementById('theme-toggle');
    if (themeBtn) {
      themeBtn.querySelector('span').textContent = isDark ? '☀️' : '🌙';
      themeBtn.title = isDark ? 'Switch to light mode' : 'Switch to dark mode';
    }
    localStorage.setItem('fire-theme', isDark ? 'dark' : 'light');

    if (isDark && !reduceMotion) {
      startParticles();
    } else {
      stopParticles();
    }
  }

  function toggle() {
    isDark = !isDark;
    applyTheme();
  }

  function setReduceMotion(val) {
    reduceMotion = val;
    document.documentElement.setAttribute('data-reduce-motion', String(reduceMotion));
    localStorage.setItem('fire-reduce-motion', String(reduceMotion));

    var motionBtn = document.getElementById('motion-toggle');
    if (motionBtn) {
      motionBtn.querySelector('span').textContent = reduceMotion ? '⏸️' : '✨';
      motionBtn.title = reduceMotion ? 'Enable motion' : 'Reduce motion';
    }

    if (reduceMotion) {
      stopParticles();
    } else if (isDark) {
      startParticles();
    }
  }

  function applyReduceMotion() {
    document.documentElement.setAttribute('data-reduce-motion', String(reduceMotion));
    var motionBtn = document.getElementById('motion-toggle');
    if (motionBtn) {
      motionBtn.querySelector('span').textContent = reduceMotion ? '⏸️' : '✨';
      motionBtn.title = reduceMotion ? 'Enable motion' : 'Reduce motion';
    }
  }

  function createCanvases() {
    starCanvas = document.createElement('canvas');
    starCanvas.className = 'star-canvas';
    document.body.appendChild(starCanvas);
    starCtx = starCanvas.getContext('2d');

    emberCanvas = document.createElement('canvas');
    emberCanvas.className = 'ember-canvas';
    document.body.appendChild(emberCanvas);
    emberCtx = emberCanvas.getContext('2d');

    handleResize();
    window.addEventListener('resize', handleResize);
    initStars();
    initEmbers();
  }

  function handleResize() {
    var w = window.innerWidth;
    var h = window.innerHeight;
    if (emberCanvas) { emberCanvas.width = w; emberCanvas.height = h; }
    if (starCanvas) { starCanvas.width = w; starCanvas.height = h; }
  }

  function initEmbers() {
    embers = [];
    for (var i = 0; i < EMBER_COUNT; i++) {
      embers.push(makeEmber(true));
    }
  }

  function makeEmber(randomY) {
    return {
      x: Math.random() * window.innerWidth,
      y: randomY ? Math.random() * window.innerHeight : window.innerHeight + Math.random() * 50,
      size: 1 + Math.random() * 3,
      speedY: 0.3 + Math.random() * 0.7,
      speedX: (Math.random() - 0.5) * 0.3,
      opacity: 0.15 + Math.random() * 0.35,
      phase: Math.random() * Math.PI * 2
    };
  }

  function initStars() {
    stars = [];
    for (var i = 0; i < STAR_COUNT; i++) {
      stars.push({
        x: Math.random() * window.innerWidth,
        y: Math.random() * window.innerHeight,
        size: 0.5 + Math.random() * 1.5,
        opacity: 0.1 + Math.random() * 0.5,
        speed: 0.005 + Math.random() * 0.015,
        phase: Math.random() * Math.PI * 2
      });
    }
  }

  function startParticles() {
    if (!emberCanvas || !starCanvas) return;
    if (animationId) return;
    animate();
  }

  function stopParticles() {
    if (animationId) {
      cancelAnimationFrame(animationId);
      animationId = null;
    }
    if (emberCtx) emberCtx.clearRect(0, 0, emberCanvas.width, emberCanvas.height);
    if (starCtx) starCtx.clearRect(0, 0, starCanvas.width, starCanvas.height);
  }

  function animate() {
    var w = emberCanvas.width;
    var h = emberCanvas.height;

    // Stars
    starCtx.clearRect(0, 0, w, h);
    for (var i = 0; i < stars.length; i++) {
      var s = stars[i];
      s.phase += s.speed;
      var a = s.opacity * (0.4 + 0.6 * Math.sin(s.phase));
      starCtx.beginPath();
      starCtx.arc(s.x, s.y, s.size, 0, Math.PI * 2);
      starCtx.fillStyle = 'rgba(255,255,255,' + a + ')';
      starCtx.fill();
    }

    // Embers
    emberCtx.clearRect(0, 0, w, h);
    for (var j = 0; j < embers.length; j++) {
      var e = embers[j];
      e.y -= e.speedY;
      e.x += e.speedX + Math.sin(e.phase) * 0.15;
      e.phase += 0.02;

      if (e.y < -10) {
        embers[j] = makeEmber(false);
        continue;
      }

      var fo = e.opacity * (0.6 + 0.4 * Math.sin(e.phase));
      emberCtx.beginPath();
      emberCtx.arc(e.x, e.y, e.size, 0, Math.PI * 2);
      emberCtx.fillStyle = 'rgba(245,158,11,' + fo + ')';
      emberCtx.fill();
    }

    animationId = requestAnimationFrame(animate);
  }

  window.FireTheme = {
    init: init,
    toggle: toggle,
    setReduceMotion: setReduceMotion
  };
})();
