import QtQuick
import qs.Commons
import qs.Commons as Commons
import qs.Ui
import "Palette.js" as Palette

// One item type's stages as a single bar: Guru or higher in the accent
// color, Apprentice in gray, waiting in lessons in a pale accent, and the
// locked rest as the bare track. An optional tick marks the level-up
// threshold. Hovering shows the exact counts.
Item {
  id: bar

  property color foreground: Commons.Color.foreground
  property var counts: ({ passed: 0, learning: 0, lesson: 0, locked: 0 })
  property int total: 0
  property real tickAt: -1          // fraction of the width, or -1 for none
  property string tipText: ""

  readonly property color passedColor: Commons.Color.accent
  readonly property color learningColor: Palette.tint(foreground, 0.45)
  readonly property color lessonColor: Palette.tint(Commons.Color.accent, 0.35)
  readonly property color lockedColor: Palette.tint(foreground, 0.12)

  readonly property var segments: {
    var parts = [
      { count: counts.passed, color: passedColor },
      { count: counts.learning, color: learningColor },
      { count: counts.lesson, color: lessonColor }
    ]
    return parts.filter(function(part) { return part.count > 0 })
  }

  implicitHeight: Style.space(6)

  Rectangle {
    anchors.fill: parent
    radius: height / 2
    color: bar.lockedColor
  }

  // Square inner edges; the outer ends are rounded like the track.
  Row {
    anchors.left: parent.left
    height: parent.height
    Repeater {
      model: bar.segments
      delegate: Rectangle {
        required property var modelData
        required property int index
        readonly property bool first: index === 0
        readonly property bool last: index === bar.segments.length - 1 && bar.counts.locked === 0
        width: bar.total > 0 ? bar.width * modelData.count / bar.total : 0
        height: bar.height
        color: modelData.color
        topLeftRadius: first ? height / 2 : 0
        bottomLeftRadius: first ? height / 2 : 0
        topRightRadius: last ? height / 2 : 0
        bottomRightRadius: last ? height / 2 : 0
      }
    }
  }

  Rectangle {
    readonly property real offset: bar.width * bar.tickAt - width / 2
    visible: bar.tickAt >= 0
    width: Math.max(1, Style.space(2))
    height: parent.height + Style.space(4)
    anchors.verticalCenter: parent.verticalCenter
    // Explicit x isn't mirrored automatically.
    x: LayoutMirroring.enabled ? bar.width - offset - width : offset
    color: bar.foreground
  }

  MouseArea {
    id: barMouse
    anchors.fill: parent
    anchors.margins: -Style.space(4)
    hoverEnabled: true
  }

  PanelToolTip {
    visible: barMouse.containsMouse && bar.tipText !== ""
    text: bar.tipText
  }
}
