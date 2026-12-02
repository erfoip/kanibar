# kanibar

**WaniKani at a glance in your [Omarchy](https://omarchy.org) bar.**

kanibar is an Omarchy shell plugin. It shows your pending WaniKani reviews and lessons in the bar. Click it for a popup with your reviews and lessons, your current level's radicals, kanji and vocabulary, and your pace toward a goal level. It can also remind you in the evening if your reviews aren't done yet.

<p align="center">
  <img src="https://github.com/erfoip/kanibar/releases/download/screenshots/v0.7.0-tabs.png" alt="The kanibar popup's three tabs: Reviews with review and lesson counts and the 24-hour forecast, Level 24 with radicals, kanji and vocabulary by stage, and Goal with the projected date for level 60, a level timeline, lessons per day and SRS stages" width="760">
</p>

## Features

- **Bar pill:** reviews waiting right now, plus available lessons (`鰐 49 · 69`), optionally capped at your WaniKani daily lesson limit.
- **Popup**, in three tabs:
  - **Reviews**, what to do now: review and lesson counts, each with a link that opens your reviews or lessons on wanikani.com, and the 24-hour review forecast.
  - **Level 24** (named after your current level): radicals, kanji and vocabulary split by stage, how close you are to leveling up, and every item on request.
  - **Goal**, where you're heading: when you'll reach a target level at a given number of lessons a day, a level timeline, lessons per day, and your SRS stages (Apprentice / Guru / Master / Enlightened / Burned).
- **Done state:** once your reviews are cleared, the count turns into an accent-colored check.
- **Daily reminder:** an optional notification at a time you choose, sent only if reviews are still waiting.
- **Settings page** inside the popup, so you don't need to edit any config files.
- **Follows your Omarchy theme**, including live theme switches.
- **Official [WaniKani API v2](https://docs.api.wanikani.com/)** with a read-only token. kanibar never changes anything on your account.

## Requirements

- Omarchy with the Quickshell-based shell (`omarchy plugin` available).
- A WaniKani account and a **read-only** personal access token.
- A CJK font for the 鰐 glyph and the kanji grid. Omarchy ships Noto CJK by default.
- `curl` 8.4 or newer, for the API requests. Omarchy ships it.
- A system keyring reachable through libsecret (`secret-tool`) for the token. Omarchy ships `gnome-keyring` and `libsecret`, with a default keyring that has no password and is always unlocked.

## Install

```sh
omarchy plugin add https://github.com/erfoip/kanibar.git --enable
```

kanibar appears in the bar's `centerEnd` section, right after the clock. To put it somewhere else:

```sh
omarchy bar move io.github.erfoip.kanibar --section right
```

Prefer `centerBegin` or `centerEnd` for a spot next to the clock. A widget added to `center` itself pushes the clock off center.

### Connect your account

On first launch the pill shows `鰐 —`. Click it, and the popup asks for a token:

<p align="center">
  <img src="https://github.com/erfoip/kanibar/releases/download/screenshots/v0.7.0-token.png" alt="Token entry in the kanibar popup" width="360">
</p>

1. Click **Get a token ↗** or go to [wanikani.com/settings/personal_access_tokens](https://www.wanikani.com/settings/personal_access_tokens).
2. Create a token. Leave every permission **unchecked**: kanibar only needs read access.
3. Paste it into the field and press **Enter** (or click **Connect**).

kanibar checks the token's format, verifies it with WaniKani, and only then saves it in your system keyring (gnome-keyring on Omarchy), where you can also see it in Seahorse as *Kanibar: WaniKani API token*. A typo or wrong token shows an error and nothing is saved. If WaniKani rejects a saved token later (for example because you revoked it), the popup asks for a new one.

## Using it

### The bar pill

| Pill        | Meaning                                                             |
|-------------|---------------------------------------------------------------------|
| `鰐 49 · 69` | 49 reviews and 69 lessons available now                             |
| `鰐 49`      | 49 reviews, with lessons hidden (`showLessons` off) or none available |
| `鰐 ✓ · 69`  | All reviews done, lessons still available. The check uses your theme's accent color, matches the digits' height, and briefly pops when you clear the last review |
| `鰐 ✓`       | All reviews done, and no lessons or lessons hidden (the pill hides instead if `hideWhenIdle` is on) |
| `鰐 …`       | Loading for the first time                                          |
| `鰐 !`       | The last request failed. Open the popup for details                 |
| `鰐 —`       | Not connected yet. Click to add a token                             |

"Available" lessons means every unlocked lesson, unless you set a [daily lesson limit](#dailylessonlimit-daily-lessons-0--no-limit). Then the count is only the lessons left for today. Once you've done today's lessons and your reviews, the pill shows `鰐 ✓`, or hides with `hideWhenIdle`, even when more lessons are unlocked.

| Mouse        | Action                                    |
|--------------|-------------------------------------------|
| Left click   | Open or close the popup                   |
| Middle click | Refresh now                               |
| Right click  | Open the WaniKani dashboard in the browser |

The counts refresh in the background on an interval (see `refreshMinutes`), and again 30 seconds after every full hour, when WaniKani unlocks new reviews. You can turn background refresh off.

### The popup

The popup has three tabs right under its header, each named after what it shows: **Reviews**, what to do now; **Level 24** (named after your current level); and **Goal**, where you're heading. Nothing appears on more than one of them. The open tab has an accent underline, and the popup always opens on Reviews. The header itself shows your username. The **gear** in the header opens the settings; there, the **←** arrow (or Escape) goes back to the tab you came from.

#### Reviews

- **Reviews / Lessons:** the same counts as the pill. With a [daily lesson limit](#dailylessonlimit-daily-lessons-0--no-limit) set, the Lessons tile also notes how many lessons are unlocked in total (e.g. *69 unlocked*); WaniKani's Lesson Picker still offers those. When there's something to do, the tile shows **Start reviews ↗** or **Start lessons ↗** and opens that session in your browser. Once your reviews are cleared, the Reviews tile changes to **All done**, with an accent border and the time until your next reviews:

  <p align="center"><img src="https://github.com/erfoip/kanibar/releases/download/screenshots/v0.7.0-done.png" alt="kanibar with all reviews done: a check mark in the bar pill and an All done tile with the time until the next reviews" width="360"></p>

- **Next 24 hours:** reviews unlocking each hour (hover a bar for the exact count).
- **Footer:** when the data was last updated, in your Omarchy language's time format.

#### Level

Click the **Level** tab, named after your current level (e.g. **Level 24**), or run the `level` command. It shows how many days you've been on the level and:

- **Radicals**, **Kanji** and **Vocabulary**, each as a bar split by stage: **Guru+** (passed) in the accent color, **Apprentice** in gray, **in lessons** in a pale accent, and **locked** as the bare track. Hover a bar for the exact counts. Each line also says how many have reached Guru.
- **Kanji** decide your level-up: the tick marks WaniKani's threshold, **90% of the level's kanji at Guru**, and the line says how many are still needed. Radicals unlock the rest of the kanji; vocabulary doesn't count toward leveling up.
- **Click a type's name** to see its items, one type at a time: radicals and kanji as a grid, vocabulary as a list of words that scrolls once it's long. Tiles follow the bar's colors (filled at Guru, gray in Apprentice, outlined in the accent while waiting in lessons, faded while locked). Hover one for its meaning and exact stage (e.g. *Apprentice 3*). A radical that WaniKani only has as an image shows its meaning instead.

<p align="center"><img src="https://github.com/erfoip/kanibar/releases/download/screenshots/v0.7.0-level-kanji.png" alt="The Level tab with Kanji opened: a grid of the level's kanji tinted by stage, under bars for radicals, kanji and vocabulary" width="360"></p>

#### Goal

Click **Goal** (or run the `goal` command). The tab answers one question first, and keeps the rest a click away:

- **When you'll reach your target level:** the month in large type (e.g. *February 2028*), with how long that is and at how many lessons a day.
- **Target** and **Per day:** change either to see a different answer. *Per day* starts at your 7-day average each time the popup opens and isn't saved, so you can try out paces freely.
- **Level timeline:** the levels you've reached as a solid line, then the projection at your chosen lessons a day, dashed, with a mark for today. Hover it to see the month and level at any point, including where the projection puts you.
- **SRS stages:** how many items you have in each stage group across your whole account.
- **Lessons today**, and your **7-day** and **30-day** average per day. The averages count full days up to yesterday, so a half-finished today doesn't drag them down. A young account is averaged over the days since it started.

**Show details** adds the rest (and **Hide details** puts it away again; it starts closed each time):

- **At your history:** when you'd reach the target if every remaining level took your typical time: the median of your last 10 passed levels, from unlock to level-up (so one slow month doesn't skew it; levels you left with a reset don't count). It's also drawn on the timeline, dotted, with a legend.
- **Fastest possible:** the fewest lessons a day that reach the fastest pace WaniKani's review intervals allow (at least 7 days a level), and when that would get you there. Past that, more lessons only add reviews; if your *Per day* is already there, it says so.
- **How it's worked out:** at a given number of lessons a day, each level takes as long as its items need at that rate, but never less than 7 days. That assumes you keep up with your reviews and do each level's lessons before moving on. How many items each level has comes from a table built into kanibar (WaniKani's levels as of December 2026): fetching it live would take about 11 MB.

<p align="center"><img src="https://github.com/erfoip/kanibar/releases/download/screenshots/v0.7.0-goal-details.png" alt="The Goal tab with details shown: the projection at your typical level time, the fastest possible pace and how the projection is worked out" width="360"></p>

If your subscription ends before the target (free accounts stop at level 3), the tab says so under the date.

Apart from the items per level, all of this comes from WaniKani's own records (when each lesson was started, and when each level was unlocked and passed), so it's the same on every computer, and includes your history from before you installed kanibar. Nothing is saved on disk.

There's no reviews-per-day statistic: since 2023 the API no longer returns individual reviews, so kanibar could only estimate it, and only from the day it started tracking.

Level and Goal load their data only once you open one of them: your progress on the current level and the SRS stages at most every two minutes, your current level's items once per level, and lesson and level pace at most every 10 minutes. Reviews needs nothing beyond the bar's counts. The background refresh stays small (see [API usage](#privacy-and-api-usage)).

## Settings

Click the **gear** in the popup header to open the settings page. Escape or the **←** arrow goes back. Every change takes effect immediately.

<p align="center">
  <img src="https://github.com/erfoip/kanibar/releases/download/screenshots/v0.7.0-settings.png" alt="kanibar settings page: bar, appearance, daily reminder and account" width="360">
</p>

Settings are stored in this widget's entry in `~/.config/omarchy/shell.json`. Anything you don't change keeps its default, so you can also edit that file by hand or use [`setSetting`](#command-line-and-keybindings).

### Bar

#### `showLessons`: Show lessons on the bar
*Boolean, default `true`.*
Adds the lesson count after the reviews (`鰐 49 · 69`). Lessons are left out when there are none, even if this is on. Turn it off to see reviews only (`鰐 49`). The popup always shows both.

#### `dailyLessonLimit`: Daily lessons (0 = no limit)
*Integer 0–500, default `0` (no limit).*
WaniKani's dashboard offers only a limited number of new lessons per day, set under **Settings → App → Lesson Settings → Maximum Recommended Daily Lessons**, even when more are unlocked. The API reports every unlocked lesson and doesn't expose that setting, so by default kanibar shows the full pool, and the pill never reaches the done check once you've finished today's lessons.

Enter the same number here and kanibar shows only the lessons left for today: your limit minus the lessons you started since local midnight, and never more than are unlocked. To count those, each refresh makes one more request (`/assignments` updated today). Some things can make it differ from the dashboard:
- kanibar assumes WaniKani's day starts at local midnight. WaniKani doesn't document when it resets.
- Lessons done in the Lesson Picker count toward the limit too.
- If today's count can't be fetched, kanibar shows up to the full limit rather than hide lessons.

#### `hideWhenIdle`: Hide when nothing is due
*Boolean, default `false`.*
Hides the pill whenever it would only show the done check: no reviews, and either no lessons (none left today, if you set `dailyLessonLimit`) or lessons hidden with `showLessons` off. It comes back as soon as something it would show unlocks. Good if you only want to see kanibar when there's work to do. While it's hidden, open the popup with the command `omarchy-shell shell toggle io.github.erfoip.kanibar` (e.g. from a keybinding).

#### `highlightThreshold`: Highlight at
*Integer 0–1000, step 10, default `0` (off).*
Once at least this many reviews are waiting, the pill switches to your theme's **urgent** color as a nudge before the pile gets big. `0` turns the highlight off.

#### `refreshMinutes`: Refresh every (minutes, 0 = off)
*Integer 0–60, default `10`.*
How often the bar counts are fetched in the background. While it's on, kanibar also refreshes just after each full hour, when new reviews unlock. The default suits most people, since reviews only unlock on the hour.

`0` turns background refresh off completely: no interval and no hourly refresh. The counts then update only when you open the popup or middle-click the pill. The daily reminder, if enabled, still checks at its time.

### Appearance

#### `backgroundPattern`: Background
*One of `none` (default), `sakura`, `seigaiha`, `asanoha`, `shippo`.*
Puts a faint Japanese pattern behind the whole popup, up to its border and around its rounded corners:

| Value | Pattern |
|---|---|
| `sakura` | **Cherry blossoms:** a blossoming branch reaching in from the bottom-right corner, and a few petals drifting across the card, sparser toward the top |
| `seigaiha` | **Waves:** overlapping fans of arcs, the classic "blue ocean waves" |
| `asanoha` | **Hemp leaf:** a lattice of six-pointed stars |
| `shippo` | **Circles:** interlocking rings, the "seven treasures" |

<p align="center"><img src="https://github.com/erfoip/kanibar/releases/download/screenshots/v0.7.0-patterns.png" alt="The four background patterns in different Omarchy themes: cherry blossoms in Catppuccin Latte, waves in Nord, hemp leaf in Kanagawa and circles in Rosé Pine" width="560"></p>

Everything is drawn from your Omarchy theme's colors, so it follows theme switches, light or dark. The lines use the theme's foreground and the branch too; the blossoms use the theme's `magenta` when it's actually pink, red or violet, and its accent color otherwise (some themes use that slot for teal). Each pattern is kept to a few percent of opacity, and the busier lattices fainter still, so text, numbers and bars stay as readable as without it. The patterns are drawn in code, with no images and no requests, and repainted only when the popup's size, the pattern or the theme changes.

### Daily reminder

<p align="center">
  <img src="https://github.com/erfoip/kanibar/releases/download/screenshots/v0.7.0-notification.png" alt="kanibar reminder notification: 47 WaniKani reviews waiting, 10 lessons available too, with a Start reviews button" width="420">
</p>

#### `reminderEnabled`: Remind me if reviews are waiting
*Boolean, default `false`.*
Turns the daily reminder on. Once your reminder time has passed each day, kanibar fetches **fresh** counts. If enough reviews are waiting, it sends a notification with a **Start reviews** button. If you already did your reviews, nothing is sent.

- **At most once a day.** The last reminder date is saved to `~/.local/state/omarchy/kanibar-reminder`, so restarting the shell doesn't send it again.
- **Catches up after sleep.** If your computer was asleep or off at the reminder time, you're reminded when it's back on, any time before midnight.
- **Retries when offline.** If WaniKani can't be reached, kanibar tries again every minute instead of skipping the day.
- Notifications go through Omarchy's notification system, so **Do Not Disturb** is respected.

#### `reminderTime`: At (HH:MM)
*String, 24-hour local time, default `"19:00"`.*
When the reminder becomes due, e.g. `"19:00"` or `"7:30"`. In the settings page, press Enter or click elsewhere to save. An invalid time turns red and isn't saved.

#### `reminderMinReviews`: Only from (reviews)
*Integer 1–500, default `1`.*
The minimum number of waiting reviews needed to send a reminder. Raise it if a handful of leftover reviews shouldn't trigger a notification.

**Send test notification** (settings page) sends the reminder right now with your current counts, so you can see what it looks like. The "already sent today" note appears once today's reminder has fired.

### Goal

#### `statsTargetLevel`: Target level
*Integer 2–60, default `60`.*
The level the Goal tab projects a date for. Change it on the Goal tab itself. (The lessons-per-day field next to it is for trying things out and isn't saved.)

### Account

The token is not a setting: it lives only in your system keyring.

If you ran a pre-release build from before 0.6, it may have left a plaintext copy of the token behind, which this version ignores. Delete it and paste your token into the popup again:

```sh
rm -f "${XDG_CONFIG_HOME:-$HOME/.config}/kanibar/token" && rmdir "${XDG_CONFIG_HOME:-$HOME/.config}/kanibar" 2>/dev/null
```

Also remove any `"apiToken"` line from Kanibar's entry in `~/.config/omarchy/shell.json`.

The settings page's **Account** section shows who you're connected as, and has:
- **Change token:** opens the token field. The old token keeps working until the new one is verified.
- **Disconnect:** removes the token from the keyring, checks that it's really gone, and clears the displayed data. If your keyring is locked, you're asked to unlock it. Kanibar stops using the token as soon as you press Disconnect. If the removal can't be confirmed, it says so and offers **Retry disconnect** (the popup opens on it) until it succeeds or you connect a new token. That only lasts for the session: while the token is still in the keyring, restarting the shell connects with it again. To finish, retry after unlocking the keyring, or delete *Kanibar: WaniKani API token* in Seahorse.

### Example `shell.json` entry

```json
{
  "id": "io.github.erfoip.kanibar",
  "showLessons": true,
  "dailyLessonLimit": 15,
  "hideWhenIdle": false,
  "highlightThreshold": 100,
  "refreshMinutes": 10,
  "backgroundPattern": "sakura",
  "reminderEnabled": true,
  "reminderTime": "19:00",
  "reminderMinReviews": 10,
  "statsTargetLevel": 30
}
```

## Command line and keybindings

Everything goes through `omarchy-shell`, so you can bind these to keys in your Hyprland config:

| Command | What it does |
|---|---|
| `omarchy-shell shell toggle io.github.erfoip.kanibar` | Open or close the popup |
| `omarchy-shell io.github.erfoip.kanibar refresh` | Refresh now |
| `omarchy-shell io.github.erfoip.kanibar settings` | Open the popup on the settings page |
| `omarchy-shell io.github.erfoip.kanibar level` | Open the popup on the Level tab |
| `omarchy-shell io.github.erfoip.kanibar goal` | Open the popup on the Goal tab |
| `omarchy-shell io.github.erfoip.kanibar changeToken` | Open the popup on the token field |
| `omarchy-shell io.github.erfoip.kanibar testReminder` | Send the reminder notification now |
| `omarchy-shell io.github.erfoip.kanibar setSetting <key> <json>` | Change a setting, e.g. `setSetting reminderTime '"19:30"'` or `setSetting reminderEnabled true` |

## Theming

All colors come from your current Omarchy theme: the accent color for passed kanji, progress and forecast bars; the foreground color for text and outlines; the urgent color for errors and the highlight. Switching themes updates kanibar instantly, no restart needed.

Animations follow Omarchy's motion rules, and `omarchy toggle animations` turns them off for kanibar as well.

## Languages

kanibar follows the language picked under **Setup > Language**, live, without a restart. Numbers and times use that language's format. Right-to-left languages get a mirrored layout.

Only English ships so far. Translations are welcome:

1. Copy `i18n/en.json` to `i18n/<code>.json`, using an Omarchy language code such as `de`, `ja` or `pt-BR`. The codes are listed in `$OMARCHY_PATH/default/i18n/locales.json`.
2. Translate the values, keeping the `%1`/`%2` placeholders. Entries with `one`/`other` are plurals: give the forms your language needs, e.g. Japanese uses only `other`.
3. Leave out anything you don't want to translate. Missing strings fall back to English.

## Privacy and API usage

- **Read-only.** kanibar only reads from the API. It can't start lessons, submit reviews or change settings on your account.
- **Token storage.** The token is kept in your system keyring through libsecret's `secret-tool` (gnome-keyring on Omarchy), not in a kanibar file or in `shell.json`. It reaches `secret-tool` on stdin and comes back on stdout, so it never appears in the process list. It's sent only to `api.wanikani.com`, and only if it has the exact format of a WaniKani API token.
- **What the keyring does and doesn't protect.** It keeps the token out of kanibar's own code and out of config files that tend to end up in dotfiles. It doesn't shield the token from programs running as you: any of them can ask the keyring for it, as with any app's secret on Linux. Whether it's encrypted on disk depends on your keyring's password. Omarchy's default keyring has none, so its file in `~/.local/share/keyrings` is unencrypted and readable only by you. To encrypt it, set a password on the keyring in Seahorse; you'll then be asked to unlock it once per session, the first time an app needs a secret.
- **Defensive by default.** Every request goes to the fixed HTTPS address `api.wanikani.com` through `curl`, gives up after 15 seconds, and is dropped if the response exceeds 2 MB. The token reaches curl on stdin, never on the command line. Redirects are never followed, so the token can't be forwarded to another host, and your `~/.curlrc` is ignored so it can't change that. Data from the API is validated before use: counts are kept within sane ranges, lists are capped, and text such as usernames and kanji meanings is length-limited and always shown as plain text, never interpreted as markup.
- **Requests.**
  - **Background refresh:** 2 requests (`/summary`, `/user`) every `refreshMinutes` and after each full hour, plus 1 (`/assignments` updated today) while `dailyLessonLimit` is set. You can turn this off.
  - **Level and SRS details** (Level and Goal tabs): 6 more (5 stage counts plus your progress on the current level), only while one of those tabs is open and at most every two minutes. The current level's items (about 450 KB) once more per level.
  - **Lesson and level pace** (Goal tab, and the days on the Level tab): 2 or more (`/level_progressions`, plus one per 500 items for the assignments changed in the last 30 days), only while one of those tabs is open and at most every 10 minutes.

  Level and Goal requests start only while one of those tabs is open on some screen (connecting a token doesn't fetch them either). If you close the tab while a fetch is still running, it stops: no further pages are requested, and answers that arrive anyway are discarded.
  - **Daily reminder:** 1 request.

  This is well under WaniKani's limit of 60 requests per minute.
- **What kanibar stores:**
  - Your API token, in the system keyring (service `io.github.erfoip.kanibar`).
  - `~/.local/state/omarchy/kanibar-reminder`: the date of the last reminder.
  - Your settings, in `~/.config/omarchy/shell.json`.

## Uninstall

```sh
omarchy plugin remove io.github.erfoip.kanibar
secret-tool clear service io.github.erfoip.kanibar account wanikani-api-token
rm -f ~/.local/state/omarchy/kanibar-reminder
```

Consider also revoking the token on WaniKani's token page.

## Development

```sh
git clone git@github.com:erfoip/kanibar.git
ln -sfn "$PWD/kanibar" ~/.config/omarchy/plugins/io.github.erfoip.kanibar
omarchy-shell shell rescanPlugins && omarchy plugin enable io.github.erfoip.kanibar

node --test kanibar/test/                          # unit and QML contract tests
omarchy plugin validate "$PWD/kanibar"             # manifest schema
qmllint -I "$OMARCHY_PATH/shell" kanibar/src/*.qml
omarchy restart shell                              # QML hot reload is unreliable
```

README screenshots aren't kept in the repository, so clones stay small: they're assets of the [`screenshots` release](https://github.com/erfoip/kanibar/releases/tag/screenshots), named after the version they show (`v0.7.0-tabs.png`), so an older README keeps its own images. They're taken from a fixture account, not a real one.

| File | Contents |
|---|---|
| `manifest.json` | Plugin contract and settings schema |
| `src/Service.qml` | Runs once for all monitors: account state, refreshes, token store and entry flow, reminder |
| `src/Panel.qml` | The bar widget, once per monitor: a view onto the service, plus the popup layout |
| `src/WaniKaniClient.qml` | HTTPS requests with timeout and size cap |
| `src/TokenStore.qml` | Looks up, saves and removes the token in the system keyring (`secret-tool`) |
| `src/TokenSession.qml` | Token entry flow: check, save, cancel and disconnect, in a fixed order |
| `src/Reminder.qml` | Daily review reminder and its notification |
| `src/BarPill.qml`, `SettingsPage.qml`, `NavTabs.qml`, `LevelPage.qml`, `GoalPage.qml`, `TokenEntry.qml`, `CountTiles.qml`, `StageBar.qml`, `ItemGrid.qml`, `LevelTimeline.qml`, `SrsBreakdown.qml`, `ReviewForecast.qml`, `PatternBackground.qml` | Views: read state, emit intent |
| `src/PlainText.qml`, `CaptionText.qml`, `ActionButton.qml`, `SectionHeader.qml`, `SettingRow.qml`, `StatTile.qml` | Small building blocks; all text goes through `PlainText`, and every action is an `ActionButton` (the shell's `Button`) |
| `src/Localization.qml` | Catalog lookup and number/time formatting |
| `src/Model.js` | Pure parsing, validation and placeholder helpers (no QML), unit-tested in `test/` |
| `src/Palette.js` | Colors derived from the bar foreground |
| `src/Patterns.js` | The background patterns, drawn on a Canvas from the theme's colors; unit-tested in `test/patterns.test.js` |
| `i18n/` | Translation catalogs (`en.json`) |
| `test/` | `model.test.js`: Model.js unit tests. `contracts.test.js`: every string exists in `en.json` and is used, every text renders plain text, animations stay within Omarchy's motion rules. `transport.test.js`: curl, run for real. `fake-keyring.js`: a stand-in `secret-tool`, so tests never touch your real keyring. `token-session.test.js`, `service.test.js`, `token-entry.test.js`, `timeline.test.js`: the token entry flow, the shared service (including two screens acting at once), the token field and the timeline's hover text, run in Quickshell (skipped without `qs` and Omarchy's shell) |
| `preview.png` | Marketplace preview |

## License

[MIT](LICENSE).

kanibar is an unofficial project and has no affiliation with WaniKani or Tofugu.
