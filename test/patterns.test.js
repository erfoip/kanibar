// Unit tests for Patterns.js, against a canvas context that records its
// calls. Run with: node --test test/
const test = require("node:test")
const assert = require("node:assert/strict")
const { Patterns, plain } = require("./load-model")

const hex = (h) => ({ r: parseInt(h.slice(1, 3), 16) / 255, g: parseInt(h.slice(3, 5), 16) / 255, b: parseInt(h.slice(5, 7), 16) / 255 })
const colors = { foreground: hex("#f6dcac"), accent: hex("#faa968"), background: hex("#05182e"), magenta: hex("#d3869b") }

// Records every method call and property set, so a drawing can be compared.
function recorder() {
  const log = []
  return new Proxy({ log }, {
    get(target, name) {
      if (name === "log") return target.log
      return (...args) => { log.push([name, ...args.map(a => typeof a === "number" ? Math.round(a * 100) / 100 : a)]) }
    },
    set(target, name, value) { log.push(["set", name, value]); return true }
  })
}

function drawn(style, w = 340, h = 420, unit = 1) {
  const ctx = recorder()
  Patterns.draw(ctx, style, w, h, colors, unit)
  return ctx.log
}

test("every style draws something, and none draws nothing", () => {
  assert.deepEqual(plain(Patterns.STYLES), ["none", "sakura", "seigaiha", "asanoha", "shippo"])
  for (const style of Patterns.STYLES.filter(s => s !== "none")) {
    const log = drawn(style)
    assert.ok(log.some(([name]) => name === "stroke" || name === "fill"), style + " drew nothing")
  }
  assert.deepEqual(drawn("none"), [])
  assert.deepEqual(drawn("unknown"), [])
  assert.deepEqual(drawn("seigaiha", 0, 100), [])
  assert.equal(Patterns.isStyle("sakura"), true)
  assert.equal(Patterns.isStyle("__proto__"), false)
})

test("drawings are deterministic, so switching tabs doesn't reshuffle them", () => {
  for (const style of ["sakura", "seigaiha", "asanoha", "shippo"]) {
    assert.deepEqual(drawn(style), drawn(style), style)
  }
})

test("every color stays faint", () => {
  for (const style of ["sakura", "seigaiha", "asanoha", "shippo"]) {
    for (const [, name, value] of drawn(style).filter(([op]) => op === "set")) {
      if (name !== "strokeStyle" && name !== "fillStyle") continue
      const alpha = Number(/rgba\([^)]*,([\d.]+)\)$/.exec(value)[1])
      // Seigaiha fills its fans with the card background itself.
      if (style === "seigaiha" && name === "fillStyle") { assert.equal(alpha, 1); continue }
      assert.ok(alpha <= 0.26, style + " " + name + " " + value)
    }
  }
})

test("sakura blossoms use the theme's magenta only when it's pink, red or violet", () => {
  const accent = hex("#faa968")
  assert.equal(Patterns.blossomColor(hex("#d3869b"), accent).r, hex("#d3869b").r)   // pink
  assert.equal(Patterns.blossomColor(hex("#957fb8"), accent).r, hex("#957fb8").r)   // violet
  assert.equal(Patterns.blossomColor(hex("#D35F5F"), accent).r, hex("#D35F5F").r)   // red
  assert.equal(Patterns.blossomColor(hex("#3f8f8a"), accent), accent)               // teal
  assert.equal(Patterns.blossomColor(hex("#888888"), accent), accent)               // gray
  assert.equal(Patterns.blossomColor(null, accent), accent)
})

test("themeMagenta reads only an exact #rrggbb, preferring magenta over color5", () => {
  assert.deepEqual(plain(Patterns.themeMagenta('mode = "dark"\nmagenta = "#ff0080"\ncolor5 = "#000000"')), { r: 1, g: 0, b: 128 / 255 })
  assert.deepEqual(plain(Patterns.themeMagenta("color5 = '#00ff00'")), { r: 0, g: 1, b: 0 })
  assert.equal(Patterns.themeMagenta('magenta = "#ff0080; rm -rf"'), null)
  assert.equal(Patterns.themeMagenta('magenta = "red"'), null)
  assert.equal(Patterns.themeMagenta(null), null)
})

test("rgba clamps channels and keeps the alpha", () => {
  assert.equal(Patterns.rgba({ r: 1.2, g: -1, b: 0.5 }, 0.07), "rgba(255,0,128,0.07)")
})
