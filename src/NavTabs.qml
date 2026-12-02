import QtQuick
import qs.Commons
import qs.Commons as Commons
import "Palette.js" as Palette

// The popup's tabs: an icon and a label each, the open one in full color
// with an accent underline, the others dimmed. They sit on a hairline that
// spans the popup, so they read as part of the header.
// `options`: [{ value, label, icon }].
Item {
  id: tabs

  property var options: []
  property string value: ""
  property color foreground: Commons.Color.foreground
  property string fontFamily: Style.font.family

  signal changed(string value)

  implicitWidth: row.implicitWidth
  implicitHeight: row.implicitHeight

  Rectangle {
    anchors.left: parent.left
    anchors.right: parent.right
    anchors.bottom: parent.bottom
    height: 1
    color: Palette.tint(tabs.foreground, 0.12)
  }

  Row {
    id: row
    spacing: Style.space(16)

    Repeater {
      model: tabs.options
      delegate: Item {
        id: tab
        required property var modelData
        readonly property bool selected: modelData.value === tabs.value
        readonly property color ink: selected || tabMouse.containsMouse ? tabs.foreground : Palette.dim(tabs.foreground)
        implicitWidth: content.implicitWidth
        implicitHeight: content.implicitHeight + Style.space(8) + underline.height

        Row {
          id: content
          spacing: Style.space(5)
          PlainText {
            anchors.verticalCenter: parent.verticalCenter
            text: tab.modelData.icon
            foreground: tab.ink
            fontFamily: tabs.fontFamily
            font.pixelSize: Style.font.body
          }
          PlainText {
            anchors.verticalCenter: parent.verticalCenter
            text: tab.modelData.label
            foreground: tab.ink
            fontFamily: tabs.fontFamily
            font.pixelSize: Style.font.body
            font.bold: tab.selected
          }
        }

        Rectangle {
          id: underline
          anchors.bottom: parent.bottom
          width: parent.width
          height: Math.max(2, Style.space(2))
          radius: height / 2
          color: tab.selected ? Commons.Color.accent : "transparent"
        }

        MouseArea {
          id: tabMouse
          anchors.fill: parent
          hoverEnabled: true
          cursorShape: Qt.PointingHandCursor
          onClicked: if (!tab.selected) tabs.changed(tab.modelData.value)
        }
      }
    }
  }
}
