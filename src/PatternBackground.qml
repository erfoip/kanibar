import QtQuick
import Quickshell.Io
import qs.Commons
import qs.Commons as Commons
import "Patterns.js" as Patterns

// The optional Japanese pattern behind the popup's content (setting
// `backgroundPattern`). It's drawn in the theme's colors, so a theme
// switch repaints it, and clipped to the card's rounded corners. It only
// repaints when its size, style or colors change, never per frame.
Canvas {
  id: pattern

  property string style: "none"
  property color foreground: Commons.Color.foreground
  property color accent: Commons.Color.accent
  property color background: Commons.Color.popups.background
  // The theme's magenta, for sakura blossoms (Patterns.blossomColor). The
  // shell doesn't expose it, so it's read from the theme's colors.toml,
  // and read again whenever the shell's own colors change (a theme switch).
  property var magenta: null
  // Off where colors are passed in explicitly (the preview harness).
  property bool readThemeFile: true
  property real radius: Style.cornerRadius

  visible: style !== "none" && Patterns.isStyle(style)

  onStyleChanged: requestPaint()
  onForegroundChanged: requestPaint()
  onAccentChanged: requestPaint()
  onBackgroundChanged: requestPaint()
  onMagentaChanged: requestPaint()
  onWidthChanged: requestPaint()
  onHeightChanged: requestPaint()

  onPaint: {
    var ctx = getContext("2d")
    ctx.reset()
    if (!visible) return
    ctx.save()
    var r = Math.max(0, Math.min(radius, width / 2, height / 2))
    ctx.beginPath()
    ctx.moveTo(r, 0)
    ctx.arcTo(width, 0, width, height, r)
    ctx.arcTo(width, height, 0, height, r)
    ctx.arcTo(0, height, 0, 0, r)
    ctx.arcTo(0, 0, width, 0, r)
    ctx.closePath()
    ctx.clip()
    Patterns.draw(ctx, style, width, height,
                  { foreground: foreground, accent: accent, background: background, magenta: magenta }, Style.space(1))
    ctx.restore()
  }

  FileView {
    id: themeColors
    path: pattern.readThemeFile ? Commons.Color.currentThemePath + "/colors.toml" : ""
    watchChanges: false
    printErrors: false
    onLoaded: pattern.magenta = Patterns.themeMagenta(text())
    onLoadFailed: pattern.magenta = null
  }

  Connections {
    target: Commons.Color
    function onForegroundChanged() { themeColors.reload() }
    function onAccentChanged() { themeColors.reload() }
    function onBackgroundChanged() { themeColors.reload() }
  }
}
