// Pure helpers for Kanibar: WaniKani API response parsing and validation.
// No QML or Quickshell dependencies, so `node --test test/` can load this
// file directly. Nothing here produces user-facing prose: functions return
// numbers or translation keys, and the QML looks the words up in i18n/.

var PLUGIN_ID = "io.github.erfoip.kanibar"
var APP_NAME = "Kanibar"
var ICON_GLYPH = "鰐"   // "wani", crocodile

var API_BASE = "https://api.wanikani.com/v2"
var API_REVISION = "20170710"

var REVIEW_URL = "https://www.wanikani.com/subjects/review"
var LESSON_URL = "https://www.wanikani.com/subject-lessons/start"
var DASHBOARD_URL = "https://www.wanikani.com/dashboard"
var TOKEN_URL = "https://www.wanikani.com/settings/personal_access_tokens"

// ---------- Time units ----------
var SECOND_MS = 1000
var MINUTE_MS = 60 * SECOND_MS
var HOUR_MS = 60 * MINUTE_MS

// ---------- Schedule ----------
var DETAILS_MAX_AGE_MS = 2 * MINUTE_MS      // popup details refetch at most this often
var REMINDER_CHECK_MS = MINUTE_MS
var CLOCK_TICK_MS = 30 * SECOND_MS          // relative times in the open popup
var HOUR_REFRESH_SLACK_MS = 30 * SECOND_MS  // after the hour, when reviews unlock
var FORECAST_HOURS = 24
var FORECAST_TICK_EVERY = 6                 // hour label every N bars

// ---------- Settings ----------
var DEFAULT_REFRESH_MINUTES = 10
var MAX_REFRESH_MINUTES = 60
var DEFAULT_REMINDER_TIME = "19:00"
var DEFAULT_TARGET_LEVEL = 60

// ---------- Request limits ----------
var REQUEST_TIMEOUT_MS = 15 * SECOND_MS
var MAX_RESPONSE_CHARS = 2 * 1024 * 1024
// Pseudo-statuses for failures that never got an HTTP status.
var STATUS_OFFLINE = 0        // network error or timeout
var STATUS_TOO_LARGE = -1     // response exceeded MAX_RESPONSE_CHARS
var STATUS_BAD_TOKEN = -2     // stored token isn't a valid API token; nothing was sent

// ---------- Transport ----------
// Requests go through curl rather than XMLHttpRequest: Qt's XHR follows
// redirects to other hosts and sends the Authorization header along, and
// QML can't turn that off. curl follows no redirects unless asked to.
var CURL_EXIT_TIMEOUT = 28
var CURL_EXIT_TOO_LARGE = 63
var CONNECT_TIMEOUT_SECONDS = 10

// The curl argv for one GET. The Authorization header is not in it: curl
// reads it from stdin (--header @-), so the token never shows up in the
// process list. --disable must come first and skips ~/.curlrc, which could
// otherwise turn on --location. --proto =https refuses anything but HTTPS.
// The body is followed by a newline and the HTTP status.
function curlCommand(url) {
  return [
    "curl", "--disable",
    "--silent", "--show-error",
    "--proto", "=https",
    "--max-redirs", "0",
    "--connect-timeout", String(CONNECT_TIMEOUT_SECONDS),
    "--max-time", String(REQUEST_TIMEOUT_MS / SECOND_MS),
    "--max-filesize", String(MAX_RESPONSE_CHARS),
    "--header", "@-",
    "--header", "Wanikani-Revision: " + API_REVISION,
    "--write-out", "\n%{http_code}",
    "--url", url
  ]
}

function parseJsonObject(text) {
  try {
    var json = JSON.parse(text)
    return json !== null && typeof json === "object" ? json : null
  } catch (e) {
    return null
  }
}

// curl's exit code and stdout → { status, json }. Fails closed: anything
// unexpected is STATUS_OFFLINE, and a 200 without a JSON object is too.
function parseCurlResult(exitCode, output) {
  var failed = { status: STATUS_OFFLINE, json: null }
  if (exitCode === CURL_EXIT_TOO_LARGE) return { status: STATUS_TOO_LARGE, json: null }
  if (exitCode !== 0) return failed
  var text = String(output || "")
  var cut = text.lastIndexOf("\n")
  if (cut < 0) return failed
  var status = /^\d{3}$/.test(text.slice(cut + 1)) ? Number(text.slice(cut + 1)) : 0
  if (status < 100 || status > 599) return failed
  var body = text.slice(0, cut)
  if (body.length > MAX_RESPONSE_CHARS) return { status: STATUS_TOO_LARGE, json: null }
  var json = parseJsonObject(body)
  if (status === 200 && json === null) return failed
  return { status: status, json: json }
}

function authorizationHeader(token) {
  return "Authorization: Bearer " + token + "\n"
}

// ---------- Validation ----------
// Everything from the API is untrusted: numbers are clamped to sane ranges,
// strings are cut to a maximum length and stripped of control characters.
// Markup is left as literal text; every sink renders Text.PlainText.
var MAX_COUNT = 100000
var MAX_LEVEL = 60
var MAX_ENTRIES = 200
var MAX_SUMMARY_ENTRIES = 48       // /summary lists at most 24h + 24h
var MAX_ASSIGNMENTS = 1000
var MAX_MEANINGS = 20
var MAX_LESSON_POSITION = 10000
var MAX_TIMESTAMP_CHARS = 40
var MAX_USERNAME_CHARS = 64
var MAX_CHARACTERS_CHARS = 16      // vocabulary can be a long word
var MAX_LEVEL_SUBJECTS = 500       // the largest level has about 210
var MAX_MEANING_CHARS = 64
var MAX_TOKEN_CHARS = 64
var BURNED_STAGE = 9
var LOCKED_STAGE = -1              // no assignment yet

function clampInt(value, min, max) {
  var n = Math.floor(Number(value))
  if (!isFinite(n)) return min
  return Math.max(min, Math.min(max, n))
}

function cleanText(value, maxLength) {
  if (typeof value !== "string") return ""
  var s = value.replace(/[\u0000-\u001f\u007f]/g, "")
  return s.length > maxLength ? s.slice(0, maxLength) : s
}

function list(value, max) {
  return Array.isArray(value) ? value.slice(0, max === undefined ? MAX_ENTRIES : max) : []
}

function objectOr(value, fallback) {
  return value && typeof value === "object" ? value : fallback
}

// The `data` object of an API resource, or {} when it is missing.
function dataOf(json) {
  return objectOr(json && json.data, {})
}

function count(entry) {
  return entry && Array.isArray(entry.subject_ids) ? clampInt(entry.subject_ids.length, 0, MAX_COUNT) : 0
}

// The largest time a Date can hold, in ms either side of 1970 (ECMAScript
// TimeClip). Anything outside is NaN as a Date, so every time used for a
// date or a loop bound is checked against it.
var MAX_TIME = 8.64e15

function validTime(t) {
  return typeof t === "number" && isFinite(t) && Math.abs(t) <= MAX_TIME
}

function timeOf(value) {
  if (typeof value !== "string" || value.length > MAX_TIMESTAMP_CHARS) return null
  var t = Date.parse(value)
  return isNaN(t) ? null : t
}

function sumCounts(entries) {
  return clampInt(entries.reduce(function(sum, entry) { return sum + entry.count }, 0), 0, MAX_COUNT)
}

// Splits /summary entries into what is available at `nowMs` and the rest,
// as { time, count } sorted by time. An entry without a timestamp counts as
// available.
function splitByAvailability(entries, nowMs) {
  var available = []
  var upcoming = []
  entries.forEach(function(entry) {
    var time = timeOf(entry && entry.available_at)
    var item = { time: time, count: count(entry) }
    if (time === null || time <= nowMs) available.push(item)
    else upcoming.push(item)
  })
  upcoming.sort(function(a, b) { return a.time - b.time })
  return { available: available, upcoming: upcoming }
}

// ---------- /summary ----------
// `reviews[0]` holds everything already available; later entries are the
// reviews unlocking at that hour (non-cumulative).
function parseSummary(json, now) {
  var data = dataOf(json)
  var nowMs = now === undefined ? Date.now() : now
  var lessons = splitByAvailability(list(data.lessons, MAX_SUMMARY_ENTRIES), nowMs)
  var reviews = splitByAvailability(list(data.reviews, MAX_SUMMARY_ENTRIES), nowMs)

  return {
    lessons: sumCounts(lessons.available),
    reviews: sumCounts(reviews.available),
    nextReviewsAt: timeOf(data.next_reviews_at),
    forecast: reviews.upcoming,
    forecastTotal: sumCounts(reviews.upcoming)
  }
}

// ---------- /user ----------
function parseUser(json) {
  var data = dataOf(json)
  var subscription = objectOr(data.subscription, {})
  return {
    username: cleanText(data.username, MAX_USERNAME_CHARS),
    level: clampInt(data.level, 0, MAX_LEVEL),
    // Free accounts stop at level 3.
    maxLevel: typeof subscription.max_level_granted === "number" ? clampInt(subscription.max_level_granted, 1, MAX_LEVEL) : MAX_LEVEL
  }
}

// ---------- Daily lesson limit ----------
// WaniKani's dashboard offers at most "Maximum Recommended Daily Lessons"
// new lessons per day, while /summary lists every unlocked lesson (the
// Lesson Picker's pool). The API exposes neither that setting nor the
// dashboard's count, so the user enters the limit in kanibar and kanibar
// counts the lessons started since local midnight itself.
var MAX_DAILY_LESSON_LIMIT = 500

// An item started today has had at most a few reviews: even on the
// accelerated levels 1–2 it can't pass Apprentice 4 within a day. Filtering
// by stage keeps the response small (one page) on heavy review days.
var STARTED_TODAY_STAGES = "1,2,3,4"

function startOfDay(time) {
  var d = new Date(time)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

// Assignments touched since `dayStart`; lessonsStartedSince counts the ones
// whose lesson was finished since then.
function startedTodayPath(dayStart) {
  return "/assignments?srs_stages=" + STARTED_TODAY_STAGES + "&updated_after=" + new Date(dayStart).toISOString()
}

function lessonsStartedSince(json, sinceMs) {
  var started = 0
  list(json && json.data, MAX_ASSIGNMENTS).forEach(function(resource) {
    var time = timeOf(dataOf(resource).started_at)
    if (time !== null && time >= sinceMs) started++
  })
  return clampInt(started, 0, MAX_COUNT)
}

// `summary` with `lessons` cut to what is left of today's limit, and the
// full pool kept as `lessonsUnlocked`. `limit` 0 means no limit.
// `startedToday` < 0 means unknown (not fetched yet, or failed), counted
// as 0: the count can then be too high, but never hides lessons.
function limitLessons(summary, limit, startedToday) {
  if (!summary) return summary
  var result = {}
  for (var key in summary) result[key] = summary[key]
  result.lessonsUnlocked = summary.lessons
  if (limit > 0) result.lessons = Math.min(summary.lessons, Math.max(0, limit - Math.max(0, startedToday)))
  return result
}

function startOfHour(time) {
  var d = new Date(time)
  d.setMinutes(0, 0, 0)
  return d.getTime()
}

// Fixed hourly slots starting at the hour after `now`, so the chart keeps
// its shape even when the API skips empty hours.
function hourlySlots(forecast, now, hours) {
  var slotCount = hours || FORECAST_HOURS
  var firstSlot = startOfHour(now) + HOUR_MS
  var slots = []
  for (var i = 0; i < slotCount; i++) slots.push({ time: firstSlot + i * HOUR_MS, count: 0 })
  var entries = forecast || []
  entries.forEach(function(entry) {
    var index = Math.round((entry.time - firstSlot) / HOUR_MS)
    if (index >= 0 && index < slotCount) slots[index].count += entry.count
  })
  return slots
}

// ---------- Bar pill ----------
// Shown instead of "0" once every review is done.
// Nerd Font check (nf-fa-check, U+F00C), bolder than ✓ at bar size. Written
// as an escape: private-use glyphs are invisible and easy to lose in edits.
var DONE_MARK = "\uf00c"

// Tab icons, Nerd Font like DONE_MARK (Material Design set, as the shell's
// gear): an inbox for Reviews (nf-md-inbox, U+F0687), stairs for the level
// (nf-md-stairs, U+F04CD), a checkered flag for the goal
// (nf-md-flag_checkered, U+F023C).
var REVIEWS_GLYPH = "\udb81\ude87"
var LEVEL_GLYPH = "\udb81\udccd"
var GOAL_GLYPH = "\udb80\ude3c"

// Button icons: chevrons (nf-fa-chevron_down/up, U+F078/U+F077) for
// showing and hiding details.
var EXPAND_GLYPH = "\uf078"
var COLLAPSE_GLYPH = "\uf077"

// The pill in two parts so the done mark can take the accent color:
// main = review count or the check, extra = "· <lessons>" or "".
// `formatNumber` localizes digits (Commons.I18n.formatNumber in the shell).
function barParts(state, showLessons, formatNumber) {
  var format = formatNumber || String
  if (!state || state.reviews === undefined) return { main: "…", extra: "", done: false }
  var done = state.reviews === 0
  return {
    main: done ? DONE_MARK : format(state.reviews),
    extra: showLessons && state.lessons > 0 ? "· " + format(state.lessons) : "",
    done: done
  }
}

// Nothing to do as far as the bar shows: no reviews, and no lessons either,
// or lessons hidden from the bar. This is exactly when the pill would show
// the bare done check, which hideWhenIdle replaces by hiding the pill.
// Unknown counts (loading, failed) are never idle.
function idle(state, showLessons) {
  if (!state || state.reviews === undefined) return false
  return state.reviews === 0 && !(showLessons && state.lessons > 0)
}

// ---------- Time ----------
// Time until `target`, split for translation: kind is one of
// "none", "now", "minutes", "hours", "hoursMinutes", "days", "daysHours".
function duration(target, now) {
  if (target === null || target === undefined) return { kind: "none" }
  var diff = target - now
  if (diff <= 0) return { kind: "now" }
  var minutes = Math.round(diff / MINUTE_MS)
  if (minutes < 60) return { kind: "minutes", minutes: Math.max(1, minutes) }
  var hours = Math.floor(minutes / 60)
  var restMinutes = minutes % 60
  if (hours < 24) {
    return restMinutes ? { kind: "hoursMinutes", hours: hours, minutes: restMinutes } : { kind: "hours", hours: hours }
  }
  var days = Math.floor(hours / 24)
  var restHours = hours % 24
  return restHours ? { kind: "daysHours", days: days, hours: restHours } : { kind: "days", days: days }
}

// Milliseconds until shortly after the next full hour, when WaniKani unlocks
// the next batch of reviews.
function msUntilNextHour(now, slackMs) {
  var slack = slackMs === undefined ? HOUR_REFRESH_SLACK_MS : slackMs
  return startOfHour(now) + HOUR_MS + slack - now
}

// ---------- Errors ----------
// Messages are { key, arg } for i18n; the catalog string fills %1 with arg.
function message(key, arg) {
  return { key: key, arg: arg === undefined ? "" : String(arg) }
}

function errorInfo(status) {
  if (status === STATUS_TOO_LARGE) return message("error.tooLarge")
  if (status === STATUS_BAD_TOKEN) return message("token.format")
  if (status === STATUS_OFFLINE) return message("error.offline")
  if (status === 401) return message("error.token")
  if (status === 429) return message("error.rateLimited")
  if (status >= 500) return message("error.server", status)
  return message("error.generic", status)
}

// API v2 tokens are UUIDs. Catches pasting the wrong thing (e.g. a v1 key or
// a URL) before bothering the API. Returns an i18n key, or "" if it looks fine.
var TOKEN_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// Exactly a token, nothing around or inside it. Checked right before every
// request, so a malformed stored value (e.g. one with line breaks) can never
// end up in the Authorization header.
function isValidToken(token) {
  return typeof token === "string" && TOKEN_PATTERN.test(token)
}

// The token needs replacing: WaniKani refused it, or it was never valid.
function tokenRejected(status) {
  return status === 401 || status === STATUS_BAD_TOKEN
}

function tokenProblem(token) {
  var trimmed = String(token || "").trim()
  if (trimmed === "") return "token.empty"
  if (!TOKEN_PATTERN.test(trimmed)) return "token.format"
  return ""
}

// ---------- SRS breakdown ----------
// Each group is fetched as /assignments?srs_stages=… and only total_count is
// read, so a 9000-item account costs five requests instead of ~18 pages.
// Labels live in i18n as "srs.<key>.short".
var SRS_GROUPS = [
  { key: "apprentice",  stages: "1,2,3,4" },
  { key: "guru",        stages: "5,6" },
  { key: "master",      stages: "7" },
  { key: "enlightened", stages: "8" },
  { key: "burned",      stages: "9" }
]

function srsBreakdown(counts) {
  var byGroup = counts || {}
  return SRS_GROUPS.map(function(group) {
    return { key: group.key, count: clampInt(byGroup[group.key] || 0, 0, MAX_COUNT) }
  })
}

function totalCount(json) {
  return json && typeof json.total_count === "number" ? clampInt(json.total_count, 0, MAX_COUNT) : 0
}

// ---------- Level progress ----------
// WaniKani levels you up once 90% of the level's (non-hidden) kanji reach
// Guru, i.e. have a passed_at timestamp.
var LEVEL_UP_RATIO = 0.9

function assignmentsBySubject(assignmentsJson) {
  var bySubject = {}
  list(assignmentsJson && assignmentsJson.data, MAX_ASSIGNMENTS).forEach(function(resource) {
    var assignment = dataOf(resource)
    if (typeof assignment.subject_id === "number") bySubject[assignment.subject_id] = assignment
  })
  return bySubject
}

function primaryMeaning(subjectData) {
  var primary = list(subjectData.meanings, MAX_MEANINGS).filter(function(m) { return m && m.primary })[0]
  return primary ? cleanText(primary.meaning, MAX_MEANING_CHARS) : ""
}

// The item types a level has, in lesson order. Kana-only vocabulary counts
// as vocabulary.
var ITEM_TYPES = ["radical", "kanji", "vocabulary"]

function itemType(object) {
  if (object === "kana_vocabulary") return "vocabulary"
  return ITEM_TYPES.indexOf(object) >= 0 ? object : ""
}

// /subjects?levels=L&hidden=false → the level's items without progress:
// [{ id, type, characters, meaning, position }]. They don't change within
// a level, so the service fetches them once per level. A radical that only
// exists as an image has no characters (its meaning stands in).
function parseLevelSubjects(json) {
  var subjects = []
  list(json && json.data, MAX_LEVEL_SUBJECTS).forEach(function(resource) {
    var subject = resource || {}
    var data = dataOf(subject)
    var type = itemType(subject.object)
    if (!type || data.hidden_at || typeof subject.id !== "number") return
    subjects.push({
      id: subject.id,
      type: type,
      characters: cleanText(data.characters, MAX_CHARACTERS_CHARS),
      meaning: primaryMeaning(data),
      position: clampInt(data.lesson_position, 0, MAX_LESSON_POSITION)
    })
  })
  return subjects
}

// The level's items by type, each with its stage from
// /assignments?levels=L: [{ type, items, total, counts: { passed,
// learning, lesson, locked } }] in ITEM_TYPES order, types without items
// left out. Kanji also carry `required` and `remaining`: WaniKani levels
// you up once 90% of them have reached Guru (have a passed_at).
function levelProgress(subjects, assignmentsJson, level) {
  var bySubject = assignmentsBySubject(assignmentsJson)
  var groups = ITEM_TYPES.map(function(type) { return { type: type, items: [] } })
  list(subjects, MAX_LEVEL_SUBJECTS).forEach(function(subject) {
    if (!subject) return
    var group = groups[ITEM_TYPES.indexOf(subject.type)]
    if (!group) return
    var assignment = bySubject[subject.id]
    group.items.push({
      id: subject.id,
      characters: subject.characters,
      meaning: subject.meaning,
      position: subject.position,
      stage: assignment ? clampInt(assignment.srs_stage, 0, BURNED_STAGE) : LOCKED_STAGE,
      passed: !!(assignment && assignment.passed_at)
    })
  })
  groups.forEach(function(group) {
    group.items.sort(function(a, b) { return a.position - b.position })
    group.total = group.items.length
    group.counts = { passed: 0, learning: 0, lesson: 0, locked: 0 }
    group.items.forEach(function(item) { group.counts[itemState(item)]++ })
    if (group.type === "kanji") {
      group.required = Math.ceil(group.total * LEVEL_UP_RATIO)
      group.remaining = Math.max(0, group.required - group.counts.passed)
    }
  })
  return {
    level: clampInt(level, 0, MAX_LEVEL),
    types: groups.filter(function(group) { return group.total > 0 })
  }
}

// ---------- Statistics ----------
// Lessons per day and level pace, from data WaniKani keeps itself, so every
// machine shows the same numbers and nothing is stored on disk. Reviews per
// day are left out: the API no longer returns review records.
var DAY_MS = 24 * HOUR_MS
var STATS_MAX_AGE_MS = 10 * MINUTE_MS    // pace data refetches at most this often
var LESSON_WINDOWS = [7, 30]             // days averaged, ending yesterday
var PACE_LEVELS = 10                     // recent passed levels in the typical duration
var MAX_LEVEL_DURATION = 10 * 365 * DAY_MS  // longer than this is an anomaly, not a pace
var MAX_LEVEL_PROGRESSIONS = 200         // resets can repeat levels
var MAX_PAGES = 20                       // 20 × 500 covers every WaniKani subject
var PAGE_SIZE = 500
var MAX_PAGE_URL_CHARS = 1000

// An item started within the last 30 days was updated in that time too,
// and can't be past Master yet (Enlightened takes about 54 days).
var RECENT_START_STAGES = "1,2,3,4,5,6,7"

// The local midnight `days` days before `dayStart` (calendar days, so DST
// changes don't shift it).
function daysBefore(dayStart, days) {
  var d = new Date(dayStart)
  d.setDate(d.getDate() - days)
  return d.getTime()
}

function recentStartsPath(now) {
  var since = daysBefore(startOfDay(now), LESSON_WINDOWS[LESSON_WINDOWS.length - 1])
  return "/assignments?srs_stages=" + RECENT_START_STAGES + "&updated_after=" + new Date(since).toISOString()
}

// The path of a collection's next page, or null. Only pages of the fixed
// API base are followed.
function nextPagePath(json) {
  var url = json && json.pages ? json.pages.next_url : null
  if (typeof url !== "string" || url.length > MAX_PAGE_URL_CHARS) return null
  if (url.indexOf(API_BASE + "/") !== 0) return null
  var path = url.slice(API_BASE.length)
  return /^\/[A-Za-z0-9_\/?&=,.:%+-]*$/.test(path) ? path : null
}

// Lessons started today, and the average per day over each window in
// LESSON_WINDOWS (full days, ending yesterday). A window that reaches back
// before the account's first level counts only the days since then; null
// when it has no full day yet.
// `assignments`: the resources from recentStartsPath, all pages.
function lessonPace(assignments, now, accountStart) {
  var today = startOfDay(now)
  var starts = []
  list(assignments, MAX_PAGES * PAGE_SIZE).forEach(function(resource) {
    var time = timeOf(dataOf(resource).started_at)
    if (time !== null) starts.push(time)
  })
  function countBetween(from, to) {
    return starts.filter(function(t) { return t >= from && t < to }).length
  }
  var firstDay = typeof accountStart === "number" ? startOfDay(accountStart) : null
  var averages = LESSON_WINDOWS.map(function(days) {
    var from = Math.max(daysBefore(today, days), firstDay === null ? -Infinity : firstDay)
    var fullDays = Math.round((today - from) / DAY_MS)
    return { days: days, perDay: fullDays > 0 ? countBetween(from, today) / fullDays : null }
  })
  return { today: clampInt(countBetween(today, Infinity), 0, MAX_COUNT), averages: averages }
}

// /level_progressions → how long levels take. `typical` is the median of
// the last PACE_LEVELS passed levels (unlock to pass, in ms), so one slow
// month doesn't dominate; null before the first level is passed.
// Abandoned progressions (from a reset) are skipped.
function levelPace(json, currentLevel) {
  var progressions = []
  list(json && json.data, MAX_LEVEL_PROGRESSIONS).forEach(function(resource) {
    var p = dataOf(resource)
    if (p.abandoned_at) return
    var level = clampInt(p.level, 0, MAX_LEVEL)
    var unlocked = timeOf(p.unlocked_at)
    if (!level || unlocked === null) return
    progressions.push({ level: level, unlocked: unlocked, passed: timeOf(p.passed_at) })
  })
  progressions.sort(function(a, b) { return a.level - b.level || a.unlocked - b.unlocked })

  var durations = progressions
    .filter(function(p) { return p.passed !== null && p.passed > p.unlocked })
    .map(function(p) { return p.passed - p.unlocked })
    .filter(function(ms) { return ms <= MAX_LEVEL_DURATION })
    .slice(-PACE_LEVELS)
  var sorted = durations.slice().sort(function(a, b) { return a - b })
  var mid = Math.floor(sorted.length / 2)
  var typical = sorted.length === 0 ? null
    : sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2

  var current = progressions.filter(function(p) { return p.level === currentLevel })
  var currentUnlocked = current.length ? current[current.length - 1].unlocked : null
  var starts = progressions.map(function(p) { return p.unlocked })
  return {
    typical: typical,
    sample: durations.length,
    level: clampInt(currentLevel, 0, MAX_LEVEL),
    currentUnlocked: currentUnlocked,
    accountStart: starts.length ? Math.min.apply(null, starts) : null,
    // Every level reached, in order, for the timeline.
    history: progressions
      .map(function(p) { return { level: p.level, at: p.unlocked } })
      .sort(function(a, b) { return a.at - b.at })
  }
}

// ---------- Projections ----------
// Items (radicals, kanji and vocabulary, hidden ones left out) per level,
// index 0 = level 1. From /subjects in December 2026: fetching it live
// would take about 11 MB in pages over MAX_RESPONSE_CHARS, and WaniKani
// rarely moves items between levels.
var ITEMS_PER_LEVEL = [
  80, 147, 130, 191, 213, 183, 181, 181, 203, 213,
  192, 201, 178, 170, 175, 173, 168, 165, 160, 161,
  154, 177, 163, 185, 167, 170, 145, 173, 163, 154,
  159, 163, 157, 157, 161, 155, 161, 158, 151, 175,
  147, 143, 147, 139, 141, 141, 141, 143, 146, 135,
  123, 141, 145, 153, 120, 130, 133, 118, 115, 111
]

// The shortest a level can take: its radicals, then the kanji they unlock,
// each need about 3.4 days to reach Guru.
var MIN_LEVEL_DAYS = 7
var MAX_LESSONS_PER_DAY = 200

function itemsInLevel(level) {
  return ITEMS_PER_LEVEL[clampInt(level, 1, MAX_LEVEL) - 1]
}

// How long a level takes when lessons are the bottleneck: all its items at
// `perDay`, but never less than MIN_LEVEL_DAYS.
function levelMsAtRate(level, perDay) {
  return Math.max(MIN_LEVEL_DAYS, itemsInLevel(level) / Math.max(0.1, perDay)) * DAY_MS
}

// When `target` is reached if level L takes durationOf(L) ms: what's left
// of the current level, then each level after it. Returns
// { level, ms, at, path: [{ level, at }] } (path: when each level is
// reached), or null without a current level or once the target is reached.
// null as well when a level's duration isn't a sane number, or the path
// would leave the range a Date can hold (an anomalous date from the API).
function projectLevels(pace, target, now, durationOf) {
  if (!pace || !pace.level || !validTime(now)) return null
  var goal = clampInt(target, 1, MAX_LEVEL)
  if (goal <= pace.level) return null
  var elapsed = pace.currentUnlocked === null ? 0 : Math.max(0, now - pace.currentUnlocked)
  var first = durationOf(pace.level)
  if (!(first >= 0) || !validTime(first)) return null
  var at = now + Math.max(0, first - elapsed)
  var path = [{ level: pace.level + 1, at: at }]
  for (var level = pace.level + 1; level < goal; level++) {
    var ms = durationOf(level)
    if (!(ms >= 0) || !validTime(ms)) return null
    at += ms
    if (!validTime(at)) return null
    path.push({ level: level + 1, at: at })
  }
  if (!validTime(at)) return null
  return { level: goal, ms: at - now, at: at, path: path }
}

// At the typical level duration so far; null before a level was passed.
function historyProjection(pace, target, now) {
  if (!pace || pace.typical === null) return null
  return projectLevels(pace, target, now, function() { return pace.typical })
}

// At `perDay` lessons a day. `srsLimited`: some level would go faster
// than WaniKani's review intervals allow, so more lessons wouldn't help
// there.
function rateProjection(pace, target, now, perDay) {
  var projection = projectLevels(pace, target, now, function(level) { return levelMsAtRate(level, perDay) })
  if (!projection) return null
  var limited = false
  for (var level = pace.level; level < projection.level; level++) {
    if (itemsInLevel(level) / perDay < MIN_LEVEL_DAYS) limited = true
  }
  projection.srsLimited = limited
  return projection
}

// The fewest lessons a day that keep every level up to `target` at the
// fastest pace (more only adds reviews), rounded up.
function fastestRate(pace, target) {
  if (!pace || !pace.level) return null
  var most = 0
  for (var level = pace.level; level < clampInt(target, 1, MAX_LEVEL); level++) most = Math.max(most, itemsInLevel(level))
  return most > 0 ? Math.ceil(most / MIN_LEVEL_DAYS) : null
}

// The 7-day average, else the 30-day one, rounded, as the starting point
// for "what if" (at least 1).
function currentRate(lessons) {
  var averages = lessons && lessons.averages ? lessons.averages : []
  for (var i = 0; i < averages.length; i++) {
    if (averages[i].perDay !== null && averages[i].perDay > 0) return clampInt(Math.round(averages[i].perDay), 1, MAX_LESSONS_PER_DAY)
  }
  return 1
}

// ---------- Level timeline ----------
// The time span the timeline shows: from the first level to the end of
// the furthest projection (or now).
// Times a Date can't hold are left out.
function timelineRange(history, paths, now) {
  var times = validTime(now) ? [now] : [0]
  list(history, MAX_LEVEL_PROGRESSIONS).forEach(function(p) { if (p && validTime(p.at)) times.push(p.at) })
  list(paths, 10).forEach(function(path) {
    list(path, MAX_LEVEL).forEach(function(p) { if (p && validTime(p.at)) times.push(p.at) })
  })
  var from = Math.min.apply(null, times)
  var to = Math.max.apply(null, times)
  return { from: from, to: Math.max(to, from + DAY_MS) }
}

var MAX_YEAR_TICKS = 12

// Local midnight on New Year's day of `year` (setFullYear, so years 0–99
// aren't read as 1900–1999), or NaN outside the Date range.
function newYear(year) {
  var d = new Date(0)
  d.setFullYear(year, 0, 1)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

// New Year's days inside the range, every n-th year so there are at most
// `max` labels. Computed directly, never by walking the years: the work
// stays bounded however wide the range is, and a range a Date can't hold
// gives no labels.
function yearTicks(from, to, max) {
  var limit = Math.max(1, Math.min(MAX_YEAR_TICKS, Math.floor(max) || 6))
  if (!validTime(from) || !validTime(to) || to <= from) return []
  var first = new Date(from).getFullYear() + 1
  var last = new Date(to).getFullYear()
  if (!(newYear(last) < to)) last--
  if (last < first) return []
  var every = Math.ceil((last - first + 1) / limit)
  var ticks = []
  for (var i = 0; i < limit; i++) {
    var year = first + i * every
    if (year > last) break
    var t = newYear(year)
    if (validTime(t)) ticks.push(t)
  }
  return ticks
}

// A step line's corners: the level stays flat until the next one is
// reached, then jumps. `start` is where it begins ({ level, at }); the line
// ends flat at `endAt` when that's later than the last step.
function stepPoints(start, steps, endAt) {
  var points = [{ at: start.at, level: start.level }]
  var level = start.level
  list(steps, MAX_LEVEL_PROGRESSIONS).forEach(function(step) {
    points.push({ at: step.at, level: level })
    points.push({ at: step.at, level: step.level })
    level = step.level
  })
  var last = points[points.length - 1]
  if (typeof endAt === "number" && endAt > last.at) points.push({ at: endAt, level: level })
  return points
}

// The level reached by `time` on a list of { level, at } steps (in time
// order), or 0 before the first.
function levelAt(steps, time) {
  var level = 0
  list(steps, MAX_LEVEL_PROGRESSIONS).forEach(function(step) {
    if (step && step.at <= time) level = step.level
  })
  return level
}

// A span rounded to the unit people would say: days under two months,
// months under two years, then years. Whole numbers, for plural forms.
var DAYS_PER_MONTH = 30.44
var DAYS_PER_YEAR = 365.25

function roughDuration(ms) {
  var days = Math.max(1, Math.round(ms / DAY_MS))
  if (days < 60) return { unit: "days", value: days }
  var months = Math.round(days / DAYS_PER_MONTH)
  if (months < 24) return { unit: "months", value: months }
  return { unit: "years", value: Math.round(days / DAYS_PER_YEAR) }
}

// Coarse state for coloring an item tile and its share of a stage bar.
function itemState(item) {
  if (!item || item.stage < 0) return "locked"
  if (item.passed) return "passed"
  if (item.stage === 0) return "lesson"
  return "learning"
}

function stageInfo(stage) {
  if (stage < 0) return message("stage.locked")
  if (stage === 0) return message("stage.lesson")
  if (stage <= 4) return message("stage.apprentice", stage)
  if (stage <= 6) return message("stage.guru", stage - 4)
  if (stage === 7) return message("stage.master")
  if (stage === 8) return message("stage.enlightened")
  return message("stage.burned")
}

// ---------- Settings ----------
// Integer setting clamped to [min, max]; `fallback` when missing or not a number.
function intSetting(value, fallback, min, max) {
  var n = parseInt(value, 10)
  return clampInt(isNaN(n) ? fallback : n, min, max === undefined ? Number.MAX_SAFE_INTEGER : max)
}

// The reminder time as shown in its text field.
function clockText(value) {
  return String(value === undefined || value === null ? DEFAULT_REMINDER_TIME : value).slice(0, 5)
}

// Keys the setSetting IPC call may write: the manifest's settings, except
// apiToken, which only goes through the popup's validated token flow.
var IPC_SETTING_KEYS = [
  "refreshMinutes", "showLessons", "dailyLessonLimit", "hideWhenIdle", "highlightThreshold", "backgroundPattern",
  "reminderEnabled", "reminderTime", "reminderMinReviews", "statsTargetLevel"
]

function ipcSettingAllowed(key) {
  return IPC_SETTING_KEYS.indexOf(key) !== -1
}

// ---------- Daily review reminder ----------

// "19:00" / "7:30" → minutes after midnight, or -1 when unparseable.
function parseClock(text) {
  var match = /^\s*(\d{1,2}):(\d{2})\s*$/.exec(String(text || ""))
  if (!match) return -1
  var hours = parseInt(match[1], 10)
  var minutes = parseInt(match[2], 10)
  if (hours > 23 || minutes > 59) return -1
  return hours * 60 + minutes
}

function pad2(n) {
  return (n < 10 ? "0" : "") + n
}

// Local calendar date, used to remember "already reminded today".
function dateKey(time) {
  var d = new Date(time)
  return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate())
}

// Due once the configured time has passed today and today hasn't been
// handled yet, so a laptop asleep at 19:00 still gets reminded on wake
// (until midnight).
function reminderDue(now, clockMinutes, lastDateKey) {
  if (clockMinutes < 0) return false
  var d = new Date(now)
  if (d.getHours() * 60 + d.getMinutes() < clockMinutes) return false
  return dateKey(now) !== String(lastDateKey || "").trim()
}

// ---------- Placeholders ----------
// Fills %1…%9 in one pass. Unlike chained QString.arg(), text that was
// already inserted is never re-scanned, so a username containing "%1" stays
// literal, and JS replacement patterns like "$&" aren't interpreted.
function fill(template) {
  var args = arguments
  return String(template).replace(/%(\d)/g, function(match, index) {
    var value = args[Number(index)]
    return value === undefined ? match : String(value)
  })
}
