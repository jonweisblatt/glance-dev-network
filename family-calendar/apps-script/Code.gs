/**
 * Family Wall Calendar — Google Apps Script backend.
 *
 * Deploy as a Web App (Execute as: Me, Who has access: Anyone).
 * The tablet page calls it with ?key=<accessKey>; without the right key it returns nothing.
 */
var CONFIG = {
  // Shown in the sidebar and greeting.
  familyName: 'Hartley Family',

  // REQUIRED. Any long random string. The tablet URL must include the same value.
  accessKey: '',

  // Which calendars to show. Leave empty to use every calendar that is checked
  // in your Google Calendar sidebar. Otherwise list them (find the ID under
  // Calendar settings > Integrate calendar). name/color are optional overrides.
  calendars: [
    // { id: 'primary', name: 'Mom', color: '#e8743b' },
    // { id: 'abc123@group.calendar.google.com', name: 'Hockey', color: '#3f9a5e' },
  ],

  // Weather location (decimal degrees) and unit: 'celsius' or 'fahrenheit'.
  latitude: 43.6532,
  longitude: -79.3832,
  temperatureUnit: 'celsius',

  // Events whose title contains one of these words feed the countdown tile.
  countdownKeywords: ['birthday', 'anniversary'],

  // Include Google Tasks lists in the "Lists" view.
  enableTasks: true,
};

// Google's per-event color IDs -> hex.
var EVENT_COLORS = {
  '1': '#7986cb', '2': '#33b679', '3': '#8e24aa', '4': '#e67c73', '5': '#f6bf26', '6': '#f4511e',
  '7': '#039be5', '8': '#616161', '9': '#3f51b5', '10': '#0b8043', '11': '#d50000',
};

var DAY_MS = 24 * 60 * 60 * 1000;

function doGet(e) {
  var p = (e && e.parameter) || {};
  return respond_(p.action || 'data', p);
}

function doPost(e) {
  var body = {};
  try { body = JSON.parse(e.postData.contents); } catch (err) { /* ignore */ }
  return respond_(body.action, body);
}

function respond_(action, p) {
  var out;
  try {
    if (!CONFIG.accessKey) throw new Error('Set CONFIG.accessKey in Code.gs, then redeploy.');
    if (p.key !== CONFIG.accessKey) throw new Error('Wrong or missing access key.');
    var data;
    if (action === 'data') data = getData_(Number(p.start), Number(p.end));
    else if (action === 'lists') data = getLists_();
    else if (action === 'toggleTask') data = toggleTask_(p.listId, p.taskId, p.done === true || p.done === 'true');
    else throw new Error('Unknown action: ' + action);
    out = { ok: true, data: data };
  } catch (err) {
    out = { ok: false, error: String((err && err.message) || err) };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

/** Run this once from the editor to grant permissions. */
function authorize() {
  var d = getData_(Date.now(), Date.now() + 7 * DAY_MS);
  Logger.log('Calendars: ' + d.calendars.map(function (c) { return c.name; }).join(', '));
  Logger.log('Events this week: ' + d.events.length);
  Logger.log('Weather: ' + JSON.stringify(d.weather && d.weather.current));
  if (CONFIG.enableTasks) Logger.log('Task lists: ' + getLists_().length);
}

// ---------------------------------------------------------------- calendars

function getCalendars_() {
  var out = [];
  if (CONFIG.calendars.length) {
    CONFIG.calendars.forEach(function (c) {
      var cal = c.id === 'primary' ? CalendarApp.getDefaultCalendar() : CalendarApp.getCalendarById(c.id);
      if (!cal) return;
      out.push({ cal: cal, id: cal.getId(), name: c.name || cal.getName(), color: c.color || cal.getColor() });
    });
  } else {
    CalendarApp.getAllCalendars().forEach(function (cal) {
      if (cal.isHidden() || !cal.isSelected()) return;
      out.push({ cal: cal, id: cal.getId(), name: cal.getName(), color: cal.getColor() });
    });
  }
  return out;
}

function getData_(startMs, endMs) {
  if (!startMs || !endMs || endMs <= startMs) throw new Error('Bad date range');
  if (endMs - startMs > 120 * DAY_MS) endMs = startMs + 120 * DAY_MS;
  var cals = getCalendars_();
  var start = new Date(startMs), end = new Date(endMs);
  var byKey = {}, events = [];

  cals.forEach(function (c) {
    var list;
    try { list = c.cal.getEvents(start, end); } catch (err) { return; }
    list.forEach(function (ev) {
      try { if (ev.getMyStatus() === CalendarApp.GuestStatus.NO) return; } catch (err) { /* not a guest */ }
      var allDay = ev.isAllDayEvent();
      var s = allDay ? ev.getAllDayStartDate() : ev.getStartTime();
      var e = allDay ? ev.getAllDayEndDate() : ev.getEndTime();
      // Same event shared on several family calendars -> one item with several dots.
      var key = ev.getId() + '|' + s.getTime();
      if (byKey[key]) {
        if (byKey[key].cals.indexOf(c.id) < 0) byKey[key].cals.push(c.id);
        return;
      }
      var item = {
        id: key,
        title: ev.getTitle() || '(No title)',
        start: s.getTime(),
        end: e.getTime(),
        allDay: allDay,
        location: ev.getLocation() || '',
        description: stripHtml_(ev.getDescription() || '').slice(0, 800),
        cals: [c.id],
        color: EVENT_COLORS[ev.getColor()] || null,
      };
      byKey[key] = item;
      events.push(item);
    });
  });

  return {
    generated: Date.now(),
    familyName: CONFIG.familyName,
    calendars: cals.map(function (c) { return { id: c.id, name: c.name, color: c.color }; }),
    events: events,
    weather: getWeather_(),
    countdowns: getCountdowns_(cals),
    tasksEnabled: !!CONFIG.enableTasks,
  };
}

function stripHtml_(s) {
  return s.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
}

function getCountdowns_(cals) {
  var cache = CacheService.getScriptCache();
  var hit = cache.get('countdowns');
  if (hit) return JSON.parse(hit);
  var now = new Date();
  var from = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  var to = new Date(from.getTime() + 370 * DAY_MS);
  var seen = {}, out = [];
  cals.forEach(function (c) {
    CONFIG.countdownKeywords.forEach(function (word) {
      var list;
      try { list = c.cal.getEvents(from, to, { search: word }); } catch (err) { return; }
      list.forEach(function (ev) {
        var title = ev.getTitle() || '';
        if (title.toLowerCase().indexOf(word.toLowerCase()) < 0) return;
        var s = ev.isAllDayEvent() ? ev.getAllDayStartDate() : ev.getStartTime();
        var k = title + '|' + s.getTime();
        if (seen[k]) return;
        seen[k] = true;
        out.push({ title: title, start: s.getTime(), kind: word.toLowerCase() });
      });
    });
  });
  out.sort(function (a, b) { return a.start - b.start; });
  out = out.slice(0, 20);
  cache.put('countdowns', JSON.stringify(out), 3 * 60 * 60);
  return out;
}

// ---------------------------------------------------------------- weather

function getWeather_() {
  var cache = CacheService.getScriptCache();
  var hit = cache.get('weather');
  if (hit) return JSON.parse(hit);
  try {
    var url = 'https://api.open-meteo.com/v1/forecast' +
      '?latitude=' + CONFIG.latitude + '&longitude=' + CONFIG.longitude +
      '&current=temperature_2m,weather_code,is_day' +
      '&daily=weather_code,temperature_2m_max,temperature_2m_min' +
      '&timezone=auto&past_days=7&forecast_days=16&temperature_unit=' + CONFIG.temperatureUnit;
    var res = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
    if (res.getResponseCode() !== 200) return null;
    var j = JSON.parse(res.getContentText());
    var w = {
      current: { temp: Math.round(j.current.temperature_2m), code: j.current.weather_code, isDay: j.current.is_day },
      daily: {},
    };
    j.daily.time.forEach(function (d, i) {
      w.daily[d] = {
        code: j.daily.weather_code[i],
        max: Math.round(j.daily.temperature_2m_max[i]),
        min: Math.round(j.daily.temperature_2m_min[i]),
      };
    });
    cache.put('weather', JSON.stringify(w), 30 * 60);
    return w;
  } catch (err) {
    return null;
  }
}

// ---------------------------------------------------------------- tasks

function getLists_() {
  if (!CONFIG.enableTasks) return [];
  var lists = (Tasks.Tasklists.list({ maxResults: 20 }).items) || [];
  return lists.map(function (l) {
    var items = (Tasks.Tasks.list(l.id, { showCompleted: true, showHidden: true, maxResults: 100 }).items) || [];
    var cutoff = Date.now() - 2 * DAY_MS; // keep recently completed items visible briefly
    items = items.filter(function (t) {
      if (!t.title) return false;
      if (t.status !== 'completed') return true;
      return t.completed && new Date(t.completed).getTime() > cutoff;
    });
    items.sort(function (a, b) { return String(a.position).localeCompare(String(b.position)); });
    return {
      id: l.id,
      title: l.title,
      items: items.map(function (t) {
        return { id: t.id, title: t.title, done: t.status === 'completed', due: t.due ? new Date(t.due).getTime() : null };
      }),
    };
  });
}

function toggleTask_(listId, taskId, done) {
  if (!CONFIG.enableTasks) throw new Error('Tasks disabled');
  var patch = done ? { status: 'completed' } : { status: 'needsAction', completed: null };
  Tasks.Tasks.patch(patch, listId, taskId);
  return { listId: listId, taskId: taskId, done: done };
}
