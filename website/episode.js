// Episode pages (/episodes/<number>-<slug>), written by scripts/build-episode-pages.js.
// Everything here is an extra on top of plain links, so the pages work without JS:
//   - Times (chapters, Try this items, transcript paragraphs) are links to that moment on YouTube.
//     With JS they seek the player on the page instead and start it, using the YouTube IFrame API.
//     The API loads on the first click (or hover/focus) of a time, not on page load.
//   - Chapter "Read" links open the collapsed transcript and scroll to that chapter.
//   - Copy buttons copy a prompt. They stay hidden without JS.
(function () {
  var frame = document.querySelector('[data-player]');
  var player = null;
  var ready = null;

  function loadPlayer() {
    if (ready) return ready;
    ready = new Promise(function (resolve, reject) {
      function make() {
        player = new window.YT.Player(frame, {
          events: { onReady: function () { resolve(player); } }
        });
      }
      if (window.YT && window.YT.Player) return make();
      var prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = function () {
        if (prev) prev();
        make();
      };
      var s = document.createElement('script');
      s.src = 'https://www.youtube.com/iframe_api';
      s.async = true;
      s.onerror = function () { ready = null; reject(new Error('YouTube API did not load')); };
      document.head.appendChild(s);
    });
    return ready;
  }

  function onPhone() {
    return window.matchMedia && window.matchMedia('(max-width: 640px)').matches;
  }

  if (frame) {
    var warm = function (e) {
      if (e.target.closest && e.target.closest('[data-seek]')) loadPlayer().catch(function () {});
    };
    document.addEventListener('pointerover', warm, { passive: true });
    document.addEventListener('focusin', warm);
    document.addEventListener('touchstart', warm, { passive: true });

    document.addEventListener('click', function (e) {
      var link = e.target.closest && e.target.closest('[data-seek]');
      if (!link || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button > 0) return;
      e.preventDefault();
      var t = Number(link.getAttribute('data-seek')) || 0;
      if (onPhone()) frame.scrollIntoView({ behavior: 'smooth', block: 'center' });
      loadPlayer().then(function (p) {
        p.seekTo(t, true);
        p.playVideo();
      }, function () {
        // The API is blocked or offline: fall back to the YouTube link.
        window.open(link.href, '_blank', 'noopener');
      });
    });
  }

  // The transcript is collapsed. Open it before jumping to a chapter heading inside it.
  var transcript = document.querySelector('[data-transcript]');
  function openTo(id, smooth) {
    var target = id && document.getElementById(id);
    if (!transcript || !target || !transcript.contains(target)) return false;
    transcript.open = true;
    target.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' });
    return true;
  }
  document.addEventListener('click', function (e) {
    var link = e.target.closest && e.target.closest('a[data-read]');
    if (!link) return;
    var id = link.getAttribute('href').slice(1);
    if (openTo(id, true)) {
      e.preventDefault();
      if (history.replaceState) history.replaceState(null, '', '#' + id);
    }
  });
  if (location.hash) openTo(decodeURIComponent(location.hash.slice(1)), false);
  window.addEventListener('hashchange', function () { openTo(decodeURIComponent(location.hash.slice(1)), false); });

  // Copy buttons, same labels as the Builds page.
  document.querySelectorAll('[data-copy]').forEach(function (b) {
    var idle = b.textContent;
    b.hidden = false;
    b.addEventListener('click', function () {
      var text = document.getElementById(b.getAttribute('data-copy')).textContent;
      function label(msg) { b.textContent = msg; setTimeout(function () { b.textContent = idle; }, 2200); }
      function fallback() { label('Copy from text'); }
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(function () { label('Copied!'); }, fallback);
      else fallback();
    });
  });
})();
