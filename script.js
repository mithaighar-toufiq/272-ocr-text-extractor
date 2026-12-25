"use strict";

/* 272 OCR Text Extractor - limited template-matching demo.
   Not Tesseract, not a cloud LLM, not deep learning. It recognizes only
   the built-in 5x7 pixel font below (A-Z, 0-9, space, hyphen), rendered
   cleanly in one line. Arbitrary photos are not reliably recognized. */

var MAX_LEN = 24;
var HISTORY_KEY = "ocrHistory272";
var CHARSET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-";

/* 5x7 pixel font. Each glyph is 7 rows of 5 cells; # is ink. */
var FONT = {
  "A": [".###.", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
  "B": ["####.", "#...#", "#...#", "####.", "#...#", "#...#", "####."],
  "C": [".####", "#....", "#....", "#....", "#....", "#....", ".####"],
  "D": ["####.", "#...#", "#...#", "#...#", "#...#", "#...#", "####."],
  "E": ["#####", "#....", "#....", "####.", "#....", "#....", "#####"],
  "F": ["#####", "#....", "#....", "####.", "#....", "#....", "#...."],
  "G": [".####", "#....", "#....", "#.###", "#...#", "#...#", ".###."],
  "H": ["#...#", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
  "I": [".###.", "..#..", "..#..", "..#..", "..#..", "..#..", ".###."],
  "J": ["..###", "...#.", "...#.", "...#.", "...#.", "#..#.", ".##.."],
  "K": ["#...#", "#..#.", "#.#..", "##...", "#.#..", "#..#.", "#...#"],
  "L": ["#....", "#....", "#....", "#....", "#....", "#....", "#####"],
  "M": ["#...#", "##.##", "#.#.#", "#.#.#", "#...#", "#...#", "#...#"],
  "N": ["#...#", "##..#", "#.#.#", "#..##", "#...#", "#...#", "#...#"],
  "O": [".###.", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
  "P": ["####.", "#...#", "#...#", "####.", "#....", "#....", "#...."],
  "Q": [".###.", "#...#", "#...#", "#...#", "#.#.#", "#..#.", ".##.#"],
  "R": ["####.", "#...#", "#...#", "####.", "#.#..", "#..#.", "#...#"],
  "S": [".####", "#....", "#....", ".###.", "....#", "....#", "####."],
  "T": ["#####", "..#..", "..#..", "..#..", "..#..", "..#..", "..#.."],
  "U": ["#...#", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
  "V": ["#...#", "#...#", "#...#", "#...#", "#...#", ".#.#.", "..#.."],
  "W": ["#...#", "#...#", "#...#", "#.#.#", "#.#.#", "##.##", "#...#"],
  "X": ["#...#", ".#.#.", "..#..", "..#..", "..#..", ".#.#.", "#...#"],
  "Y": ["#...#", "#...#", ".#.#.", "..#..", "..#..", "..#..", "..#.."],
  "Z": ["#####", "....#", "...#.", "..#..", ".#...", "#....", "#####"],
  "0": [".###.", "#..##", "#.#.#", "##..#", "#...#", "#...#", ".###."],
  "1": ["..#..", ".##..", "..#..", "..#..", "..#..", "..#..", ".###."],
  "2": [".###.", "#...#", "....#", "...#.", "..#..", ".#...", "#####"],
  "3": ["#####", "...#.", "..#..", "...#.", "....#", "#...#", ".###."],
  "4": ["...#.", "..##.", ".#.#.", "#..#.", "#####", "...#.", "...#."],
  "5": ["#####", "#....", "####.", "....#", "....#", "#...#", ".###."],
  "6": ["..#..", ".#...", "#....", "####.", "#...#", "#...#", ".###."],
  "7": ["#####", "....#", "...#.", "..#..", "..#..", "..#..", "..#.."],
  "8": [".###.", "#...#", "#...#", ".###.", "#...#", "#...#", ".###."],
  "9": [".###.", "#...#", "#...#", ".####", "....#", "...#.", "..#.."],
  "-": [".....", ".....", ".....", "#####", ".....", ".....", "....."]
};

function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, function (ch) {
    return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
  });
}

function normalizeText(raw) {
  return String(raw || "").toUpperCase().replace(/\s+/g, " ").trim();
}

function validateText(raw) {
  var text = normalizeText(raw);
  if (text === "") {
    return { ok: false, text: text, error: "Type some text first, or press a sample button." };
  }
  if (text.length > MAX_LEN) {
    return { ok: false, text: text, error: "Text is " + text.length + " characters. This demo renders at most " + MAX_LEN + " characters in one line." };
  }
  var bad = [];
  for (var i = 0; i < text.length; i++) {
    var ch = text[i];
    if (ch !== " " && CHARSET.indexOf(ch) === -1 && bad.indexOf(ch) === -1) { bad.push(ch); }
  }
  if (bad.length > 0) {
    return { ok: false, text: text, error: "Unsupported character(s): " + bad.join(" ") + ". The template set only contains A-Z, 0-9, space and hyphen." };
  }
  return { ok: true, text: text, error: "" };
}

/* Deterministic seeded RNG so the noise option is reproducible. */
function mulberry32(seed) {
  var a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    var t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function drawGlyph(ctx, ch, x, y, scale) {
  var glyph = FONT[ch];
  if (!glyph) { return; }
  for (var r = 0; r < 7; r++) {
    for (var c = 0; c < 5; c++) {
      if (glyph[r][c] === "#") {
        ctx.fillRect(x + c * scale, y + r * scale, scale, scale);
      }
    }
  }
}

function renderTextToCanvas(canvas, text, scale, noiseFraction) {
  var pad = scale * 2;
  var width = pad * 2 + text.length * 7 * scale - 2 * scale;
  var height = pad * 2 + 7 * scale;
  canvas.width = Math.max(width, 10);
  canvas.height = height;
  var ctx = canvas.getContext("2d");
  if (!ctx) { return null; }
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#16283f";
  for (var i = 0; i < text.length; i++) {
    drawGlyph(ctx, text[i], pad + i * 7 * scale, pad, scale);
  }
  if (noiseFraction > 0) {
    var rand = mulberry32(42);
    var dots = Math.floor(canvas.width * canvas.height * noiseFraction);
    var dotSize = Math.max(1, Math.round(scale / 2));
    for (var d = 0; d < dots; d++) {
      var nx = Math.floor(rand() * (canvas.width - dotSize));
      var ny = Math.floor(rand() * (canvas.height - dotSize));
      ctx.fillRect(nx, ny, dotSize, dotSize);
    }
  }
  return { width: canvas.width, height: canvas.height };
}

function drawTemplateSet(canvas) {
  var scale = 3;
  var lines = ["ABCDEFGHIJKLM", "NOPQRSTUVWXYZ", "0123456789-"];
  var pad = scale * 2;
  canvas.width = pad * 2 + 13 * 7 * scale - 2 * scale;
  canvas.height = pad * 2 + lines.length * 10 * scale - 3 * scale;
  var ctx = canvas.getContext("2d");
  if (!ctx) { return; }
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#16283f";
  lines.forEach(function (line, row) {
    for (var i = 0; i < line.length; i++) {
      drawGlyph(ctx, line[i], pad + i * 7 * scale, pad + row * 10 * scale, scale);
    }
  });
}

function canvasToMatrix(canvas) {
  var ctx = canvas.getContext("2d");
  if (!ctx || typeof ctx.getImageData !== "function") { return null; }
  var image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  var matrix = [];
  for (var y = 0; y < canvas.height; y++) {
    var row = [];
    for (var x = 0; x < canvas.width; x++) {
      var idx = (y * canvas.width + x) * 4;
      var luminance = 0.299 * image.data[idx] + 0.587 * image.data[idx + 1] + 0.114 * image.data[idx + 2];
      var alpha = image.data[idx + 3];
      row.push(alpha > 40 && luminance < 140 ? 1 : 0);
    }
    matrix.push(row);
  }
  return matrix;
}

/* Trim empty borders, then resample to 5x7 by majority vote per cell. */
function normalizeGlyph(matrix) {
  var minRow = Infinity, maxRow = -1, minCol = Infinity, maxCol = -1;
  for (var r = 0; r < matrix.length; r++) {
    for (var c = 0; c < matrix[r].length; c++) {
      if (matrix[r][c]) {
        if (r < minRow) { minRow = r; }
        if (r > maxRow) { maxRow = r; }
        if (c < minCol) { minCol = c; }
        if (c > maxCol) { maxCol = c; }
      }
    }
  }
  var out = [];
  if (maxRow === -1) {
    for (var e = 0; e < 7; e++) { out.push([0, 0, 0, 0, 0]); }
    return out;
  }
  var h = maxRow - minRow + 1;
  var w = maxCol - minCol + 1;
  for (var or = 0; or < 7; or++) {
    var outRow = [];
    var rStart = minRow + Math.floor(or * h / 7);
    var rEnd = Math.max(rStart + 1, minRow + Math.floor((or + 1) * h / 7));
    for (var oc = 0; oc < 5; oc++) {
      var cStart = minCol + Math.floor(oc * w / 5);
      var cEnd = Math.max(cStart + 1, minCol + Math.floor((oc + 1) * w / 5));
      var ink = 0, total = 0;
      for (var rr = rStart; rr < rEnd && rr <= maxRow; rr++) {
        for (var cc = cStart; cc < cEnd && cc <= maxCol; cc++) {
          total += 1;
          if (matrix[rr][cc]) { ink += 1; }
        }
      }
      outRow.push(total > 0 && ink * 2 >= total ? 1 : 0);
    }
    out.push(outRow);
  }
  return out;
}

var TEMPLATE_CACHE = null;
function templates() {
  if (TEMPLATE_CACHE) { return TEMPLATE_CACHE; }
  TEMPLATE_CACHE = {};
  CHARSET.split("").forEach(function (ch) {
    var matrix = FONT[ch].map(function (row) {
      return row.split("").map(function (cell) { return cell === "#" ? 1 : 0; });
    });
    TEMPLATE_CACHE[ch] = normalizeGlyph(matrix);
  });
  return TEMPLATE_CACHE;
}

function matchGlyph(normalized) {
  var tmpl = templates();
  var best = null, second = null;
  Object.keys(tmpl).forEach(function (ch) {
    var dist = 0;
    for (var r = 0; r < 7; r++) {
      for (var c = 0; c < 5; c++) {
        if (normalized[r][c] !== tmpl[ch][r][c]) { dist += 1; }
      }
    }
    var entry = { char: ch, distance: dist, confidence: 1 - dist / 35 };
    if (!best || dist < best.distance) { second = best; best = entry; }
    else if (!second || dist < second.distance) { second = entry; }
  });
  best.runnerUp = second ? second.char : "";
  best.runnerUpDistance = second ? second.distance : 35;
  return best;
}

/* Remove specks: connected ink components that are tiny in absolute
   terms or tiny next to the largest component (a real glyph). Noise
   dots that touch a glyph merge into it and cannot be removed this way;
   they show up as small template distances instead. */
function denoise(matrix) {
  var h = matrix.length;
  var w = h ? matrix[0].length : 0;
  var seen = [];
  var components = [];
  for (var r0 = 0; r0 < h; r0++) { seen.push(new Array(w).fill(false)); }
  for (var r = 0; r < h; r++) {
    for (var c = 0; c < w; c++) {
      if (!matrix[r][c] || seen[r][c]) { continue; }
      var stack = [[r, c]];
      var cells = [];
      seen[r][c] = true;
      while (stack.length > 0) {
        var cell = stack.pop();
        cells.push(cell);
        var dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
        for (var d = 0; d < dirs.length; d++) {
          var nr = cell[0] + dirs[d][0];
          var nc = cell[1] + dirs[d][1];
          if (nr >= 0 && nr < h && nc >= 0 && nc < w && matrix[nr][nc] && !seen[nr][nc]) {
            seen[nr][nc] = true;
            stack.push([nr, nc]);
          }
        }
      }
      components.push(cells);
    }
  }
  if (components.length === 0) { return matrix; }
  var largest = Math.max.apply(null, components.map(function (cells) { return cells.length; }));
  var threshold = Math.max(6, largest * 0.02);
  var out = matrix.map(function (row) { return row.slice(); });
  components.forEach(function (cells) {
    if (cells.length <= threshold && cells.length < largest) {
      cells.forEach(function (cell) { out[cell[0]][cell[1]] = 0; });
    }
  });
  return out;
}

/* Segment by column projection, then template-match each character run.
   Wide gaps between runs become spaces. */
function recognizeMatrix(rawMatrix) {
  var matrix = denoise(rawMatrix);
  var h = matrix.length;
  var w = h ? matrix[0].length : 0;
  var minRow = Infinity, maxRow = -1;
  for (var r = 0; r < h; r++) {
    for (var c = 0; c < w; c++) {
      if (matrix[r][c]) {
        if (r < minRow) { minRow = r; }
        if (r > maxRow) { maxRow = r; }
      }
    }
  }
  if (maxRow === -1) {
    return { text: "", chars: [], segments: 0 };
  }
  var height = maxRow - minRow + 1;
  var colHasInk = [];
  for (var cc = 0; cc < w; cc++) {
    var has = false;
    for (var rr = minRow; rr <= maxRow; rr++) {
      if (matrix[rr][cc]) { has = true; break; }
    }
    colHasInk.push(has);
  }
  var runs = [];
  var start = -1;
  for (var x = 0; x <= w; x++) {
    var ink = x < w && colHasInk[x];
    if (ink && start === -1) { start = x; }
    if (!ink && start !== -1) {
      runs.push({ from: start, to: x - 1 });
      start = -1;
    }
  }
  /* Drop specks: runs with almost no ink compared with the line height. */
  runs = runs.filter(function (run) {
    var inkCount = 0;
    for (var ry = minRow; ry <= maxRow; ry++) {
      for (var rx = run.from; rx <= run.to; rx++) {
        if (matrix[ry][rx]) { inkCount += 1; }
      }
    }
    run.ink = inkCount;
    return inkCount >= Math.max(2, height * height * 0.02);
  });

  var chars = [];
  var text = "";
  var spaceThreshold = height * 0.55;
  runs.forEach(function (run, idx) {
    if (idx > 0) {
      var gap = run.from - runs[idx - 1].to - 1;
      if (gap > spaceThreshold) { text += " "; }
    }
    var sub = [];
    for (var sy = minRow; sy <= maxRow; sy++) {
      sub.push(matrix[sy].slice(run.from, run.to + 1));
    }
    var match = matchGlyph(normalizeGlyph(sub));
    chars.push(match);
    text += match.char;
  });
  return { text: text, chars: chars, segments: runs.length };
}

function recognizeCanvas(canvas) {
  var matrix = canvasToMatrix(canvas);
  if (!matrix) { return null; }
  return recognizeMatrix(matrix);
}

function accuracyOf(expected, recognized) {
  var total = Math.max(expected.length, recognized.length);
  if (total === 0) { return 1; }
  var correct = 0;
  for (var i = 0; i < Math.min(expected.length, recognized.length); i++) {
    if (expected[i] === recognized[i]) { correct += 1; }
  }
  return correct / total;
}

/* ---------- UI ---------- */

function storageGet() {
  try {
    var parsed = JSON.parse(window.localStorage.getItem(HISTORY_KEY) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    return [];
  }
}
function storageSet(value) {
  try { window.localStorage.setItem(HISTORY_KEY, JSON.stringify(value)); } catch (err) { /* optional */ }
}

function renderHistory() {
  var box = document.getElementById("historyBox");
  var history = storageGet();
  if (history.length === 0) {
    box.innerHTML = "<p class=\"muted\">Nothing saved yet.</p>";
    return;
  }
  box.innerHTML = history.map(function (item) {
    return "<div class=\"historyItem\">" + escapeHtml(item.when) + " - typed \"" +
      escapeHtml(item.input) + "\", recognized \"" + escapeHtml(item.recognized) +
      "\", accuracy " + escapeHtml(String(item.accuracy)) + "%</div>";
  }).join("");
}

function renderCharTable(result) {
  var body = document.getElementById("charBody");
  if (result.chars.length === 0) {
    body.innerHTML = "<tr><td colspan=\"5\">No characters segmented.</td></tr>";
    return;
  }
  body.innerHTML = result.chars.map(function (match, idx) {
    return "<tr><td>" + (idx + 1) + "</td>" +
      "<td class=\"mono\">" + escapeHtml(match.char) + "</td>" +
      "<td>" + match.distance + " / 35</td>" +
      "<td>" + Math.round(match.confidence * 100) + "%</td>" +
      "<td class=\"mono\">" + escapeHtml(match.runnerUp) + " (distance " + match.runnerUpDistance + ")</td></tr>";
  }).join("");
}

function runRecognition() {
  var errorBox = document.getElementById("errorBox");
  errorBox.textContent = "";
  var check = validateText(document.getElementById("textInput").value);
  if (!check.ok) {
    errorBox.textContent = check.error;
    return;
  }
  var scale = Number(document.getElementById("scaleSelect").value) || 4;
  var noise = Number(document.getElementById("noiseSelect").value) || 0;
  var canvas = document.getElementById("renderCanvas");
  var rendered = renderTextToCanvas(canvas, check.text, scale, noise);
  if (!rendered) {
    errorBox.textContent = "Canvas 2D is not available in this browser, so the demo cannot render or recognize text.";
    return;
  }
  var result = recognizeCanvas(canvas);
  if (!result) {
    errorBox.textContent = "Could not read pixels back from the canvas in this browser.";
    return;
  }
  document.getElementById("resultBox").textContent = result.text === "" ? "(nothing recognized)" : result.text;
  var accuracy = Math.round(accuracyOf(check.text, result.text) * 100);
  document.getElementById("accuracyBox").textContent =
    "Typed \"" + check.text + "\" - recognized \"" + result.text + "\" - character accuracy " + accuracy +
    "% (" + result.segments + " character segments found" +
    (noise > 0 ? ", with seeded noise dots added before recognition" : "") + ").";
  renderCharTable(result);
  var history = storageGet();
  history.unshift({
    when: new Date().toLocaleString(),
    input: check.text,
    recognized: result.text,
    accuracy: accuracy
  });
  storageSet(history.slice(0, 10));
  renderHistory();
}

function runUpload() {
  var errorBox = document.getElementById("uploadError");
  var resultBox = document.getElementById("uploadResult");
  var note = document.getElementById("uploadNote");
  errorBox.textContent = "";
  var input = document.getElementById("uploadInput");
  var file = input.files && input.files[0];
  if (!file) {
    errorBox.textContent = "Choose an image file first.";
    return;
  }
  if (file.type && file.type.indexOf("image/") !== 0) {
    errorBox.textContent = "That file is not an image (" + file.type + "). Choose a PNG or JPG image.";
    return;
  }
  if (file.size > 5 * 1024 * 1024) {
    errorBox.textContent = "Image is larger than 5 MB. Choose a smaller file.";
    return;
  }
  if (typeof URL === "undefined" || typeof URL.createObjectURL !== "function" || typeof Image === "undefined") {
    errorBox.textContent = "This browser cannot load local image files into a canvas, so upload recognition is unavailable here.";
    return;
  }
  var url = URL.createObjectURL(file);
  var img = new Image();
  img.onload = function () {
    URL.revokeObjectURL(url);
    var canvas = document.getElementById("uploadCanvas");
    var maxWidth = 900;
    var ratio = img.width > maxWidth ? maxWidth / img.width : 1;
    canvas.width = Math.max(1, Math.round(img.width * ratio));
    canvas.height = Math.max(1, Math.round(img.height * ratio));
    var ctx = canvas.getContext("2d");
    if (!ctx) {
      errorBox.textContent = "Canvas 2D is not available in this browser.";
      return;
    }
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    var result = recognizeCanvas(canvas);
    if (!result || result.text === "") {
      resultBox.textContent = "(nothing recognized)";
      note.textContent = "No character segments were found. This is the expected outcome for most photos: the matcher only knows its own pixel font.";
      return;
    }
    resultBox.textContent = result.text;
    var avg = result.chars.reduce(function (a, m) { return a + m.confidence; }, 0) / result.chars.length;
    note.textContent = "Average template confidence " + Math.round(avg * 100) +
      "% across " + result.segments + " segments. Treat this as unreliable unless the image was clean block capitals similar to the template font; arbitrary photos are not reliably recognized by design.";
  };
  img.onerror = function () {
    URL.revokeObjectURL(url);
    errorBox.textContent = "That image could not be loaded. Try a PNG or JPG file.";
  };
  img.src = url;
}

function init() {
  document.getElementById("runBtn").addEventListener("click", runRecognition);
  document.getElementById("uploadBtn").addEventListener("click", runUpload);
  document.getElementById("clearHistory").addEventListener("click", function () {
    storageSet([]);
    renderHistory();
  });
  var samples = document.querySelectorAll(".sampleBtn");
  Array.prototype.forEach.call(samples, function (btn) {
    btn.addEventListener("click", function () {
      document.getElementById("textInput").value = btn.getAttribute("data-text");
      runRecognition();
    });
  });
  drawTemplateSet(document.getElementById("templateCanvas"));
  renderHistory();
  runRecognition();
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
}

window.Ocr272 = {
  FONT: FONT,
  CHARSET: CHARSET,
  normalizeText: normalizeText,
  validateText: validateText,
  renderTextToCanvas: renderTextToCanvas,
  canvasToMatrix: canvasToMatrix,
  recognizeMatrix: recognizeMatrix,
  recognizeCanvas: recognizeCanvas,
  normalizeGlyph: normalizeGlyph,
  matchGlyph: matchGlyph,
  accuracyOf: accuracyOf
};
