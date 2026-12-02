import QtQuick
import qs.Commons
import qs.Ui

// Every action in the popup: the shell's own Button, bordered and compact,
// so anything clickable looks clickable, the same way everywhere. Labels
// that open the browser end in "↗"; the label renders as plain text.
Button {
  bordered: true
  fontSize: Style.font.bodySmall
  iconSize: Style.font.bodySmall
  verticalPadding: Style.space(4)
}
