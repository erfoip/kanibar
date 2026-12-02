.pragma library

// Background patterns for the popup, drawn on a Canvas 2D context in the
// theme's own colors and kept faint, so text and controls stay readable.
// Everything is procedural (no images, no network) and deterministic: the
// same size gives the same drawing, so switching tabs doesn't reshuffle
// blossoms. Sizes are in `unit` (Style.space(1)), so they follow the
// shell's scale. No QML here, so node can test it with a recording context.

var STYLES = ["none", "sakura", "seigaiha", "asanoha", "shippo"]

// How strongly each part shows, as alpha over the card background, tuned
// on dark and light themes so text and controls stay fully readable.
// Lattices that cross a lot of text (asanoha, shippo) stay fainter than
// seigaiha's open arcs; sakura's filled blossoms sit a little higher.
var WAVE_ALPHA = 0.07
var LATTICE_ALPHA = 0.05
var PETAL_ALPHA = 0.16
var BRANCH_ALPHA = 0.10

function isStyle(name) {
  return STYLES.indexOf(name) >= 0
}

// Hue in degrees (0–360) and saturation (0–1) of a { r, g, b } color.
function hueSaturation(color) {
  var r = Number(color.r) || 0, g = Number(color.g) || 0, b = Number(color.b) || 0
  var max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min
  var light = (max + min) / 2
  var sat = d === 0 ? 0 : d / (1 - Math.abs(2 * light - 1))
  var hue = 0
  if (d > 0) {
    if (max === r) hue = 60 * (((g - b) / d) % 6)
    else if (max === g) hue = 60 * ((b - r) / d + 2)
    else hue = 60 * ((r - g) / d + 4)
  }
  return { hue: (hue + 360) % 360, saturation: sat }
}

// The blossoms' color: the theme's magenta when it really is pink, red or
// violet (themes use that slot loosely; some make it teal), else the
// theme's accent. Either way it comes from the theme.
function blossomColor(magenta, accent) {
  if (!magenta) return accent
  var hs = hueSaturation(magenta)
  var pinkish = hs.hue >= 255 || hs.hue <= 20
  return pinkish && hs.saturation >= 0.2 ? magenta : accent
}

// The `magenta` entry of a theme's colors.toml (or its color5 slot) as
// { r, g, b }, or null. Only an exact #rrggbb is accepted, as the shell's
// own parser does.
function themeMagenta(toml) {
  var found = { magenta: null, color5: null }
  String(toml || "").split("\n").forEach(function(line) {
    var match = /^\s*(magenta|color5)\s*=\s*["']?#([0-9A-Fa-f]{6})["']?\s*$/.exec(line)
    if (match && !found[match[1]]) found[match[1]] = match[2]
  })
  var hex = found.magenta || found.color5
  if (!hex) return null
  return {
    r: parseInt(hex.slice(0, 2), 16) / 255,
    g: parseInt(hex.slice(2, 4), 16) / 255,
    b: parseInt(hex.slice(4, 6), 16) / 255
  }
}

// A QML color ({ r, g, b } in 0..1) at the given alpha, as a CSS string the
// Canvas understands.
function rgba(color, alpha) {
  function channel(v) { return Math.round(Math.max(0, Math.min(1, Number(v) || 0)) * 255) }
  return "rgba(" + channel(color.r) + "," + channel(color.g) + "," + channel(color.b) + "," + alpha + ")"
}

// Small seeded PRNG (mulberry32): the same seed gives the same layout.
function random(seed) {
  var a = seed >>> 0
  return function() {
    a = (a + 0x6D2B79F5) >>> 0
    var t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// ---------- Sakura ----------

// One petal pointing up from the origin, with the notch sakura petals have.
function petalPath(ctx, size) {
  var w = size * 0.42
  ctx.beginPath()
  ctx.moveTo(0, 0)
  ctx.bezierCurveTo(-w, -size * 0.25, -w * 0.9, -size * 0.85, -size * 0.14, -size)
  ctx.lineTo(0, -size * 0.86)
  ctx.lineTo(size * 0.14, -size)
  ctx.bezierCurveTo(w * 0.9, -size * 0.85, w, -size * 0.25, 0, 0)
  ctx.closePath()
}

function blossom(ctx, x, y, size, angle, petalColor, centerColor) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(angle)
  ctx.fillStyle = petalColor
  for (var i = 0; i < 5; i++) {
    ctx.save()
    ctx.rotate(i * 2 * Math.PI / 5)
    petalPath(ctx, size)
    ctx.fill()
    ctx.restore()
  }
  ctx.fillStyle = centerColor
  ctx.beginPath()
  ctx.arc(0, 0, size * 0.16, 0, 2 * Math.PI)
  ctx.fill()
  ctx.restore()
}

function loosePetal(ctx, x, y, size, angle, color) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(angle)
  ctx.fillStyle = color
  petalPath(ctx, size)
  ctx.fill()
  ctx.restore()
}

// A branch reaching in from the bottom-right corner, with blossoms along
// it, and a few petals drifting over the rest of the card. The branch is
// anchored to the corner, so it stays put while the card changes height.
function drawSakura(ctx, w, h, colors, unit) {
  var u = unit || 1
  var pink = blossomColor(colors.magenta, colors.accent)
  var petal = rgba(pink, PETAL_ALPHA)
  var center = rgba(pink, PETAL_ALPHA * 1.6)
  var wood = rgba(colors.foreground, BRANCH_ALPHA)
  var rand = random(7)

  // Main branch and two twigs, as cubic curves from the corner.
  var branches = [
    { from: [w + 6 * u, h - 40 * u], c1: [w - 60 * u, h - 30 * u], c2: [w - 110 * u, h - 90 * u], to: [w - 190 * u, h - 110 * u], width: 4 * u },
    { from: [w - 95 * u, h - 62 * u], c1: [w - 110 * u, h - 110 * u], c2: [w - 100 * u, h - 150 * u], to: [w - 125 * u, h - 185 * u], width: 2.2 * u },
    { from: [w - 40 * u, h - 38 * u], c1: [w - 60 * u, h - 8 * u], c2: [w - 105 * u, h + 2 * u], to: [w - 140 * u, h - 6 * u], width: 2 * u }
  ]
  ctx.strokeStyle = wood
  ctx.lineCap = "round"
  branches.forEach(function(b) {
    ctx.lineWidth = b.width
    ctx.beginPath()
    ctx.moveTo(b.from[0], b.from[1])
    ctx.bezierCurveTo(b.c1[0], b.c1[1], b.c2[0], b.c2[1], b.to[0], b.to[1])
    ctx.stroke()
  })

  // Blossoms near points along each branch.
  branches.forEach(function(b) {
    for (var t = 0.25; t <= 1.0; t += 0.25) {
      var p = bezierPoint(b, t)
      var size = (5 + rand() * 4) * u
      blossom(ctx, p[0] + (rand() - 0.5) * 14 * u, p[1] + (rand() - 0.5) * 14 * u, size, rand() * Math.PI, petal, center)
    }
  })

  // Petals drifting across the card, sparser toward the top, where the
  // header and the main numbers are.
  var count = Math.round(w * h / (5200 * u * u))
  for (var i = 0; i < count; i++) {
    var x = rand() * w
    var y = Math.sqrt(rand()) * h
    loosePetal(ctx, x, y, (3 + rand() * 2.5) * u, rand() * 2 * Math.PI, petal)
  }
}

function bezierPoint(b, t) {
  var m = 1 - t
  var x = m * m * m * b.from[0] + 3 * m * m * t * b.c1[0] + 3 * m * t * t * b.c2[0] + t * t * t * b.to[0]
  var y = m * m * m * b.from[1] + 3 * m * m * t * b.c1[1] + 3 * m * t * t * b.c2[1] + t * t * t * b.to[1]
  return [x, y]
}

// ---------- Seigaiha (waves) ----------

// Overlapping fans of concentric arcs, row by row from the top so each row
// covers the one above it (filled with the card background).
function drawSeigaiha(ctx, w, h, colors, unit) {
  var u = unit || 1
  var r = 16 * u
  ctx.strokeStyle = rgba(colors.foreground, WAVE_ALPHA)
  ctx.fillStyle = rgba(colors.background, 1)
  ctx.lineWidth = Math.max(1, u)
  for (var row = 0; row * r / 2 <= h + r; row++) {
    var y = row * r / 2
    var shift = (row % 2) * r
    for (var x = -r + shift; x <= w + r; x += 2 * r) {
      ctx.beginPath()
      ctx.arc(x, y, r, Math.PI, 2 * Math.PI)
      ctx.closePath()
      ctx.fill()
      for (var k = 1; k <= 3; k++) {
        ctx.beginPath()
        ctx.arc(x, y, r * k / 3, Math.PI, 2 * Math.PI)
        ctx.stroke()
      }
    }
  }
}

// ---------- Asanoha (hemp leaf) ----------

// A lattice of equilateral triangles, each split into three by lines from
// its corners to its center: six-pointed stars where they meet.
function drawAsanoha(ctx, w, h, colors, unit) {
  var u = unit || 1
  var s = 36 * u
  var th = s * Math.sqrt(3) / 2
  ctx.strokeStyle = rgba(colors.foreground, LATTICE_ALPHA)
  ctx.lineWidth = Math.max(1, u * 0.8)
  ctx.beginPath()
  for (var row = -1; row * th <= h + th; row++) {
    var y0 = row * th
    var offset = (row % 2 === 0) ? 0 : s / 2
    for (var col = -1; col * s <= w + s; col++) {
      var x0 = col * s + offset
      // Upward triangle (x0,y0+th) (x0+s,y0+th) (x0+s/2,y0) and the
      // downward one next to it.
      triangle(ctx, [x0, y0 + th], [x0 + s, y0 + th], [x0 + s / 2, y0])
      triangle(ctx, [x0 + s / 2, y0], [x0 + s * 1.5, y0], [x0 + s, y0 + th])
    }
  }
  ctx.stroke()
}

function triangle(ctx, a, b, c) {
  var cx = (a[0] + b[0] + c[0]) / 3
  var cy = (a[1] + b[1] + c[1]) / 3
  ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.lineTo(c[0], c[1]); ctx.lineTo(a[0], a[1])
  ctx.moveTo(a[0], a[1]); ctx.lineTo(cx, cy)
  ctx.moveTo(b[0], b[1]); ctx.lineTo(cx, cy)
  ctx.moveTo(c[0], c[1]); ctx.lineTo(cx, cy)
}

// ---------- Shippō (seven treasures) ----------

// Circles on a checkerboard of centers, each passing through its
// neighbours' crossings: overlapping rings that form four-petal flowers.
function drawShippo(ctx, w, h, colors, unit) {
  var u = unit || 1
  var r = 22 * u
  ctx.strokeStyle = rgba(colors.foreground, LATTICE_ALPHA)
  ctx.lineWidth = Math.max(1, u * 0.8)
  ctx.beginPath()
  for (var j = -1; j * r <= h + r; j++) {
    for (var i = -1; i * r <= w + r; i++) {
      if ((i + j) % 2 !== 0) continue
      ctx.moveTo(i * r + r, j * r)
      ctx.arc(i * r, j * r, r, 0, 2 * Math.PI)
    }
  }
  ctx.stroke()
}

// ---------- Entry point ----------

// Draws `style` over a w×h area. colors: { foreground, accent, background,
// magenta } as QML colors (magenta may be missing). Clipping (the card's rounded corners) is the caller's.
function draw(ctx, style, w, h, colors, unit) {
  if (!(w > 0 && h > 0)) return
  if (style === "sakura") drawSakura(ctx, w, h, colors, unit)
  else if (style === "seigaiha") drawSeigaiha(ctx, w, h, colors, unit)
  else if (style === "asanoha") drawAsanoha(ctx, w, h, colors, unit)
  else if (style === "shippo") drawShippo(ctx, w, h, colors, unit)
}
