import QtQuick
import qs.Commons
import qs.Commons as Commons
import qs.Ui
import "Model.js" as Model
import "Palette.js" as Palette

// Levels over time: the levels reached so far as a solid step line, then
// each projection to the target level as a dashed one, with a gridline
// every ten levels, a mark for today and year labels below.
Column {
  id: timeline

  required property Localization l10n
  property color foreground: Commons.Color.foreground
  property string fontFamily: Style.font.family

  property var history: []        // Model.levelPace().history: [{ level, at }]
  // [{ path: [{ level, at }], color, dash: [on, off], label }], drawn from
  // today at the current level.
  property var projections: []
  property int level: 0            // the current level
  property int maxLevel: Model.MAX_LEVEL
  property real now: Date.now()
  property color reachedColor: Palette.tint(foreground, 0.75)

  readonly property var range: Model.timelineRange(history,
    projections.map(function(p) { return p.path }), now)
  readonly property var ticks: Model.yearTicks(range.from, range.to)
  readonly property real pad: Style.space(3)

  function xOf(time) {
    return pad + (time - range.from) / (range.to - range.from) * (chart.width - 2 * pad)
  }
  function timeAt(x) {
    return range.from + (x - pad) / (chart.width - 2 * pad) * (range.to - range.from)
  }
  // The hover text at chart x: the month, then the level reached (in the
  // past) or each projection's level (in the future).
  function tipText(x) {
    var time = timeAt(x)
    var lines = [l10n.monthText(time)]
    if (time <= now) {
      var reached = Model.levelAt(history, time)
      if (reached) lines.push(Model.fill(l10n.t("stats.tipLevel"), l10n.formatNumber(reached)))
    } else {
      var start = { level: level, at: now }
      projections.forEach(function(p) {
        var projected = Model.levelAt([start].concat(p.path || []), time)
        if (projected) lines.push(Model.fill(l10n.t("stats.tipLine"), p.label, l10n.formatNumber(projected)))
      })
    }
    return lines.join("\n")
  }

  function yOf(level) {
    return chart.height - pad - level / maxLevel * (chart.height - 2 * pad)
  }

  spacing: Style.space(4)

  onHistoryChanged: chart.requestPaint()
  onProjectionsChanged: chart.requestPaint()
  onMaxLevelChanged: chart.requestPaint()
  onForegroundChanged: chart.requestPaint()
  onNowChanged: chart.requestPaint()

  Canvas {
    id: chart
    width: parent.width
    height: Style.space(110)
    onWidthChanged: requestPaint()
    onHeightChanged: requestPaint()

    // Strokes a polyline, dashed by hand: [on, off] in pixels, or none.
    function strokeLine(ctx, points, dash) {
      if (points.length < 2) return
      ctx.beginPath()
      if (!dash) {
        ctx.moveTo(timeline.xOf(points[0].at), timeline.yOf(points[0].level))
        for (var i = 1; i < points.length; i++) ctx.lineTo(timeline.xOf(points[i].at), timeline.yOf(points[i].level))
        ctx.stroke()
        return
      }
      var drawing = true
      var left = dash[0]
      for (var j = 1; j < points.length; j++) {
        var x0 = timeline.xOf(points[j - 1].at), y0 = timeline.yOf(points[j - 1].level)
        var x1 = timeline.xOf(points[j].at), y1 = timeline.yOf(points[j].level)
        var length = Math.sqrt((x1 - x0) * (x1 - x0) + (y1 - y0) * (y1 - y0))
        var done = 0
        while (done < length) {
          var step = Math.min(left, length - done)
          var from = done / length, to = (done + step) / length
          if (drawing) {
            ctx.moveTo(x0 + (x1 - x0) * from, y0 + (y1 - y0) * from)
            ctx.lineTo(x0 + (x1 - x0) * to, y0 + (y1 - y0) * to)
          }
          done += step
          left -= step
          if (left <= 0) {
            drawing = !drawing
            left = drawing ? dash[0] : dash[1]
          }
        }
      }
      ctx.stroke()
    }

    onPaint: {
      var ctx = getContext("2d")
      ctx.reset()
      var fg = timeline.foreground
      ctx.lineWidth = 1

      // A gridline every ten levels.
      ctx.strokeStyle = Palette.tint(fg, 0.08)
      for (var level = 10; level <= timeline.maxLevel; level += 10) {
        var y = Math.round(timeline.yOf(level)) + 0.5
        ctx.beginPath()
        ctx.moveTo(0, y)
        ctx.lineTo(width, y)
        ctx.stroke()
      }

      // Today.
      var today = Math.round(timeline.xOf(timeline.now)) + 0.5
      ctx.strokeStyle = Palette.tint(fg, 0.25)
      ctx.beginPath()
      ctx.moveTo(today, 0)
      ctx.lineTo(today, height)
      ctx.stroke()

      ctx.lineWidth = Math.max(1.5, Style.space(2))
      ctx.lineJoin = "round"
      ctx.lineCap = "round"

      var history = timeline.history || []
      if (history.length > 0) {
        ctx.strokeStyle = timeline.reachedColor
        strokeLine(ctx, Model.stepPoints(history[0], history.slice(1), timeline.now), null)
      }

      var start = { level: timeline.level, at: timeline.now }
      timeline.projections.forEach(function(projection) {
        if (!projection.path || projection.path.length === 0) return
        ctx.strokeStyle = projection.color
        strokeLine(ctx, Model.stepPoints(start, projection.path), projection.dash)
      })
    }

    // Hovering tells the month and the level each line is at.
    MouseArea {
      id: hover
      anchors.fill: parent
      hoverEnabled: true
    }

    Rectangle {
      visible: hover.containsMouse
      x: Math.round(hover.mouseX)
      width: 1
      height: parent.height
      color: Palette.tint(timeline.foreground, 0.4)
    }

    PanelToolTip {
      visible: hover.containsMouse
      text: hover.containsMouse ? timeline.tipText(hover.mouseX) : ""
    }

    // Level labels beside their gridlines.
    Repeater {
      model: Math.floor(timeline.maxLevel / 10)
      delegate: CaptionText {
        required property int index
        x: Style.space(2)
        y: timeline.yOf((index + 1) * 10) - height - Style.space(1)
        text: timeline.l10n.formatNumber((index + 1) * 10)
        foreground: timeline.foreground
        fontFamily: timeline.fontFamily
      }
    }
  }

  // Year labels under the new year they start at.
  Item {
    width: parent.width
    implicitHeight: yearProbe.implicitHeight

    CaptionText {
      id: yearProbe
      visible: false
      text: "0000"
      fontFamily: timeline.fontFamily
    }

    Repeater {
      model: timeline.ticks
      delegate: CaptionText {
        required property var modelData
        x: Math.max(0, Math.min(parent.width - width, timeline.xOf(modelData) - width / 2))
        text: timeline.l10n.formatLocale.toString(new Date(modelData), "yyyy")
        foreground: timeline.foreground
        fontFamily: timeline.fontFamily
      }
    }
  }
}
