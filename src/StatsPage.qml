import QtQuick
import qs.Commons
import qs.Commons as Commons
import qs.Ui
import "Model.js" as Model
import "Palette.js" as Palette

// The popup's statistics page, answer first: when the target level is
// reached at the chosen lessons a day, the two inputs, the level timeline
// and a strip of lesson counts. Everything else (level pace, the projection
// at your history, the fastest pace, how it's worked out) waits behind
// "Show details", and the timeline tells exact levels on hover. It reads
// state and emits intent; Panel.qml owns the target level setting.
Column {
  id: page

  required property Localization l10n
  property color foreground: Commons.Color.foreground
  property string fontFamily: Style.font.family

  property var lessonPace: null     // Model.lessonPace, or null
  property var levelPace: null      // Model.levelPace, or null
  property bool loading: false
  property var error: null          // Model message or null
  property int targetLevel: Model.DEFAULT_TARGET_LEVEL
  property int maxLevel: Model.MAX_LEVEL   // the subscription's last level
  property real now: Date.now()

  // Shown on request only; not saved.
  property bool showDetails: false

  readonly property bool typing: targetField.editing || rateField.editing

  // "What if": lessons a day for the rate projection. Starts at the recent
  // average; changing it isn't saved, it's for trying things out.
  property int rateOverride: 0
  readonly property int lessonsPerDay: rateOverride > 0 ? rateOverride : Model.currentRate(lessonPace)
  readonly property bool ready: levelPace !== null
  readonly property bool targetReached: ready && targetLevel <= levelPace.level
  readonly property var historyProjection: Model.historyProjection(levelPace, targetLevel, now)
  readonly property var rateProjection: Model.rateProjection(levelPace, targetLevel, now, lessonsPerDay)
  readonly property int fastestRate: Model.fastestRate(levelPace, targetLevel) || 0
  readonly property var fastestProjection: fastestRate > 0 ? Model.rateProjection(levelPace, targetLevel, now, fastestRate) : null

  readonly property color reachedColor: Palette.tint(foreground, 0.75)
  readonly property color historyColor: Palette.dim(foreground)
  readonly property var dotted: [Style.space(2), Style.space(4)]
  readonly property var dashed: [Style.space(6), Style.space(4)]

  signal targetLevelEdited(int level)

  spacing: Style.space(12)

  function days(ms) { return Model.fill(l10n.t("stats.daysValue"), l10n.formatNumber(ms / Model.DAY_MS, 1)) }
  function perDay(value) { return value === null ? "–" : l10n.formatNumber(value, 1) }

  // A number over its label; several share a row.
  component MiniStat: Column {
    property string value
    property string label
    spacing: Style.space(1)
    PlainText {
      anchors.horizontalCenter: parent.horizontalCenter
      text: parent.value
      foreground: page.foreground
      fontFamily: page.fontFamily
      font.pixelSize: Style.font.subtitle
      font.bold: true
    }
    CaptionText {
      anchors.horizontalCenter: parent.horizontalCenter
      text: parent.label
      foreground: page.foreground
      fontFamily: page.fontFamily
    }
  }

  // A label and a small number field.
  component LabeledField: Row {
    id: labeled
    property string label
    property int value: 0
    property int from: 0
    property int to: 100
    readonly property bool editing: numberField.field.activeFocus
    signal modified(int value)
    spacing: Style.space(6)
    CaptionText {
      anchors.verticalCenter: parent.verticalCenter
      text: labeled.label
      foreground: page.foreground
      fontFamily: page.fontFamily
    }
    NumberField {
      id: numberField
      fieldWidth: Style.space(72)
      value: labeled.value
      from: labeled.from
      to: labeled.to
      stepSize: 1
      foreground: page.foreground
      fontFamily: page.fontFamily
      onModified: function(v) { labeled.modified(v) }
    }
  }

  // A short sample of a timeline line: solid, or two of its dashes.
  component LegendItem: Row {
    id: legendItem
    property color swatch
    property var dash: null
    property string text
    spacing: Style.space(4)
    Row {
      anchors.verticalCenter: parent.verticalCenter
      spacing: legendItem.dash ? legendItem.dash[1] : 0
      Repeater {
        model: legendItem.dash ? 2 : 1
        delegate: Rectangle {
          width: legendItem.dash ? legendItem.dash[0] : Style.space(14)
          height: Math.max(1.5, Style.space(2))
          radius: height / 2
          color: legendItem.swatch
        }
      }
    }
    CaptionText {
      text: legendItem.text
      foreground: page.foreground
      fontFamily: page.fontFamily
    }
  }

  PlainText {
    visible: page.error !== null
    width: parent.width
    wrapMode: Text.WordWrap
    text: page.l10n.message(page.error)
    foreground: Commons.Color.urgent
    fontFamily: page.fontFamily
  }

  CaptionText {
    visible: page.loading && !page.ready
    text: page.l10n.t("stats.loading")
    foreground: page.foreground
    fontFamily: page.fontFamily
  }

  // ---------- The answer ----------
  Column {
    visible: page.ready
    width: parent.width
    spacing: Style.space(2)

    SectionHeader {
      text: Model.fill(page.l10n.t("stats.heroLevel"), page.l10n.formatNumber(page.targetLevel))
      foreground: page.foreground
      fontFamily: page.fontFamily
    }
    PlainText {
      width: parent.width
      wrapMode: Text.WordWrap
      text: page.targetReached ? page.l10n.t("stats.reached")
        : page.rateProjection ? page.l10n.monthText(page.rateProjection.at) : ""
      foreground: page.targetReached ? page.foreground : Commons.Color.accent
      fontFamily: page.fontFamily
      font.pixelSize: page.targetReached ? Style.font.body : Style.font.display
      font.bold: !page.targetReached
    }
    CaptionText {
      visible: page.rateProjection !== null
      width: parent.width
      wrapMode: Text.WordWrap
      text: page.rateProjection
        ? Model.fill(page.l10n.tn("stats.heroWhen", page.lessonsPerDay),
                     page.l10n.roughDurationText(page.rateProjection.ms), page.l10n.formatNumber(page.lessonsPerDay))
        : ""
      foreground: page.foreground
      fontFamily: page.fontFamily
    }
    CaptionText {
      visible: page.targetLevel > page.maxLevel
      width: parent.width
      wrapMode: Text.WordWrap
      text: Model.fill(page.l10n.t("stats.subscriptionCap"), page.l10n.formatNumber(page.maxLevel))
      foreground: Commons.Color.urgent
      fontFamily: page.fontFamily
    }
  }

  // ---------- Inputs ----------
  Item {
    visible: page.ready
    width: parent.width
    implicitHeight: Math.max(targetField.implicitHeight, rateField.implicitHeight)

    LabeledField {
      id: targetField
      anchors.left: parent.left
      label: page.l10n.t("stats.target")
      value: page.targetLevel
      from: 2
      to: Model.MAX_LEVEL
      onModified: function(v) { page.targetLevelEdited(v) }
    }
    LabeledField {
      id: rateField
      anchors.right: parent.right
      label: page.l10n.t("stats.perDayField")
      value: page.lessonsPerDay
      from: 1
      to: Model.MAX_LESSONS_PER_DAY
      onModified: function(v) { page.rateOverride = v }
    }
  }

  LevelTimeline {
    visible: page.ready
    width: parent.width
    l10n: page.l10n
    foreground: page.foreground
    fontFamily: page.fontFamily
    history: page.ready ? page.levelPace.history : []
    level: page.ready ? page.levelPace.level : 0
    maxLevel: Math.max(page.targetLevel, page.ready ? page.levelPace.level : 0)
    now: page.now
    reachedColor: page.reachedColor
    projections: {
      var lines = []
      if (page.rateProjection) lines.push({
        path: page.rateProjection.path, color: Commons.Color.accent, dash: page.dashed,
        label: Model.fill(page.l10n.t("stats.legendRate"), page.l10n.formatNumber(page.lessonsPerDay))
      })
      if (page.showDetails && page.historyProjection) lines.push({
        path: page.historyProjection.path, color: page.historyColor, dash: page.dotted,
        label: page.l10n.t("stats.legendHistory")
      })
      return lines
    }
  }

  // ---------- Lessons per day ----------
  Row {
    id: lessonStrip
    visible: page.lessonPace !== null
    width: parent.width
    readonly property int count: 1 + (page.lessonPace ? page.lessonPace.averages.length : 0)
    readonly property real cell: width / count

    MiniStat {
      width: lessonStrip.cell
      value: page.lessonPace ? page.l10n.formatNumber(page.lessonPace.today) : ""
      label: page.l10n.t("stats.lessonsToday")
    }
    Repeater {
      model: page.lessonPace ? page.lessonPace.averages : []
      delegate: MiniStat {
        required property var modelData
        width: lessonStrip.cell
        value: page.perDay(modelData.perDay)
        label: Model.fill(page.l10n.t("stats.average"), page.l10n.formatNumber(modelData.days))
      }
    }
  }

  ActionButton {
    visible: page.ready
    text: page.showDetails ? page.l10n.t("stats.hideDetails") : page.l10n.t("stats.showDetails")
    iconText: page.showDetails ? Model.COLLAPSE_GLYPH : Model.EXPAND_GLYPH
    foreground: page.foreground
    fontFamily: page.fontFamily
    onClicked: page.showDetails = !page.showDetails
  }

  // ---------- Details, on request ----------
  Column {
    visible: page.ready && page.showDetails
    width: parent.width
    spacing: Style.space(10)

    Row {
      id: paceStrip
      width: parent.width
      readonly property real cell: width / 2

      MiniStat {
        width: paceStrip.cell
        value: page.ready && page.levelPace.typical !== null ? page.days(page.levelPace.typical) : "–"
        label: page.ready ? Model.fill(page.l10n.tn("stats.typicalLevel", page.levelPace.sample),
                                       page.l10n.formatNumber(page.levelPace.sample)) : ""
      }
      MiniStat {
        width: paceStrip.cell
        value: page.ready && page.levelPace.currentUnlocked !== null
          ? page.days(Math.max(0, page.now - page.levelPace.currentUnlocked)) : "–"
        label: page.ready ? Model.fill(page.l10n.t("stats.currentLevel"), page.l10n.formatNumber(page.levelPace.level)) : ""
      }
    }

    Flow {
      visible: !page.targetReached
      width: parent.width
      spacing: Style.space(12)
      LegendItem { swatch: page.reachedColor; text: page.l10n.t("stats.legendReached") }
      LegendItem {
        visible: page.rateProjection !== null
        swatch: Commons.Color.accent
        dash: page.dashed
        text: Model.fill(page.l10n.t("stats.legendRate"), page.l10n.formatNumber(page.lessonsPerDay))
      }
      LegendItem {
        visible: page.historyProjection !== null
        swatch: page.historyColor
        dash: page.dotted
        text: page.l10n.t("stats.legendHistory")
      }
    }

    PlainText {
      visible: !page.targetReached
      width: parent.width
      wrapMode: Text.WordWrap
      foreground: page.foreground
      fontFamily: page.fontFamily
      text: {
        var p = page.historyProjection
        var l10n = page.l10n
        if (!p) return l10n.t("stats.noPace")
        return Model.fill(l10n.t("stats.atHistory"), l10n.formatNumber(p.level), l10n.monthText(p.at), l10n.roughDurationText(p.ms))
      }
    }

    PlainText {
      visible: page.fastestProjection !== null
      width: parent.width
      wrapMode: Text.WordWrap
      foreground: page.foreground
      fontFamily: page.fontFamily
      text: {
        var p = page.fastestProjection
        if (!p) return ""
        var l10n = page.l10n
        return page.lessonsPerDay >= page.fastestRate
          ? l10n.t("stats.srsLimited")
          : Model.fill(l10n.t("stats.fastest"), l10n.formatNumber(page.fastestRate), l10n.monthText(p.at))
      }
    }

    CaptionText {
      width: parent.width
      wrapMode: Text.WordWrap
      text: page.l10n.t("stats.method")
      foreground: page.foreground
      fontFamily: page.fontFamily
    }
  }
}
