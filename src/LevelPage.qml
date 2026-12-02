import QtQuick
import qs.Commons
import qs.Commons as Commons
import qs.Ui
import "Model.js" as Model
import "Palette.js" as Palette

// The popup's Level tab: the current level's radicals, kanji and
// vocabulary, each as a bar split by stage. Kanji carry the level-up
// threshold (90% at Guru). Clicking a type's name shows its items, one
// type at a time. It reads state only.
Column {
  id: page

  required property Localization l10n
  property color foreground: Commons.Color.foreground
  property string fontFamily: Style.font.family

  property var info: null              // Model.levelProgress, or null
  property real currentUnlocked: -1    // when the current level unlocked, or -1
  property real now: Date.now()

  // The type whose items show ("" for none); not saved.
  property string expanded: ""

  spacing: Style.space(12)

  function caption(group) {
    var l10n = page.l10n
    var passed = l10n.formatNumber(group.counts.passed)
    var total = l10n.formatNumber(group.total)
    if (group.type !== "kanji") return Model.fill(l10n.t("level.guru"), passed, total)
    return group.remaining > 0
      ? Model.fill(l10n.t("level.progress"), passed, total, l10n.formatNumber(group.remaining))
      : Model.fill(l10n.t("level.ready"), passed, total)
  }

  function stagesText(group) {
    var l10n = page.l10n
    return Model.fill(l10n.t("level.stages"), l10n.formatNumber(group.counts.passed), l10n.formatNumber(group.counts.learning),
                      l10n.formatNumber(group.counts.lesson), l10n.formatNumber(group.counts.locked))
  }

  component LegendItem: Row {
    id: legendItem
    property color swatch
    property string text
    spacing: Style.space(4)
    Rectangle {
      anchors.verticalCenter: parent.verticalCenter
      width: Style.space(10); height: Style.space(6); radius: height / 2
      color: legendItem.swatch
    }
    CaptionText {
      text: legendItem.text
      foreground: page.foreground
      fontFamily: page.fontFamily
    }
  }

  Item {
    width: parent.width
    implicitHeight: levelHeader.implicitHeight

    SectionHeader {
      id: levelHeader
      anchors.left: parent.left
      text: page.info ? Model.fill(page.l10n.t("level.header"), page.l10n.formatNumber(page.info.level)) : ""
      foreground: page.foreground
      fontFamily: page.fontFamily
    }
    CaptionText {
      anchors.right: parent.right
      anchors.baseline: levelHeader.baseline
      visible: page.currentUnlocked >= 0
      text: Model.fill(page.l10n.t("level.day"),
                       page.l10n.formatNumber(Math.floor(Math.max(0, page.now - page.currentUnlocked) / Model.DAY_MS) + 1))
      foreground: page.foreground
      fontFamily: page.fontFamily
    }
  }

  Repeater {
    model: page.info ? page.info.types : []
    delegate: Column {
      id: typeRow
      required property var modelData
      readonly property bool open: page.expanded === modelData.type
      width: page.width
      spacing: Style.space(6)

      Item {
        width: parent.width
        implicitHeight: typeButton.implicitHeight

        ActionButton {
          id: typeButton
          anchors.left: parent.left
          text: page.l10n.t("level.type." + typeRow.modelData.type)
          iconText: typeRow.open ? Model.COLLAPSE_GLYPH : Model.EXPAND_GLYPH
          foreground: page.foreground
          fontFamily: page.fontFamily
          onClicked: page.expanded = typeRow.open ? "" : typeRow.modelData.type
        }
        CaptionText {
          anchors.right: parent.right
          anchors.verticalCenter: typeButton.verticalCenter
          text: page.caption(typeRow.modelData)
          foreground: page.foreground
          fontFamily: page.fontFamily
        }
      }

      StageBar {
        width: parent.width
        foreground: page.foreground
        counts: typeRow.modelData.counts
        total: typeRow.modelData.total
        tickAt: typeRow.modelData.type === "kanji" && typeRow.modelData.total > 0
          ? typeRow.modelData.required / typeRow.modelData.total : -1
        tipText: page.stagesText(typeRow.modelData)
      }

      ItemGrid {
        visible: typeRow.open
        width: parent.width
        l10n: page.l10n
        foreground: page.foreground
        fontFamily: page.fontFamily
        items: typeRow.open ? typeRow.modelData.items : []
      }
    }
  }

  Flow {
    visible: page.info !== null && page.info.types.length > 0
    width: parent.width
    spacing: Style.space(12)
    LegendItem { swatch: Commons.Color.accent; text: page.l10n.t("level.legendPassed") }
    LegendItem { swatch: Palette.tint(page.foreground, 0.45); text: page.l10n.t("level.legendLearning") }
    LegendItem { swatch: Palette.tint(Commons.Color.accent, 0.35); text: page.l10n.t("level.legendLesson") }
    LegendItem { swatch: Palette.tint(page.foreground, 0.12); text: page.l10n.t("level.legendLocked") }
  }
}
