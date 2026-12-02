import QtQuick
import qs.Commons
import qs.Commons as Commons
import qs.Ui
import "Model.js" as Model
import "Palette.js" as Palette

// One item type of the current level as tiles tinted by stage, with the
// meaning and exact stage on hover. Single characters (radicals, kanji)
// fill rows of equal squares; words (vocabulary, or a radical that only
// exists as an image and shows its meaning) flow as chips as wide as they
// need. Past maxHeight the tiles scroll, since the popup itself can't.
Flickable {
  id: grid

  required property Localization l10n
  property color foreground: Commons.Color.foreground
  property string fontFamily: Style.font.family
  property var items: []           // Model.levelProgress().types[i].items
  property real maxHeight: Style.space(220)

  readonly property bool words: items.some(function(item) { return label(item).length > 1 })
  readonly property real spacing: Style.space(4)
  readonly property real minTile: Style.space(26)

  function label(item) { return item.characters || item.meaning || "?" }

  implicitHeight: Math.min(content.height, maxHeight)
  contentWidth: width
  contentHeight: content.height
  clip: true
  boundsBehavior: Flickable.StopAtBounds
  interactive: contentHeight > height

  // A tile: filled once at Guru, gray while in Apprentice, outlined in the
  // accent color while waiting in lessons, faded while locked.
  component Tile: Rectangle {
    id: tile
    required property var item
    readonly property string tileState: Model.itemState(item)
    readonly property bool passed: tileState === "passed"
    readonly property bool locked: tileState === "locked"

    radius: Style.space(4)
    color: passed ? Commons.Color.accent
      : tileState === "learning" ? Palette.tint(grid.foreground, 0.16)
      : "transparent"
    border.width: 1
    border.color: passed ? Commons.Color.accent
      : tileState === "lesson" ? Palette.tint(Commons.Color.accent, 0.6)
      : Palette.tint(grid.foreground, locked ? 0.10 : 0.25)

    PlainText {
      id: tileText
      anchors.centerIn: parent
      text: grid.label(tile.item)
      foreground: tile.passed ? Commons.Color.background
        : tile.locked ? Palette.tint(grid.foreground, 0.35)
        : grid.foreground
      fontFamily: grid.fontFamily
      font.pixelSize: grid.words ? Style.font.body : Style.font.subtitle
    }

    MouseArea {
      id: tileMouse
      anchors.fill: parent
      hoverEnabled: true
    }

    // PanelToolTip renders PlainText; the meaning comes from the API.
    PanelToolTip {
      visible: tileMouse.containsMouse
      text: tile.item.meaning
        ? Model.fill(grid.l10n.t("stage.tooltip"), tile.item.meaning, grid.l10n.stageText(tile.item.stage))
        : grid.l10n.stageText(tile.item.stage)
    }
  }

  Item {
    id: content
    width: grid.width
    height: grid.words ? chips.implicitHeight : squares.implicitHeight

    // As many columns as fit at the minimum tile size, then tiles stretch so
    // every full row spans the width exactly.
    Grid {
      id: squares
      visible: !grid.words
      width: parent.width
      spacing: grid.spacing
      columns: Math.max(1, Math.floor((width + spacing) / (grid.minTile + spacing)))
      readonly property real tile: (width - (columns - 1) * spacing) / columns

      Repeater {
        model: grid.words ? [] : grid.items
        delegate: Tile {
          required property var modelData
          item: modelData
          width: squares.tile
          height: squares.tile
        }
      }
    }

    Flow {
      id: chips
      visible: grid.words
      width: parent.width
      spacing: grid.spacing

      Repeater {
        model: grid.words ? grid.items : []
        delegate: Tile {
          id: chip
          required property var modelData
          item: modelData
          height: grid.minTile
          width: Math.min(chips.width, Math.max(height, chipProbe.implicitWidth + Style.space(12)))

          PlainText {
            id: chipProbe
            visible: false
            text: grid.label(chip.item)
            fontFamily: grid.fontFamily
            font.pixelSize: Style.font.body
          }
        }
      }
    }
  }

  // Where the scrolled list is, while it scrolls.
  Rectangle {
    visible: grid.interactive
    parent: grid
    anchors.right: parent.right
    width: Style.space(3)
    radius: width / 2
    y: grid.visibleArea.yPosition * grid.height
    height: grid.visibleArea.heightRatio * grid.height
    color: Palette.tint(grid.foreground, 0.35)
  }
}
