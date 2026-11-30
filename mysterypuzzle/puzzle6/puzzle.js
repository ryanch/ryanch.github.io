(function () {
  // Intercepted microdots (letters missing) shown in this order.
  var microdots = [
    "yangldnvyeal",
    "tgerliooalaeal",
    "eruchdpainudan",
    "ammerchselrillplirs",
    "fncingboingskingennis",
    "hapboeianocllo"
  ];
  // Code book categories, alphabetical.
  var categories = ["Animals", "Colors", "Countries", "Instruments", "Sports", "Tools"];

  function scratch(key, cls) {
    var el = document.createElement("input");
    el.type = "text";
    el.className = cls || "dd-scratch";
    el.setAttribute("aria-label", "scratch space");
    el.autocomplete = "off";
    try { el.value = localStorage.getItem(key) || ""; } catch (e) {}
    el.addEventListener("input", function () {
      try { localStorage.setItem(key, el.value); } catch (e) {}
    });
    return el;
  }

  // Ring is a 100x100 unit box. Cells of diameter d sit on a circle of radius R,
  // so neighbouring cells touch: d = 2 R sin(PI / n). Start at the top, go clockwise.
  var R = 43;
  var dots = document.getElementById("dd-dots");
  microdots.forEach(function (s, i) {
    var n = s.length;
    var d = 2 * R * Math.sin(Math.PI / n);
    var ring = document.createElement("div");
    ring.className = "dd-ring";
    s.split("").forEach(function (ch, k) {
      var a = -Math.PI / 2 + (2 * Math.PI * k) / n;
      var c = document.createElement("span");
      c.className = "dd-cell";
      c.textContent = ch;
      c.style.left = (50 + R * Math.cos(a)) + "%";
      c.style.top = (50 + R * Math.sin(a)) + "%";
      c.style.width = c.style.height = d + "%";
      c.style.fontSize = (d * 0.5) + "cqw";
      ring.appendChild(c);
    });
    ring.appendChild(scratch("p6-dot-" + i, "dd-center"));
    dots.appendChild(ring);
  });

  var book = document.getElementById("dd-book");
  categories.forEach(function (name, i) {
    var row = document.createElement("div");
    row.className = "dd-row";
    var label = document.createElement("div");
    label.className = "dd-cat";
    label.textContent = name;
    row.appendChild(label);
    row.appendChild(scratch("p6-cat-" + i));
    book.appendChild(row);
  });
})();
