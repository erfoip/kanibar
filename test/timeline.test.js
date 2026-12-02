// LevelTimeline's hover text, run in Quickshell: the month under the
// pointer, then the level reached (past) or each projection's level
// (future). Skipped where Quickshell (qs) or Omarchy's shell isn't
// installed. Run with: node --test test/
const test = require("node:test")
const assert = require("node:assert/strict")
const fs = require("node:fs")
const os = require("node:os")
const path = require("node:path")
const { spawnSync } = require("node:child_process")
const { src } = require("./load-model")

const omarchyShell = path.join(process.env.OMARCHY_PATH || "/usr/share/omarchy", "shell")
const hasQs = spawnSync("sh", ["-c", "command -v qs"]).status === 0
const hasOmarchy = fs.existsSync(path.join(omarchyShell, "Commons")) && fs.existsSync(path.join(omarchyShell, "Ui"))
const skip = !hasQs ? "Quickshell (qs) is not installed" : !hasOmarchy ? "Omarchy's shell is not installed" : false

test("the timeline's hover text names the month and each line's level", { skip }, () => {
  const harness = fs.mkdtempSync(path.join(os.tmpdir(), "kanibar-timeline-"))
  fs.symlinkSync(path.join(omarchyShell, "Commons"), path.join(harness, "Commons"))
  fs.symlinkSync(path.join(omarchyShell, "Ui"), path.join(harness, "Ui"))
  fs.writeFileSync(path.join(harness, "shell.qml"), `
import QtQuick
import Quickshell
import "${"file://" + src}" as K
ShellRoot {
  K.Localization { id: strings }
  K.LevelTimeline {
    id: timeline
    width: 300
    l10n: strings
    now: Date.UTC(2026, 11, 2, 15)
    level: 28
    history: [{ level: 27, at: Date.UTC(2026, 3, 10) }, { level: 28, at: Date.UTC(2026, 11, 2, 6) }]
    projections: [{ path: [{ level: 29, at: Date.UTC(2027, 0, 1) }, { level: 30, at: Date.UTC(2027, 1, 1) }],
                    label: "At 7 a day", color: "orange", dash: [6, 4] }]
  }
  Timer {
    interval: 300; running: true
    onTriggered: {
      function tip(time) { return timeline.tipText(timeline.xOf(time)) }
      console.log("RESULT " + JSON.stringify({
        past: tip(Date.UTC(2026, 7, 1)), future: tip(Date.UTC(2027, 0, 15)), end: tip(Date.UTC(2027, 1, 1, 12))
      }))
      Qt.quit()
    }
  }
}
`)
  const result = spawnSync("qs", ["-p", harness], { encoding: "utf8", timeout: 15000, env: { ...process.env, LANG: "en_US.UTF-8" } })
  const line = (result.stdout + result.stderr).split("\n").find(l => l.includes("RESULT "))
  assert.ok(line, "harness produced no result:\n" + result.stdout + result.stderr)
  const tips = JSON.parse(line.slice(line.indexOf("RESULT ") + 7))
  assert.match(tips.past, /\nLevel 27$/)
  assert.match(tips.future, /\nAt 7 a day: level 29$/)
  assert.match(tips.end, /\nAt 7 a day: level 30$/)
})
