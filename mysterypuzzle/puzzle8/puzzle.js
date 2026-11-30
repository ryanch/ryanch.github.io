(function () {
  // Progressive hints, one per click.
  var HINTS = [
    "Records: the thief only takes from the right-hand side, at the very end of the street. Look at the right-hand end of each numbered line in the Field Narrative.",
    "Records: in this file, a color is never just a color. Read the word that comes straight after each one, top to bottom.",
    "Records: say the name of each exhibit out loud, starting from the bottom photo and working up."
  ];
  var shown = 0;
  var btn = document.getElementById("ds-hint");
  var list = document.getElementById("ds-hints");
  btn.addEventListener("click", function () {
    var li = document.createElement("li");
    li.textContent = HINTS[shown++];
    list.appendChild(li);
    if (shown >= HINTS.length) btn.hidden = true;
  });

  // Classified bars: a little joke instead of the hidden text.
  var JOKES = [
    "Nice try. Clearance level: Gnome.",
    "Access denied. Please consult your nearest heron.",
    "This line is classified. Even the gnomes don't know."
  ];
  var toast = document.getElementById("ds-toast");
  var timer = null, j = 0;
  var bars = document.querySelectorAll(".ds-x");
  for (var i = 0; i < bars.length; i++) {
    bars[i].title = "Classified";
    bars[i].addEventListener("click", function () {
      toast.textContent = JOKES[j++ % JOKES.length];
      toast.hidden = false;
      clearTimeout(timer);
      timer = setTimeout(function () { toast.hidden = true; }, 2200);
    });
  }
})();
