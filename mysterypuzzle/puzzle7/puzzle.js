(function () {
  // ---------------------------------------------------------------- data
  // Intersection letters, row by row (6 columns x 5 rows).
  var LETTERS = [
    "SNESES",
    "TBLUEJ",
    "ALEOHQ",
    "KOWPER",
    "LOCYVX"
  ];
  var COLS = 6, ROWS = 5;
  var X0 = 80, DX = 128, Y0 = 70, DY = 110;

  // The route actually taken, as [col,row] intersections. Starts at the port.
  // Reads: L O O K A T B L U E H O U S E S  ->  "LOOK AT BLUE HOUSES"
  var ROUTE = [
    [0,4],[1,4],[1,3],[0,3],[0,2],[0,1],[1,1],[2,1],
    [3,1],[4,1],[4,2],[3,2],[3,1],[3,0],[4,0],[5,0]
  ];
  var START = [0, 4];

  // Houses: [colour, block col, block row, corner]. A house sits in the corner of a
  // block, right beside one intersection; that intersection's letter is the one it
  // points to. The blue houses read S-L-E-E-P-E-R west to east.
  var HOUSES = [
    ["blue",0,0,"tl"], ["blue",1,1,"bl"], ["blue",1,0,"tr"], ["blue",2,2,"tl"],
    ["blue",2,2,"br"], ["blue",3,2,"br"], ["blue",4,2,"br"],
    ["red",3,0,"tl"],    ["red",0,1,"br"],    ["red",2,1,"br"],
    ["green",0,2,"tr"],  ["green",1,0,"bl"],  ["green",4,3,"tl"],
    ["yellow",1,2,"tl"], ["yellow",3,0,"br"], ["yellow",3,2,"tl"],
    ["orange",4,1,"bl"], ["orange",0,2,"bl"], ["orange",2,3,"tl"],
    ["purple",3,1,"tr"], ["purple",1,2,"br"], ["purple",4,1,"tr"]
  ];
  function housePos(h) {
    var c = h[1], r = h[2], k = h[3];
    var x = k.charAt(1) === "l" ? px(c) + 28 : px(c + 1) - 28;
    var y = k.charAt(0) === "t" ? py(r) + 28 : py(r + 1) - 24;
    return [x, y];
  }

  // Labelled blocks [blockCol, blockRow, text, kind]
  var LANDMARKS = [
    [2,0,"CATHEDRAL","church"], [4,0,"HOSPITAL","hospital"],
    [0,3,"FISH MARKET","market"], [1,3,"PARK","park"],
    [3,3,"STATION","station"]
  ];

  // Timeline: 8:00 AM .. 10:00 AM.
  // kind: "sighting" (a dot on the map at the street between the two nodes of dir;
  // the direction of travel is only given in the text), or text-only "radio",
  // "witness" and "report". Exactly 5 sightings have map markings.
  var CLUES = [
    { time: "8:00 AM", kind: "report", text: "Surveillance log: suspect taken off the container ship and placed in a dark van at the port gate. The van leaves the dock at 8:00." },
    { time: "8:05 AM", kind: "witness", text: "A dock worker watched the van pull away from the water, driving east along the waterfront road." },
    { time: "8:10 AM", kind: "sighting", seg: [[1,4],[1,3]], dir: [[1,4],[1,3]],
      text: "Traffic camera outside the fish market: the van turned away from the waterfront and drove north, fish market on its left." },
    { time: "8:15 AM", kind: "radio", text: "\"Unit 4 to base. They went west at the junction. Repeat, west. Towards the market. Over.\"" },
    { time: "8:20 AM", kind: "witness", text: "A baker unloading on the western edge of town saw the van go by, heading north." },
    { time: "8:30 AM", kind: "radio", text: "\"They didn't turn. Still going north along the edge of town. Straight on. Over.\"" },
    { time: "8:35 AM", kind: "sighting", seg: [[0,1],[1,1]], dir: [[0,1],[1,1]],
      text: "A paper boy at the top of the western road saw the van take a right and head east." },
    { time: "8:40 AM", kind: "radio", text: "\"Van keeps rolling east. No turns. Traffic is light.\"" },
    { time: "8:50 AM", kind: "witness", text: "Cathedral caretaker: a van drove past heading east. The cathedral was on its left." },
    { time: "8:55 AM", kind: "sighting", seg: [[3,1],[4,1]], dir: [[3,1],[4,1]],
      text: "Street vendor reports the same van going east again. No turn yet." },
    { time: "9:05 AM", kind: "radio", text: "\"Van turned right. Heading for the station. I repeat, they are heading for the station.\"" },
    { time: "9:15 AM", kind: "sighting", seg: [[4,2],[3,2]], dir: [[4,2],[3,2]],
      text: "A station guard saw the van pass by on the road above the station, driving west." },
    { time: "9:25 AM", kind: "radio", text: "\"They're circling the block! They just crossed their own tracks, straight over the junction we passed earlier. Now northbound.\"" },
    { time: "9:35 AM", kind: "witness", text: "The cathedral caretaker again: the van went north past the cathedral. Cathedral on their left this time." },
    { time: "9:45 AM", kind: "radio", text: "\"Hard right at the top road. Eastbound. Hospital's coming up on the right.\"" },
    { time: "10:00 AM", kind: "sighting", seg: [[4,0],[5,0]], dir: [[4,0],[5,0]],
      text: "A nurse on her break saw the van go east, hospital on its right, and stop at the last house on the road. Radio then went silent." }
  ];

  // ------------------------------------------------------------- helpers
  function px(c) { return X0 + DX * c; }
  function py(r) { return Y0 + DY * r; }
  function nodeKey(n) { return n[0] + "," + n[1]; }
  function edgeKey(a, b) {
    var ka = nodeKey(a), kb = nodeKey(b);
    return ka < kb ? ka + "|" + kb : kb + "|" + ka;
  }
  function letterAt(n) { return LETTERS[n[1]].charAt(n[0]); }
  function sameNode(a, b) { return a[0] === b[0] && a[1] === b[1]; }
  function adjacent(a, b) { return Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) === 1; }

  var DATA = { LETTERS: LETTERS, ROUTE: ROUTE, START: START, HOUSES: HOUSES, housePos: housePos, CLUES: CLUES,
               COLS: COLS, ROWS: ROWS, edgeKey: edgeKey, letterAt: letterAt, adjacent: adjacent };
  if (typeof document === "undefined") {
    if (typeof module !== "undefined") module.exports = DATA;
    return;
  }

  // -------------------------------------------------------------- render
  var NS = "http://www.w3.org/2000/svg";
  function el(parent, name, attrs, text) {
    var e = document.createElementNS(NS, name);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (text !== undefined) e.textContent = text;
    parent.appendChild(e);
    return e;
  }

  var svg = document.getElementById("sh-map");
  var W = 800, H = 600;
  svg.setAttribute("viewBox", "0 0 " + W + " " + H);

  // Ground and water (harbour in the bottom-left corner).
  el(svg, "rect", { x: 0, y: 0, width: W, height: H, fill: "#d9d3c1" });
  el(svg, "path", { d: "M0 0 L48 0 L48 545 L" + W + " 545 L" + W + " " + H + " L0 " + H + " Z", fill: "#6fa8c9" });
  el(svg, "text", { x: 24, y: 300, class: "sh-water", transform: "rotate(-90 24 300)" }, "HARBOUR");

  // City blocks.
  for (var br = 0; br < ROWS - 1; br++) {
    for (var bc = 0; bc < COLS - 1; bc++) {
      el(svg, "rect", { x: px(bc) + 14, y: py(br) + 14, width: DX - 28, height: DY - 28, rx: 6, fill: "#e9e4d3" });
    }
  }
  LANDMARKS.forEach(function (m) {
    var x = px(m[0]) + 14, y = py(m[1]) + 14, w = DX - 28, h = DY - 28;
    var fill = m[3] === "park" ? "#a9d18e" : m[3] === "market" ? "#e6c9a8" : "#cfc8b0";
    el(svg, "rect", { x: x, y: y, width: w, height: h, rx: 6, fill: fill, stroke: "#9b937a", "stroke-width": 1 });
    el(svg, "text", { x: x + w / 2, y: y + h / 2 + 4, class: "sh-landmark" }, m[2]);
  });

  // Streets.
  var streets = el(svg, "g", {});
  function street(a, b) {
    el(streets, "line", { x1: px(a[0]), y1: py(a[1]), x2: px(b[0]), y2: py(b[1]), stroke: "#8c8a86", "stroke-width": 16, "stroke-linecap": "round" });
    el(streets, "line", { x1: px(a[0]), y1: py(a[1]), x2: px(b[0]), y2: py(b[1]), stroke: "#fff", "stroke-width": 1.5, "stroke-dasharray": "8 8", opacity: .55 });
  }
  var segs = [];
  for (var r = 0; r < ROWS; r++) for (var c = 0; c < COLS; c++) {
    if (c < COLS - 1) segs.push([[c, r], [c + 1, r]]);
    if (r < ROWS - 1) segs.push([[c, r], [c, r + 1]]);
  }
  segs.forEach(function (s) { street(s[0], s[1]); });

  // Houses.
  var COLORS = { blue: "#1f6feb", red: "#d64545", green: "#2e9e5b", yellow: "#e8c11a",
                 orange: "#ee8a3b", purple: "#8e5bc4" };
  HOUSES.forEach(function (h) {
    var p = housePos(h);
    var g = el(svg, "g", { transform: "translate(" + p[0] + "," + p[1] + ")" });
    el(g, "rect", { x: -9, y: -6, width: 18, height: 14, fill: COLORS[h[0]], stroke: "#333", "stroke-width": 1 });
    el(g, "polygon", { points: "-11,-6 0,-16 11,-6", fill: COLORS[h[0]], stroke: "#333", "stroke-width": 1 });
    var t = document.createElementNS(NS, "title"); t.textContent = h[0] + " house"; g.appendChild(t);
  });

  // Drawn path layer (under nodes, above houses).
  var pathLayer = el(svg, "g", {});
  // Clue layer.
  var clueLayer = el(svg, "g", {});

  // Hit targets for streets.
  var hitLayer = el(svg, "g", {});
  segs.forEach(function (s) {
    var ln = el(hitLayer, "line", { x1: px(s[0][0]), y1: py(s[0][1]), x2: px(s[1][0]), y2: py(s[1][1]), class: "sh-hit" });
    ln.addEventListener("click", function () { clickSeg(s[0], s[1]); });
  });

  // Intersection nodes.
  var nodeEls = {};
  var nodeLayer = el(svg, "g", {});
  for (var rr = 0; rr < ROWS; rr++) for (var cc = 0; cc < COLS; cc++) {
    var g = el(nodeLayer, "g", { class: "sh-node", "pointer-events": "none" });
    var ci = el(g, "circle", { cx: px(cc), cy: py(rr), r: 13 });
    el(g, "text", { x: px(cc), y: py(rr) + 5 }, LETTERS[rr].charAt(cc));
    nodeEls[cc + "," + rr] = ci;
  }

  // Start marker.
  var sg = el(svg, "g", { "pointer-events": "none" });
  el(sg, "circle", { cx: px(START[0]), cy: py(START[1]), r: 24, fill: "none", stroke: "#e03131", "stroke-width": 4, class: "sh-pulse" });
  var lbl = el(sg, "g", { transform: "translate(" + (px(START[0]) + 32) + "," + (py(START[1]) + 30) + ")" });
  el(lbl, "rect", { x: 0, y: -16, width: 128, height: 24, rx: 4, fill: "#e03131" });
  el(lbl, "text", { x: 64, y: 1, class: "sh-start-label" }, "START: PORT 8 AM");

  // Compass.
  var cg = el(svg, "g", { transform: "translate(760,50)", "pointer-events": "none" });
  el(cg, "circle", { r: 24, fill: "#fff", stroke: "#555", "stroke-width": 1.5, opacity: .9 });
  el(cg, "polygon", { points: "0,-18 6,4 0,0 -6,4", fill: "#c92a2a" });
  el(cg, "text", { x: 0, y: 18, class: "sh-compass" }, "N");

  // ------------------------------------------------------------- clues
  var slider = document.getElementById("sh-slider");
  var ticks = document.getElementById("sh-ticks");
  var timeEl = document.getElementById("sh-time");
  var kindEl = document.getElementById("sh-kind");
  var textEl = document.getElementById("sh-text");
  var panel = document.getElementById("sh-clue");

  function hourLabel(i) { return CLUES[i].time; }
  function arrowAt(parent, x, y, angle, fill, scale) {
    return el(parent, "polygon", {
      points: "-14,-9 6,-9 6,-16 20,0 6,16 6,9 -14,9",
      fill: fill, stroke: "#222", "stroke-width": 1.5,
      transform: "translate(" + x + "," + y + ") rotate(" + angle + ") scale(" + (scale || 1) + ")"
    });
  }
  function angleOf(a, b) {
    return Math.atan2(py(b[1]) - py(a[1]), px(b[0]) - px(a[0])) * 180 / Math.PI;
  }

  for (var i = 0; i < CLUES.length; i++) {
    var sp = document.createElement("span");
    sp.textContent = hourLabel(i).replace(" AM", "");
    sp.setAttribute("data-i", i);
    sp.className = i % 2 ? "sh-odd" : "";
    sp.addEventListener("click", (function (n) { return function () { slider.value = n; showClue(n); }; })(i));
    ticks.appendChild(sp);
  }
  slider.max = CLUES.length - 1;

  function showClue(i) {
    var cl = CLUES[i];
    while (clueLayer.firstChild) clueLayer.removeChild(clueLayer.firstChild);
    timeEl.textContent = hourLabel(i);
    textEl.textContent = cl.text;
    panel.className = "sh-clue sh-" + cl.kind;
    kindEl.textContent = cl.kind === "radio" ? "RADIO CHATTER" : cl.kind === "sighting" ? "SIGHTING" : cl.kind === "witness" ? "WITNESS" : "SURVEILLANCE LOG";
    Array.prototype.forEach.call(ticks.children, function (t, k) { t.className = (k % 2 ? "sh-odd" : "") + (k === i ? " sh-on" : ""); });
    if (cl.kind === "sighting") {
      var a = cl.dir[0], b = cl.dir[1];
      var mx = (px(a[0]) + px(b[0])) / 2, my = (py(a[1]) + py(b[1])) / 2;
      el(clueLayer, "circle", { cx: mx, cy: my, r: 22, fill: "rgba(255,255,255,.55)", stroke: "#e03131", "stroke-width": 2, class: "sh-pulse" });
      el(clueLayer, "circle", { cx: mx, cy: my, r: 9, fill: "#e03131", stroke: "#fff", "stroke-width": 3 });
      var tag = el(clueLayer, "g", { transform: "translate(" + mx + "," + (my - 36) + ")" });
      el(tag, "rect", { x: -32, y: -12, width: 64, height: 20, rx: 4, fill: "#212529" });
      el(tag, "text", { x: 0, y: 3, class: "sh-tag" }, hourLabel(i));
    }
  }
  slider.addEventListener("input", function () { showClue(parseInt(slider.value, 10)); });

  // ---------------------------------------------------------- drawing
  var STORE = "puzzle7-path";
  var path = [START.slice()];     // visited nodes in order
  var used = {};                  // edge key -> true
  var statusEl = document.getElementById("sh-status");
  var readout = document.getElementById("sh-readout");

  try {
    var saved = JSON.parse(localStorage.getItem(STORE) || "null");
    if (saved && saved.length) {
      var ok = sameNode(saved[0], START);
      for (var s = 1; ok && s < saved.length; s++) ok = adjacent(saved[s - 1], saved[s]) && !used[edgeKey(saved[s - 1], saved[s])] && (used[edgeKey(saved[s - 1], saved[s])] = true);
      if (ok) path = saved; else used = {};
    }
  } catch (e) { used = {}; }
  if (path.length > 1 && !Object.keys(used).length) {
    for (var u = 1; u < path.length; u++) used[edgeKey(path[u - 1], path[u])] = true;
  }

  function save() { try { localStorage.setItem(STORE, JSON.stringify(path)); } catch (e) {} }

  function clickSeg(a, b) {
    var end = path[path.length - 1];
    var key = edgeKey(a, b);
    var last = path.length > 1 ? edgeKey(path[path.length - 2], end) : null;
    if (used[key]) {
      if (key === last) { delete used[key]; path.pop(); status("Removed the last segment."); }
      else status("That street is already part of the path. Only the last segment can be removed.");
    } else if (sameNode(a, end)) { path.push(b.slice()); used[key] = true; status(""); }
    else if (sameNode(b, end)) { path.push(a.slice()); used[key] = true; status(""); }
    else status("The path must continue from where it ended. It starts at the port.");
    save(); draw();
  }
  function status(msg) { statusEl.textContent = msg; }

  function draw() {
    while (pathLayer.firstChild) pathLayer.removeChild(pathLayer.firstChild);
    for (var k in nodeEls) nodeEls[k].setAttribute("class", "");
    for (var j = 1; j < path.length; j++) {
      var a = path[j - 1], b = path[j];
      el(pathLayer, "line", { x1: px(a[0]), y1: py(a[1]), x2: px(b[0]), y2: py(b[1]), stroke: "#f08c00", "stroke-width": 9, "stroke-linecap": "round", opacity: .92 });
    }
    for (var m = 1; m < path.length; m++) {
      var p = path[m - 1], q = path[m];
      arrowAt(pathLayer, (px(p[0]) + px(q[0])) / 2, (py(p[1]) + py(q[1])) / 2, angleOf(p, q), "#fff", .6);
    }
    path.forEach(function (n) { nodeEls[nodeKey(n)].setAttribute("class", "sh-on"); });
    nodeEls[nodeKey(path[path.length - 1])].setAttribute("class", "sh-on sh-end");
    readout.textContent = path.map(letterAt).join(" ");
  }

  document.getElementById("sh-reset").addEventListener("click", function () {
    path = [START.slice()]; used = {}; status(""); save(); draw();
  });

  showClue(0);
  draw();
})();
