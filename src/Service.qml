import QtQuick
import Quickshell
import "Model.js" as Model

// The one place Kanibar's account lives. Omarchy builds the bar once per
// monitor, so a bar widget exists once per screen; the shell mounts exactly
// one service per plugin. Everything that must exist once lives here: the
// API client, the token store and token entry flow, the account's data, the
// refresh timers and the daily reminder. Each screen's Panel is a view onto
// this object (bar.shell.serviceFor). That keeps a Disconnect on one screen
// from being undone by a token check pending on another, and keeps several
// monitors from multiplying requests and reminders.
Item {
  id: service

  // Injected by the shell.
  property var shell: null
  // Pushed by the bar widgets: their (shared) shell.json entry without its
  // id. An entry with only defaults is {}, which is valid: a key that is
  // missing means its default.
  property var settings: ({})

  // The bar widgets currently on screen (one per monitor). The service can
  // outlive them: the shell keeps it while the plugin is enabled, even with
  // no widget on the bar. Background work (refreshes, the reminder) only
  // runs while at least one is attached.
  property var attachedWidgets: []
  readonly property bool attached: attachedWidgets.length > 0

  // Pending work follows one rule: its result is used only if the
  // conditions it started under still hold. The client drops results from
  // a previous token; this covers "a widget is still attached". Bumped when
  // the last widget detaches, it invalidates every request started before,
  // before any state update or follow-up request.
  property int attachEpoch: 0
  function stillAttached(epoch) {
    return service.attached && epoch === service.attachEpoch
  }

  function attach(widget) {
    if (service.attachedWidgets.indexOf(widget) === -1) service.attachedWidgets = service.attachedWidgets.concat([widget])
  }

  function detach(widget) {
    service.attachedWidgets = service.attachedWidgets.filter(function(w) { return w !== widget })
    service.setDetailViewer(widget, false)
  }

  // The screens with a Level or Goal tab open (Panel.wantsDetails). Those
  // tabs' requests (details, pace) start only while one is, and once the
  // last one closes, a fetch still running stops: no further pages, and
  // results that arrive anyway are dropped. Bumping detailsEpoch is what
  // invalidates them, the same way attachEpoch does for widgets.
  property var detailViewers: []
  readonly property bool detailsWanted: detailViewers.length > 0
  property int detailsEpoch: 0

  function setDetailViewer(widget, viewing) {
    var others = service.detailViewers.filter(function(w) { return w !== widget })
    service.detailViewers = viewing ? others.concat([widget]) : others
  }

  function stillWanted(epoch, detailsEpoch) {
    return service.stillAttached(epoch) && service.detailsWanted && detailsEpoch === service.detailsEpoch
  }

  onDetailsWantedChanged: if (!detailsWanted) {
    service.detailsEpoch++
    service.detailsLoading = false
    service.statsLoading = false
  }

  function setting(name, fallback) {
    var value = settings ? settings[name] : undefined
    return value === undefined || value === null ? fallback : value
  }

  Localization { id: strings }
  WaniKaniClient { id: apiClient; token: service.apiToken }

  readonly property alias tokenStore: tokenStore
  readonly property alias tokenSession: tokenSession
  readonly property alias reminder: reminder

  // ---------- Settings ----------
  // The token lives only in the keyring (TokenStore).
  readonly property string apiToken: tokenStore.token
  readonly property bool hasToken: apiToken !== ""
  readonly property bool keyringAvailable: tokenStore.available

  // 0 turns background refresh off (popup open and middle-click still refresh).
  readonly property int refreshMinutes: Model.intSetting(setting("refreshMinutes", Model.DEFAULT_REFRESH_MINUTES),
                                                         Model.DEFAULT_REFRESH_MINUTES, 0, Model.MAX_REFRESH_MINUTES)
  readonly property bool autoRefresh: refreshMinutes > 0
  readonly property bool reminderEnabled: setting("reminderEnabled", false) === true
  readonly property string reminderTime: Model.clockText(setting("reminderTime", Model.DEFAULT_REMINDER_TIME))
  readonly property int reminderMinReviews: Model.intSetting(setting("reminderMinReviews", 1), 1, 1)
  readonly property int statsTargetLevel: Model.intSetting(setting("statsTargetLevel", Model.DEFAULT_TARGET_LEVEL),
                                                           Model.DEFAULT_TARGET_LEVEL, 2, Model.MAX_LEVEL)
  // WaniKani's "Maximum Recommended Daily Lessons", entered by hand: the API
  // doesn't expose it. 0 = no limit (show every unlocked lesson).
  readonly property int dailyLessonLimit: Model.intSetting(setting("dailyLessonLimit", 0), 0, 0, Model.MAX_DAILY_LESSON_LIMIT)

  // ---------- State ----------
  // Everything between here and "End of account state" belongs to the
  // active token's account. resetAccount() clears all of it whenever that
  // token changes or is removed (test/contracts.test.js checks it), and
  // WaniKaniClient drops results of requests made with the previous token.
  // Within one account, summary/user are kept on failure so stale numbers
  // stay visible.
  property var summary: null
  property var user: null
  // Lessons started since local midnight, for the daily limit; -1 = unknown.
  // Fetched with the summary only while a limit is set.
  property int lessonsStartedToday: -1
  property string lessonsStartedDay: ""   // Model.dateKey of that count
  property var error: null              // Model message or null
  property bool loading: false
  property real lastUpdated: 0

  // ---------- Details: SRS breakdown + level progress ----------
  // For the Level and Goal tabs: fetched only while one of them is open,
  // at most every DETAILS_MAX_AGE_MS, so the background refresh stays at
  // two requests (three with a daily lesson limit).
  property var srsCounts: null
  property var levelInfo: null
  // The current level's items (Model.parseLevelSubjects), fetched once per
  // level: about 450 KB, unchanged within a level.
  property var levelSubjects: null
  property int levelSubjectsLevel: 0
  property bool detailsLoading: false
  property real detailsUpdated: 0
  property int detailsLevel: 0

  // ---------- Lesson and level pace ----------
  // For the Goal tab, and the day count on the Level tab: fetched only
  // while one of them is open, at most every STATS_MAX_AGE_MS, and kept in
  // memory only.
  property var lessonPace: null          // Model.lessonPace
  property var levelPace: null           // Model.levelPace
  property bool statsLoading: false
  property real statsUpdated: 0
  property int statsLevel: 0
  property var statsError: null          // Model message or null

  // ---------- Token problems ----------
  property bool tokenRejected: false   // last refresh got a 401 or the token is malformed
  property bool tokenMalformed: false  // the stored token isn't a valid API token
  // ---------- End of account state ----------

  // Timed refreshes run only while a widget is attached and has a token.
  readonly property bool backgroundRefresh: attached && hasToken && autoRefresh

  // The summary as the bar and popup show it: `lessons` is what's left of
  // today's limit, `lessonsUnlocked` the full pool.
  readonly property var counts: Model.limitLessons(summary, dailyLessonLimit, lessonsStartedToday)

  readonly property int reviews: counts ? counts.reviews : 0
  readonly property int lessons: counts ? counts.lessons : 0

  // The token file is gone: each screen's Panel returns to its main view.
  signal disconnected()

  // ---------- Data ----------
  // `withDetails`: a Level or Goal tab is open, so also fetch its details.
  function refresh(withDetails) {
    if (!service.attached) return
    if (!service.hasToken) {
      service.error = null
      return
    }
    if (service.loading) return
    service.loading = true
    var epoch = service.attachEpoch
    var paths = ["/summary", "/user"]
    // The day kanibar counts in: local midnight, assumed to be when
    // WaniKani's daily lessons reset too.
    var startedAt = Date.now()
    var dayStart = Model.startOfDay(startedAt)
    if (service.dailyLessonLimit > 0) paths.push(Model.startedTodayPath(dayStart))
    apiClient.getAll(paths, function(results) {
      if (!service.stillAttached(epoch)) return
      var summaryResult = results[0]
      var userResult = results[1]
      var startedResult = results[2]
      if (summaryResult.status === 200) service.summary = Model.parseSummary(summaryResult.json, Date.now())
      if (userResult.status === 200) service.user = Model.parseUser(userResult.json)
      service.updateStartedToday(startedResult, dayStart, startedAt)
      service.tokenMalformed = summaryResult.status === Model.STATUS_BAD_TOKEN
      if (Model.tokenRejected(summaryResult.status) || Model.tokenRejected(userResult.status)) service.tokenRejected = true
      else if (userResult.status === 200) service.tokenRejected = false

      var failed = results.filter(function(r) { return r.status !== 200 })[0]
      service.error = failed ? Model.errorInfo(failed.status) : null
      if (!failed) service.lastUpdated = Date.now()
      service.loading = false
      if (userResult.status === 200 && withDetails) service.refreshDetails(false)
    })
  }

  // A count from an earlier day never carries over: if today's couldn't be
  // fetched, it's unknown rather than yesterday's.
  function updateStartedToday(result, dayStart, now) {
    var day = Model.dateKey(now)
    if (result && result.status === 200) {
      service.lessonsStartedToday = Model.lessonsStartedSince(result.json, dayStart)
      service.lessonsStartedDay = day
    } else if (service.lessonsStartedDay !== day) {
      service.lessonsStartedToday = -1
      service.lessonsStartedDay = ""
    }
  }

  // Every page of a collection, up to Model.MAX_PAGES, then
  // callback(status, resources). Stops when the last widget detaches.
  function getPages(path, epoch, detailsEpoch, callback) {
    var resources = []
    function step(pagePath, page) {
      apiClient.get(pagePath, function(status, json) {
        if (!service.stillWanted(epoch, detailsEpoch)) return
        if (status !== 200) { callback(status, null); return }
        resources = resources.concat(Model.list(json.data, Model.PAGE_SIZE))
        var next = Model.nextPagePath(json)
        if (next && page + 1 < Model.MAX_PAGES) step(next, page + 1)
        else callback(200, resources)
      })
    }
    step(path, 0)
  }

  function refreshStats(force) {
    if (!service.attached || !service.detailsWanted) return
    var level = service.user ? service.user.level : 0
    if (!level || service.statsLoading || !service.hasToken) return
    var fresh = Date.now() - service.statsUpdated < Model.STATS_MAX_AGE_MS
    if (!force && fresh && level === service.statsLevel) return

    service.statsLoading = true
    var epoch = service.attachEpoch
    var detailsEpoch = service.detailsEpoch
    var now = Date.now()
    apiClient.get("/level_progressions", function(status, json) {
      if (!service.stillWanted(epoch, detailsEpoch)) return
      if (status !== 200) return service.statsFailed(status)
      var pace = Model.levelPace(json, level)
      service.getPages(Model.recentStartsPath(now), epoch, detailsEpoch, function(pagesStatus, assignments) {
        if (pagesStatus !== 200) return service.statsFailed(pagesStatus)
        service.levelPace = pace
        service.lessonPace = Model.lessonPace(assignments, now, pace.accountStart)
        service.statsError = null
        service.statsLevel = level
        service.statsUpdated = Date.now()
        service.statsLoading = false
      })
    })
  }

  // Keeps the previous numbers visible.
  function statsFailed(status) {
    service.statsError = Model.errorInfo(status)
    service.statsLoading = false
  }

  function refreshDetails(force) {
    if (!service.attached || !service.detailsWanted) return
    var level = service.user ? service.user.level : 0
    if (!level || service.detailsLoading || !service.hasToken) return
    var fresh = Date.now() - service.detailsUpdated < Model.DETAILS_MAX_AGE_MS
    if (!force && fresh && level === service.detailsLevel) return

    service.detailsLoading = true
    var epoch = service.attachEpoch
    var detailsEpoch = service.detailsEpoch
    var groups = Model.SRS_GROUPS
    var paths = groups.map(function(group) { return "/assignments?srs_stages=" + group.stages })
    paths.push("/assignments?levels=" + level)
    var needSubjects = service.levelSubjects === null || service.levelSubjectsLevel !== level
    if (needSubjects) paths.push("/subjects?hidden=false&levels=" + level)

    apiClient.getAll(paths, function(results) {
      if (!service.stillWanted(epoch, detailsEpoch)) return
      service.detailsLoading = false
      // Keep the previous numbers visible when anything failed.
      if (results.some(function(r) { return r.status !== 200 })) return
      var counts = {}
      groups.forEach(function(group, i) { counts[group.key] = Model.totalCount(results[i].json) })
      var assignments = results[groups.length].json
      var subjects = needSubjects ? Model.parseLevelSubjects(results[groups.length + 1].json) : service.levelSubjects
      service.levelSubjects = subjects
      service.levelSubjectsLevel = level
      service.srsCounts = Model.srsBreakdown(counts)
      service.levelInfo = Model.levelProgress(subjects, assignments, level)
      service.detailsLevel = level
      service.detailsUpdated = Date.now()
    })
  }

  // A new token was saved and is active. Re-entering the active token
  // changes nothing (and resets nothing), so clear these here too.
  function tokenConnected() {
    service.tokenRejected = false
    service.tokenMalformed = false
    service.error = null
    // Details only if a Level or Goal tab is already open somewhere.
    service.refresh(service.detailsWanted)
  }

  // Clears everything that belongs to the active token's account, including
  // in-flight flags: the client drops the results those were waiting for.
  function resetAccount() {
    service.summary = null
    service.user = null
    service.lessonsStartedToday = -1
    service.lessonsStartedDay = ""
    service.error = null
    service.loading = false
    service.lastUpdated = 0
    service.srsCounts = null
    service.levelInfo = null
    service.levelSubjects = null
    service.levelSubjectsLevel = 0
    service.detailsLoading = false
    service.detailsUpdated = 0
    service.detailsLevel = 0
    service.lessonPace = null
    service.levelPace = null
    service.statsLoading = false
    service.statsUpdated = 0
    service.statsLevel = 0
    service.statsError = null
    service.tokenRejected = false
    service.tokenMalformed = false
  }

  function tokenDisconnected() {
    service.resetAccount()
    service.disconnected()
  }

  // A newly set limit needs today's started count.
  onDailyLessonLimitChanged: if (dailyLessonLimit > 0) Qt.callLater(function() { service.refresh(false) })

  onApiTokenChanged: {
    service.resetAccount()
    Qt.callLater(function() { service.refresh(false) })
  }
  onAttachedChanged: {
    if (attached) {
      Qt.callLater(function() { service.refresh(false) })
    } else {
      // Drop everything in flight; its results won't be used.
      service.attachEpoch++
      service.loading = false
      service.detailsLoading = false
      service.statsLoading = false
    }
  }

  TokenStore {
    id: tokenStore
  }

  TokenSession {
    id: tokenSession
    client: apiClient
    store: tokenStore
    onConnected: service.tokenConnected()
    onDisconnected: service.tokenDisconnected()
  }

  Reminder {
    id: reminder
    client: apiClient
    l10n: strings
    active: service.attached && service.reminderEnabled && service.hasToken
    clockMinutes: Model.parseClock(service.reminderTime)
    minReviews: service.reminderMinReviews
    dailyLessonLimit: service.dailyLessonLimit
    lessonsStartedToday: service.lessonsStartedToday
    onSummaryFetched: function(summary) { service.summary = summary }
  }

  // Background refresh (disclosed in the README; refreshMinutes 0 = off).
  Timer {
    interval: Math.max(1, service.refreshMinutes) * Model.MINUTE_MS
    running: service.backgroundRefresh
    repeat: true
    onTriggered: service.refresh(false)
  }

  // New reviews unlock on the hour; refresh just after it.
  Timer {
    running: service.backgroundRefresh
    interval: Model.msUntilNextHour(Date.now())
    onTriggered: {
      service.refresh(false)
      interval = Model.msUntilNextHour(Date.now())
      restart()
    }
  }
}
