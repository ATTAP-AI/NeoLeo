// Tall on a phone held upright, wide everywhere else. Changing it keeps the place.
(function () {
  var film = document.getElementById("film"), row = document.getElementById("shape"), now = "wide", V = "?v=20261224-a";
  function pick(v) {
    if (v !== now) {
      var at = film.currentTime, on = !film.paused; now = v;
      film.width = v === "tall" ? 1080 : 1920; film.height = v === "tall" ? 1920 : 1080;
      film.poster = "video/poster-" + v + ".jpg" + V; film.src = "video/walkthrough-" + v + ".mp4" + V;
      if (at > 0) film.addEventListener("loadedmetadata", function () { film.currentTime = at; }, { once: true });
      if (on) film.play().catch(function () {});
    }
    row.querySelectorAll("button").forEach(function (b) { b.setAttribute("aria-pressed", b.dataset.v === v); });
  }
  row.hidden = false; row.addEventListener("click", function (e) { var b = e.target.closest("button"); if (b) pick(b.dataset.v); });
  pick(matchMedia("(max-width: 600px) and (orientation: portrait)").matches ? "tall" : "wide");
})();
