// Unit tests for Model.js. Run with: node --test test/
const test = require("node:test")
const assert = require("node:assert/strict")
const { Model, plain } = require("./load-model")

const NOW = Date.parse("2026-11-15T13:20:00Z")

const summary = {
  object: "report",
  data: {
    lessons: [{ available_at: "2026-11-15T13:00:00Z", subject_ids: [1, 2, 3, 4, 5] }],
    next_reviews_at: "2026-11-15T13:00:00Z",
    reviews: [
      { available_at: "2026-11-15T13:00:00Z", subject_ids: [10, 11, 12] },
      { available_at: "2026-11-15T14:00:00Z", subject_ids: [] },
      { available_at: "2026-11-15T15:00:00Z", subject_ids: [20, 21] },
      { available_at: "2026-11-16T12:00:00Z", subject_ids: [30] }
    ]
  }
}

// ---------- Parsing ----------

test("parseSummary counts what is available now", () => {
  const s = Model.parseSummary(summary, NOW)
  assert.equal(s.reviews, 3)
  assert.equal(s.lessons, 5)
  assert.equal(s.forecastTotal, 3)
  assert.equal(s.forecast.length, 3)
})

test("parseSummary tolerates empty or malformed input", () => {
  for (const bad of [null, {}, { data: "x" }, { data: { reviews: "nope", lessons: 7 } }, { data: { reviews: [null, 5] } }]) {
    const s = Model.parseSummary(bad, NOW)
    assert.equal(s.reviews, 0)
    assert.equal(s.lessons, 0)
    assert.equal(s.nextReviewsAt, null)
  }
})

test("parseSummary bounds collection sizes and timestamps", () => {
  const many = { data: { reviews: Array.from({ length: 500 }, () => ({ available_at: "2026-11-15T13:00:00Z", subject_ids: [1] })), next_reviews_at: "x".repeat(100) } }
  const s = Model.parseSummary(many, NOW)
  assert.equal(s.reviews, 48)          // only the first 48 entries are read
  assert.equal(s.nextReviewsAt, null)  // over-long timestamp rejected
})

test("hourlySlots buckets the forecast into 24 fixed hours", () => {
  const s = Model.parseSummary(summary, NOW)
  const slots = Model.hourlySlots(s.forecast, NOW, 24)
  assert.equal(slots.length, 24)
  assert.equal(slots[0].time, Date.parse("2026-11-15T14:00:00Z"))
  assert.equal(slots[1].count, 2)
  assert.equal(slots[22].count, 1)
})

test("parseUser", () => {
  const u = Model.parseUser({ data: { username: "koichi", level: 12, subscription: { active: true, max_level_granted: 60 } } })
  assert.deepEqual(plain(u), { username: "koichi", level: 12, maxLevel: 60 })
  assert.equal(Model.parseUser({ data: { level: 2, subscription: { max_level_granted: 3 } } }).maxLevel, 3)
  assert.equal(Model.parseUser({ data: { level: 2 } }).maxLevel, 60)
})

test("parseUser clamps and cleans untrusted fields", () => {
  const u = Model.parseUser({ data: { username: "a\u0000b\nc" + "x".repeat(200), level: 9999, subscription: "x" } })
  assert.equal(u.username.startsWith("abc"), true)
  assert.equal(u.username.length, 64)
  assert.equal(u.level, 60)
  assert.equal(Model.parseUser({ data: { level: -3 } }).level, 0)
  assert.equal(Model.parseUser({ data: { level: "NaN" } }).level, 0)
  assert.equal(Model.parseUser({ data: { username: 42 } }).username, "")
})

// ---------- Markup-shaped input ----------
// Model keeps markup as literal text (never interprets or strips it); every
// sink renders Text.PlainText (enforced in contracts.test.js).

const MARKUP = '<img src="https://example.invalid/tracker"><b>x</b>'

test("markup-shaped username and meaning stay literal and bounded", () => {
  assert.equal(Model.parseUser({ data: { username: MARKUP } }).username, MARKUP)
  const subjects = Model.parseLevelSubjects(
    { data: [{ id: 1, object: "kanji", data: { characters: MARKUP, meanings: [{ meaning: MARKUP, primary: true }] } }] })
  assert.equal(subjects[0].characters, MARKUP.slice(0, Model.MAX_CHARACTERS_CHARS))
  assert.equal(subjects[0].meaning, MARKUP)
})

test("fill inserts untrusted text without re-scanning it", () => {
  assert.equal(Model.fill("Connected as %1 (level %2).", "%2 $& <b>", "27"), "Connected as %2 $& <b> (level 27).")
  assert.equal(Model.fill("Level %1 · %2", "27", "%1%1"), "Level 27 · %1%1")
  assert.equal(Model.fill("No placeholder"), "No placeholder")
  assert.equal(Model.fill("%1 and %3", "a"), "a and %3")
})

// ---------- Pill ----------

test("barParts", () => {
  assert.equal(Model.DONE_MARK, "\uf00c")   // the check glyph, not an empty string
  assert.deepEqual(plain(Model.barParts(null, true)), { main: "…", extra: "", done: false })
  assert.deepEqual(plain(Model.barParts({ reviews: 42, lessons: 5 }, true)), { main: "42", extra: "· 5", done: false })
  assert.equal(Model.barParts({ reviews: 42, lessons: 5 }, false).extra, "")
  assert.deepEqual(plain(Model.barParts({ reviews: 0, lessons: 0 }, true)), { main: Model.DONE_MARK, extra: "", done: true })
  assert.deepEqual(plain(Model.barParts({ reviews: 0, lessons: 5 }, true)), { main: Model.DONE_MARK, extra: "· 5", done: true })
  // Localized digits come from the formatter.
  assert.deepEqual(plain(Model.barParts({ reviews: 1234, lessons: 5 }, true, (n) => "#" + n)), { main: "#1234", extra: "· #5", done: false })
})

test("idle follows what the pill shows", () => {
  assert.equal(Model.idle(null, true), false)                         // loading or failed
  assert.equal(Model.idle({ reviews: 3, lessons: 0 }, true), false)
  assert.equal(Model.idle({ reviews: 0, lessons: 0 }, true), true)
  assert.equal(Model.idle({ reviews: 0, lessons: 5 }, true), false)   // "✓ · 5" stays
  assert.equal(Model.idle({ reviews: 0, lessons: 5 }, false), true)   // lessons hidden: bare check
  // Idle exactly when the pill would be the bare check.
  for (const state of [{ reviews: 0, lessons: 0 }, { reviews: 0, lessons: 5 }, { reviews: 2, lessons: 5 }]) {
    for (const showLessons of [true, false]) {
      const parts = Model.barParts(state, showLessons)
      assert.equal(Model.idle(state, showLessons), parts.done && parts.extra === "")
    }
  }
})

// ---------- Time ----------

test("duration splits time for translation", () => {
  assert.equal(Model.duration(null, NOW).kind, "none")
  assert.equal(Model.duration(NOW - 1, NOW).kind, "now")
  assert.deepEqual(plain(Model.duration(NOW + 20 * 60000, NOW)), { kind: "minutes", minutes: 20 })
  assert.deepEqual(plain(Model.duration(NOW + 135 * 60000, NOW)), { kind: "hoursMinutes", hours: 2, minutes: 15 })
  assert.deepEqual(plain(Model.duration(NOW + 120 * 60000, NOW)), { kind: "hours", hours: 2 })
  assert.deepEqual(plain(Model.duration(NOW + 26 * 3600000, NOW)), { kind: "daysHours", days: 1, hours: 2 })
  assert.deepEqual(plain(Model.duration(NOW + 48 * 3600000, NOW)), { kind: "days", days: 2 })
})

test("msUntilNextHour lands just after the hour", () => {
  assert.equal(Model.msUntilNextHour(NOW, 30000), 40 * 60000 + 30000)
})

// ---------- Errors and token ----------

test("errorInfo maps statuses to catalog keys", () => {
  assert.equal(Model.errorInfo(Model.STATUS_OFFLINE).key, "error.offline")
  assert.equal(Model.errorInfo(Model.STATUS_TOO_LARGE).key, "error.tooLarge")
  assert.equal(Model.errorInfo(401).key, "error.token")
  assert.equal(Model.errorInfo(429).key, "error.rateLimited")
  assert.deepEqual(plain(Model.errorInfo(503)), { key: "error.server", arg: "503" })
  assert.deepEqual(plain(Model.errorInfo(404)), { key: "error.generic", arg: "404" })
})

// ---------- Transport ----------

test("curlCommand keeps the token out of argv and redirects off", () => {
  const url = "https://api.wanikani.com/v2/user"
  const args = Model.curlCommand(url)
  assert.deepEqual(plain(args.slice(0, 2)), ["curl", "--disable"])     // --disable only works first
  assert.equal(args[args.indexOf("--proto") + 1], "=https")
  assert.equal(args[args.indexOf("--max-redirs") + 1], "0")
  assert.equal(args.indexOf("--location"), -1)
  assert.equal(args.indexOf("-L"), -1)
  assert.equal(args[args.indexOf("--header") + 1], "@-")
  assert.deepEqual(plain(args.slice(-2)), ["--url", url])
  assert.ok(!args.some(a => /authorization|bearer/i.test(a)), "no credentials in argv")
  assert.equal(Model.authorizationHeader("abc"), "Authorization: Bearer abc\n")
})

test("parseCurlResult fails closed", () => {
  assert.deepEqual(plain(Model.parseCurlResult(0, '{"data":{}}\n200')), { status: 200, json: { data: {} } })
  assert.deepEqual(plain(Model.parseCurlResult(0, '{"error":"x"}\n401')), { status: 401, json: { error: "x" } })
  assert.equal(Model.parseCurlResult(0, "\n302").status, 302)                     // redirect not followed
  assert.equal(Model.parseCurlResult(0, "<html>\n200").status, Model.STATUS_OFFLINE) // 200 without JSON
  assert.equal(Model.parseCurlResult(0, "[1,2]\n200").status, 200)                // arrays are objects
  assert.equal(Model.parseCurlResult(0, '"str"\n200').status, Model.STATUS_OFFLINE)
  assert.equal(Model.parseCurlResult(0, "{}\nabc").status, Model.STATUS_OFFLINE)
  assert.equal(Model.parseCurlResult(0, "{}").status, Model.STATUS_OFFLINE)        // no status line
  assert.equal(Model.parseCurlResult(0, "").status, Model.STATUS_OFFLINE)
  assert.equal(Model.parseCurlResult(28, "").status, Model.STATUS_OFFLINE)         // timeout
  assert.equal(Model.parseCurlResult(7, "").status, Model.STATUS_OFFLINE)          // can't connect
  assert.equal(Model.parseCurlResult(63, "").status, Model.STATUS_TOO_LARGE)       // --max-filesize
  assert.equal(Model.parseCurlResult(0, "x".repeat(Model.MAX_RESPONSE_CHARS + 1) + "\n200").status, Model.STATUS_TOO_LARGE)
})

test("isValidToken accepts exactly one token", () => {
  assert.equal(Model.isValidToken("8f2b1c3a-1234-4abc-9def-0123456789ab"), true)
  assert.equal(Model.isValidToken(" 8f2b1c3a-1234-4abc-9def-0123456789ab"), false)
  assert.equal(Model.isValidToken("8f2b1c3a-1234-4abc-9def-0123456789ab\r\nX-Evil: 1"), false)
  assert.equal(Model.isValidToken(""), false)
  assert.equal(Model.isValidToken(null), false)
  assert.equal(Model.errorInfo(Model.STATUS_BAD_TOKEN).key, "token.format")
  assert.equal(Model.tokenRejected(401), true)
  assert.equal(Model.tokenRejected(Model.STATUS_BAD_TOKEN), true)
  assert.equal(Model.tokenRejected(Model.STATUS_OFFLINE), false)
})

test("tokenProblem", () => {
  assert.equal(Model.tokenProblem("  8f2b1c3a-1234-4abc-9def-0123456789ab \n"), "")
  assert.equal(Model.tokenProblem(""), "token.empty")
  assert.equal(Model.tokenProblem("https://www.wanikani.com"), "token.format")
  assert.equal(Model.tokenProblem("abc123"), "token.format")
})

// ---------- SRS and level ----------

test("srsBreakdown fills missing groups and clamps", () => {
  const b = Model.srsBreakdown({ apprentice: 80, burned: 1200, guru: -5 })
  assert.deepEqual(plain(b.map(g => g.count)), [80, 0, 0, 0, 1200])
  assert.deepEqual(plain(b.map(g => g.key)), ["apprentice", "guru", "master", "enlightened", "burned"])
  assert.equal(Model.totalCount({ total_count: 42 }), 42)
  assert.equal(Model.totalCount({ total_count: 1e12 }), Model.MAX_COUNT)
  assert.equal(Model.totalCount(null), 0)
})

test("parseLevelSubjects keeps radicals, kanji and vocabulary, and skips hidden ones", () => {
  const json = { data: [
    { id: 1, object: "radical", data: { characters: "一", lesson_position: 0, meanings: [{ meaning: "ground", primary: true }] } },
    { id: 2, object: "radical", data: { characters: null, lesson_position: 1, meanings: [{ meaning: "gun", primary: true }] } },
    { id: 3, object: "kanji", data: { characters: "字", lesson_position: 2 } },
    { id: 4, object: "kana_vocabulary", data: { characters: "ぺらぺら", lesson_position: 3 } },
    { id: 5, object: "vocabulary", data: { characters: "文字", lesson_position: 4, hidden_at: "2020-01-01T00:00:00Z" } },
    { id: 6, object: "level_progression", data: {} },
    { id: "7", object: "kanji", data: { characters: "x" } },
    null
  ] }
  const subjects = Model.parseLevelSubjects(json)
  assert.deepEqual(plain(subjects.map(s => [s.id, s.type])), [[1, "radical"], [2, "radical"], [3, "kanji"], [4, "vocabulary"]])
  assert.equal(subjects[1].characters, "")          // an image-only radical
  assert.equal(subjects[1].meaning, "gun")
  assert.deepEqual(plain(Model.parseLevelSubjects(null)), [])
})

test("levelProgress counts each type's stages and applies the 90% Guru rule to kanji", () => {
  const subjects = []
  for (let i = 1; i <= 10; i++) subjects.push({ id: i, type: "kanji", characters: "字" + i, meaning: "m" + i, position: 20 - i })
  subjects.push({ id: 11, type: "radical", characters: "一", meaning: "ground", position: 0 })
  subjects.push({ id: 12, type: "vocabulary", characters: "一つ", meaning: "one thing", position: 30 })
  const assignments = { data: [
    { data: { subject_id: 1, srs_stage: 5, passed_at: "2026-11-01T00:00:00Z" } },
    { data: { subject_id: 2, srs_stage: 4, passed_at: "2026-11-01T00:00:00Z" } },   // dropped back, still passed
    { data: { subject_id: 3, srs_stage: 3, passed_at: null } },
    { data: { subject_id: 4, srs_stage: 0, passed_at: null } },
    { data: { subject_id: 11, srs_stage: 99, passed_at: "2026-10-01T00:00:00Z" } }
  ] }
  const p = Model.levelProgress(subjects, assignments, 12)
  assert.equal(p.level, 12)
  assert.deepEqual(plain(p.types.map(t => t.type)), ["radical", "kanji", "vocabulary"])
  const [radicals, kanji, vocabulary] = p.types
  assert.deepEqual(plain(kanji.counts), { passed: 2, learning: 1, lesson: 1, locked: 6 })
  assert.equal(kanji.total, 10)
  assert.equal(kanji.required, 9)                    // ceil(10 * 0.9)
  assert.equal(kanji.remaining, 7)
  assert.equal(kanji.items[0].characters, "字10")    // sorted by lesson_position
  assert.equal(radicals.items[0].stage, 9)           // clamped
  assert.deepEqual(plain(radicals.counts), { passed: 1, learning: 0, lesson: 0, locked: 0 })
  assert.deepEqual(plain(vocabulary.counts), { passed: 0, learning: 0, lesson: 0, locked: 1 })
  assert.equal(vocabulary.required, undefined)
  const byId = Object.fromEntries(kanji.items.map(it => [it.id, Model.itemState(it)]))
  assert.deepEqual([byId[1], byId[3], byId[4], byId[5]], ["passed", "learning", "lesson", "locked"])
})

test("levelProgress leaves out empty types and caps subjects", () => {
  const p = Model.levelProgress([{ id: 1, type: "kanji", characters: "字", meaning: "", position: 0 }], { data: [] }, 1)
  assert.deepEqual(plain(p.types.map(t => t.type)), ["kanji"])
  const many = Array.from({ length: 2000 }, (_, i) => ({ id: i + 1, type: "vocabulary", characters: "語", meaning: "", position: i }))
  assert.equal(Model.levelProgress(many, null, 5).types[0].total, Model.MAX_LEVEL_SUBJECTS)
  assert.deepEqual(plain(Model.levelProgress(null, null, 5).types), [])
})

test("stageInfo", () => {
  assert.equal(Model.stageInfo(-1).key, "stage.locked")
  assert.deepEqual(plain(Model.stageInfo(3)), { key: "stage.apprentice", arg: "3" })
  assert.deepEqual(plain(Model.stageInfo(6)), { key: "stage.guru", arg: "2" })
  assert.equal(Model.stageInfo(9).key, "stage.burned")
})

// ---------- Reminder ----------

test("intSetting and clockText", () => {
  assert.equal(Model.intSetting("15", 10, 0, 60), 15)
  assert.equal(Model.intSetting("nope", 10, 0, 60), 10)
  assert.equal(Model.intSetting(999, 10, 0, 60), 60)
  assert.equal(Model.intSetting(-4, 1, 1), 1)
  assert.equal(Model.clockText("07:30:00"), "07:30")
  assert.equal(Model.clockText(undefined), Model.DEFAULT_REMINDER_TIME)
})

test("parseClock", () => {
  assert.equal(Model.parseClock("19:00"), 1140)
  assert.equal(Model.parseClock(" 7:30 "), 450)
  assert.equal(Model.parseClock("24:00"), -1)
  assert.equal(Model.parseClock("7pm"), -1)
  assert.equal(Model.parseClock(""), -1)
})

test("reminderDue fires once per day after the configured time", () => {
  const at = (h, m) => new Date(2026, 10, 15, h, m).getTime()
  const seven = Model.parseClock("19:00")
  assert.equal(Model.reminderDue(at(18, 59), seven, ""), false)
  assert.equal(Model.reminderDue(at(19, 0), seven, ""), true)
  assert.equal(Model.reminderDue(at(22, 30), seven, "2026-11-14"), true)   // woke up late
  assert.equal(Model.reminderDue(at(22, 30), seven, "2026-11-15\n"), false) // already done today
  assert.equal(Model.reminderDue(at(22, 30), -1, ""), false)
  assert.equal(Model.dateKey(at(9, 0)), "2026-11-15")
})

// ---------- Daily lesson limit ----------

test("startedTodayPath asks for today's low-stage assignments", () => {
  const midnight = new Date(2026, 10, 15, 0, 0).getTime()
  assert.equal(Model.startOfDay(new Date(2026, 10, 15, 13, 45).getTime()), midnight)
  assert.equal(Model.startedTodayPath(midnight),
    "/assignments?srs_stages=1,2,3,4&updated_after=" + new Date(midnight).toISOString())
})

test("lessonsStartedSince counts lessons finished since the start of the day", () => {
  const midnight = new Date(2026, 10, 15, 0, 0).getTime()
  const at = (h) => new Date(2026, 10, 15, h, 0).toISOString()
  const json = { data: [
    { data: { started_at: at(9) } },
    { data: { started_at: at(14) } },
    { data: { started_at: new Date(midnight - 60000).toISOString() } },   // yesterday, reviewed today
    { data: { started_at: null } },
    { data: { started_at: "x".repeat(100) } },
    null
  ] }
  assert.equal(Model.lessonsStartedSince(json, midnight), 2)
  for (const bad of [null, {}, { data: "x" }]) assert.equal(Model.lessonsStartedSince(bad, midnight), 0)
})

test("limitLessons caps lessons at what is left of today's limit", () => {
  const s = { reviews: 4, lessons: 69, nextReviewsAt: null }
  assert.deepEqual(plain(Model.limitLessons(s, 0, 3)), { ...s, lessonsUnlocked: 69 })   // no limit
  assert.equal(Model.limitLessons(s, 15, 0).lessons, 15)
  assert.equal(Model.limitLessons(s, 15, 12).lessons, 3)
  assert.equal(Model.limitLessons(s, 15, 20).lessons, 0)     // more done in the Lesson Picker
  assert.equal(Model.limitLessons(s, 15, -1).lessons, 15)    // unknown: up to the full limit
  assert.equal(Model.limitLessons({ ...s, lessons: 4 }, 15, 2).lessons, 4)   // fewer unlocked
  assert.equal(Model.limitLessons(s, 15, 20).lessonsUnlocked, 69)
  assert.equal(s.lessons, 69)                                 // input untouched
  assert.equal(Model.limitLessons(null, 15, 0), null)
})

test("a used-up daily limit counts as idle", () => {
  const done = Model.limitLessons({ reviews: 0, lessons: 69 }, 15, 15)
  assert.equal(Model.idle(done, true), true)
  assert.deepEqual(plain(Model.barParts(done, true)), { main: Model.DONE_MARK, extra: "", done: true })
})

// ---------- Statistics ----------

const day = (d, h = 12) => new Date(2026, 10, d, h, 0).getTime()   // November 2026, local time

test("recentStartsPath covers the last 30 days at stages up to Master", () => {
  const now = day(15, 13)
  assert.equal(Model.recentStartsPath(now),
    "/assignments?srs_stages=1,2,3,4,5,6,7&updated_after=" + new Date(2026, 9, 16).toISOString())
})

test("nextPagePath follows only pages of the API base", () => {
  const page = (url) => ({ pages: { next_url: url } })
  assert.equal(Model.nextPagePath(page("https://api.wanikani.com/v2/assignments?page_after_id=80&srs_stages=1,2")), "/assignments?page_after_id=80&srs_stages=1,2")
  assert.equal(Model.nextPagePath(page(null)), null)
  assert.equal(Model.nextPagePath(page("https://evil.example/v2/assignments")), null)
  assert.equal(Model.nextPagePath(page("https://api.wanikani.com/v2evil/x")), null)
  assert.equal(Model.nextPagePath(page("https://api.wanikani.com/v2/a b")), null)
  assert.equal(Model.nextPagePath(page("https://api.wanikani.com/v2/" + "a".repeat(2000))), null)
  assert.equal(Model.nextPagePath({}), null)
})

test("lessonPace counts today and averages full days up to yesterday", () => {
  const now = day(15, 13)
  const started = (t) => ({ data: { started_at: new Date(t).toISOString() } })
  const assignments = [
    started(day(15, 9)), started(day(15, 10)),            // today: 2
    ...Array.from({ length: 14 }, (_, i) => started(day(14 - (i % 7)))),  // 14 in the last 7 days
    ...Array.from({ length: 16 }, () => started(day(1))),                  // 16 more within 30 days
    started(day(14) - 40 * Model.DAY_MS),                  // too old
    { data: { started_at: null } }, null
  ]
  const p = Model.lessonPace(assignments, now, day(1, 0) - 100 * Model.DAY_MS)
  assert.equal(p.today, 2)
  assert.deepEqual(plain(p.averages), [{ days: 7, perDay: 2 }, { days: 30, perDay: 1 }])
})

test("lessonPace averages a new account over its days so far", () => {
  const now = day(15, 13)
  const started = (t) => ({ data: { started_at: new Date(t).toISOString() } })
  const p = Model.lessonPace([started(day(13)), started(day(14)), started(day(14))], now, day(13, 8))
  assert.deepEqual(plain(p.averages), [{ days: 7, perDay: 1.5 }, { days: 30, perDay: 1.5 }])
  assert.equal(Model.lessonPace([], now, day(15, 8)).averages[0].perDay, null)   // started today
  assert.equal(Model.lessonPace(null, now, null).today, 0)
})

test("levelPace takes the median of recent passed levels and skips resets", () => {
  const iso = (t) => new Date(t).toISOString()
  const prog = (level, unlocked, passedDays, extra = {}) => ({ data: {
    level, unlocked_at: iso(unlocked), passed_at: passedDays === null ? null : iso(unlocked + passedDays * Model.DAY_MS), ...extra } })
  const json = { data: [
    prog(1, day(1), 3), prog(2, day(4), 10), prog(3, day(14), 7),
    prog(3, day(2), 1, { abandoned_at: iso(day(3)) }),     // from a reset
    prog(4, day(21), null)
  ] }
  const pace = Model.levelPace(json, 4)
  assert.equal(pace.typical, 7 * Model.DAY_MS)
  assert.equal(pace.sample, 3)
  assert.equal(pace.currentUnlocked, day(21))
  assert.equal(pace.accountStart, day(1))
  assert.equal(Model.levelPace({ data: [prog(1, day(1), 3), prog(2, day(4), 5)] }, 3).typical, 4 * Model.DAY_MS)  // even count
  assert.equal(Model.levelPace(null, 1).typical, null)
})

test("historyProjection adds what's left of this level and a typical level for each after it", () => {
  const pace = { typical: 8 * Model.DAY_MS, sample: 5, level: 10, currentUnlocked: day(10), accountStart: day(1) }
  const p = Model.historyProjection(pace, 13, day(13))               // 3 of 8 days used
  assert.equal(p.ms, (5 + 2 * 8) * Model.DAY_MS)
  assert.equal(p.at, day(13) + p.ms)
  assert.deepEqual(plain(p.path.map(s => s.level)), [11, 12, 13])
  assert.equal(p.path[0].at, day(18))
  assert.equal(Model.historyProjection(pace, 11, day(25)).ms, 0)     // overdue: due now
  assert.equal(Model.historyProjection(pace, 10, day(13)), null)     // already there
  assert.equal(Model.historyProjection({ ...pace, typical: null }, 20, day(13)), null)
  assert.equal(Model.historyProjection(null, 20, day(13)), null)
})

test("rateProjection spreads each level's items over the lessons a day, at least 7 days a level", () => {
  assert.equal(Model.ITEMS_PER_LEVEL.length, 60)
  const pace = { typical: null, sample: 0, level: 28, currentUnlocked: day(2), accountStart: day(1), history: [] }
  const slow = Model.rateProjection(pace, 30, day(2), 7)               // 173 and 163 items
  assert.equal(slow.ms, (173 / 7 + 163 / 7) * Model.DAY_MS)
  assert.equal(slow.srsLimited, false)
  const fast = Model.rateProjection(pace, 30, day(2), 100)
  assert.equal(fast.ms, 2 * Model.MIN_LEVEL_DAYS * Model.DAY_MS)
  assert.equal(fast.srsLimited, true)
  assert.equal(Model.rateProjection(pace, 28, day(2), 7), null)
  assert.equal(Model.fastestRate(pace, 30), Math.ceil(173 / 7))
  assert.equal(Model.fastestRate(null, 30), null)
})

test("currentRate starts the what-if at the recent average", () => {
  assert.equal(Model.currentRate({ averages: [{ days: 7, perDay: 6.9 }, { days: 30, perDay: 4.1 }] }), 7)
  assert.equal(Model.currentRate({ averages: [{ days: 7, perDay: 0 }, { days: 30, perDay: 4.1 }] }), 4)
  assert.equal(Model.currentRate({ averages: [{ days: 7, perDay: null }, { days: 30, perDay: null }] }), 1)
  assert.equal(Model.currentRate(null), 1)
})

test("timeline helpers: range, year ticks and step corners", () => {
  const history = [{ level: 1, at: day(1) }, { level: 2, at: day(5) }]
  const r = Model.timelineRange(history, [[{ level: 3, at: day(20) }]], day(10))
  assert.deepEqual(plain(r), { from: day(1), to: day(20) })
  assert.equal(Model.timelineRange([], [], day(10)).to, day(10) + Model.DAY_MS)
  const ticks = Model.yearTicks(new Date(2022, 7, 15).getTime(), new Date(2035, 11, 1).getTime())
  assert.ok(ticks.length <= 6 && ticks.length >= 4, String(ticks.length))
  assert.equal(new Date(ticks[0]).getFullYear(), 2023)
  assert.deepEqual(plain(Model.stepPoints(history[0], history.slice(1), day(9))),
    [{ at: day(1), level: 1 }, { at: day(5), level: 1 }, { at: day(5), level: 2 }, { at: day(9), level: 2 }])
})

test("levelPace lists the levels reached, in order", () => {
  const iso = (t) => new Date(t).toISOString()
  const json = { data: [
    { data: { level: 2, unlocked_at: iso(day(4)), passed_at: null } },
    { data: { level: 1, unlocked_at: iso(day(1)), passed_at: iso(day(4)) } },
    { data: { level: 2, unlocked_at: iso(day(2)), abandoned_at: iso(day(3)) } }
  ] }
  assert.deepEqual(plain(Model.levelPace(json, 2).history), [{ level: 1, at: day(1) }, { level: 2, at: day(4) }])
})

test("roughDuration picks days, months or years", () => {
  const d = (n) => n * Model.DAY_MS
  assert.deepEqual(plain(Model.roughDuration(d(0.2))), { unit: "days", value: 1 })
  assert.deepEqual(plain(Model.roughDuration(d(59))), { unit: "days", value: 59 })
  assert.deepEqual(plain(Model.roughDuration(d(60))), { unit: "months", value: 2 })
  assert.deepEqual(plain(Model.roughDuration(d(700))), { unit: "months", value: 23 })
  assert.deepEqual(plain(Model.roughDuration(d(3313))), { unit: "years", value: 9 })
})

test("levelAt reads a step line at a given time", () => {
  const steps = [{ level: 28, at: day(2) }, { level: 29, at: day(20) }, { level: 30, at: day(28) }]
  assert.equal(Model.levelAt(steps, day(1)), 0)
  assert.equal(Model.levelAt(steps, day(2)), 28)
  assert.equal(Model.levelAt(steps, day(25)), 29)
  assert.equal(Model.levelAt(steps, day(29)), 30)
  assert.equal(Model.levelAt(null, day(29)), 0)
})

// ---------- Extreme dates (audit: the year-tick loop never ended) ----------

test("yearTicks does bounded work for any range, and none for invalid ones", () => {
  const started = Date.now()
  assert.equal(Model.yearTicks(-Model.MAX_TIME, Model.MAX_TIME).length, 6)
  assert.ok(Model.yearTicks(-Model.MAX_TIME, Model.MAX_TIME, 1000).length <= Model.MAX_YEAR_TICKS)
  for (const [from, to] of [[0, 5e17], [NaN, 1], [0, NaN], [0, Infinity], [-Infinity, 0], [10, 5], [5, 5], ["2026", Date.now()]]) {
    assert.deepEqual(plain(Model.yearTicks(from, to)), [], String([from, to]))
  }
  assert.ok(Date.now() - started < 200, "took " + (Date.now() - started) + " ms")
  // An ordinary range still gets a label every few years.
  const ticks = Model.yearTicks(new Date(2022, 7, 15).getTime(), new Date(2035, 11, 1).getTime())
  assert.deepEqual(plain(ticks.map(t => new Date(t).getFullYear())), [2023, 2026, 2029, 2032, 2035])
  assert.equal(new Date(Model.yearTicks(new Date(50, 5, 1).setFullYear(50), new Date(2000, 0, 2).getTime(), 1)[0]).getFullYear(), 51)
})

test("timelineRange and projections leave out times a Date can't hold", () => {
  const now = Date.UTC(2026, 11, 2)
  const range = Model.timelineRange([{ level: 1, at: 5e17 }, { level: 2, at: NaN }, { level: 3, at: Date.UTC(2026, 0, 1) }],
                                    [[{ level: 4, at: Infinity }, { level: 5, at: Date.UTC(2027, 0, 1) }]], now)
  assert.deepEqual(plain(range), { from: Date.UTC(2026, 0, 1), to: Date.UTC(2027, 0, 1) })
  const pace = { typical: 1e15, sample: 1, level: 2, currentUnlocked: now, accountStart: now, history: [] }
  assert.equal(Model.historyProjection(pace, 60, now), null)          // 58 × 1e15 ms is past the Date range
  assert.equal(Model.historyProjection({ ...pace, typical: NaN }, 60, now), null)
  assert.notEqual(Model.historyProjection({ ...pace, typical: 30 * Model.DAY_MS }, 60, now), null)
})

test("levelPace ignores a level that supposedly took longer than ten years", () => {
  const json = { data: [
    { data: { level: 1, unlocked_at: "2026-01-01T00:00:00Z", passed_at: "+275760-09-13T00:00:00.000Z" } },
    { data: { level: 2, unlocked_at: "2026-02-01T00:00:00Z", passed_at: "2026-02-11T00:00:00Z" } },
    { data: { level: 3, unlocked_at: "2026-02-11T00:00:00Z" } }
  ] }
  const pace = Model.levelPace(json, 3)
  assert.equal(pace.typical, 10 * Model.DAY_MS)
  assert.equal(pace.sample, 1)
})

test("the audit's extreme level history no longer hangs the timeline", () => {
  // Run in a child process: a synchronous endless loop can't be timed out
  // from inside the test runner.
  const { spawnSync } = require("node:child_process")
  const script = `
    const { Model } = require(${JSON.stringify(require.resolve("./load-model"))})
    const json = { data: [
      { data: { level: 1, unlocked_at: "2026-01-01T00:00:00Z", passed_at: "+275760-09-13T00:00:00.000Z" } },
      { data: { level: 2, unlocked_at: "2026-11-01T00:00:00Z" } } ] }
    const pace = Model.levelPace(json, 2), now = Date.now()
    const projection = Model.historyProjection(pace, 60, now)
    const range = Model.timelineRange(pace.history, projection ? [projection.path] : [], now)
    process.stdout.write(JSON.stringify(Model.yearTicks(range.from, range.to).length))`
  const result = spawnSync(process.execPath, ["-e", script], { encoding: "utf8", timeout: 5000 })
  assert.equal(result.signal, null, "timed out: the year-tick loop didn't end")
  assert.equal(result.status, 0, result.stderr)
  assert.ok(Number(result.stdout) <= Model.MAX_YEAR_TICKS)
})
