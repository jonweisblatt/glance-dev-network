# Family Wall Calendar for a Fire tablet

A touch wall calendar that syncs with Google Calendar and Google Tasks.

- `index.html`: the display. One self-contained file with no build step.
- `apps-script/`: a small Google Apps Script backend. It runs as you and returns your calendars, weather and task lists as JSON.

Open `index.html?demo=1` in any browser to try it with sample data.

## How it fits together

```
Fire tablet (Fully Kiosk / Silk)
   └─ index.html ──fetch──▶ Apps Script web app (runs as your Google account)
                                ├─ CalendarApp   → events from your calendars
                                ├─ Google Tasks  → "Lists" view
                                └─ Open-Meteo    → weather (free, no key)
```

Google blocks sign-in inside kiosk browsers, so the tablet never signs in to Google. The script is deployed as "Anyone" and refuses every request that doesn't carry your secret key.

## 1. Set up the Google side (about 10 minutes)

1. Go to <https://script.google.com> and create a **New project**. Name it "Family Calendar".
2. Paste `apps-script/Code.gs` into `Code.gs`.
3. Show the manifest: **Project Settings** (gear) → tick **Show "appsscript.json"**. Replace its contents with `apps-script/appsscript.json`, then set `timeZone` to your own zone.
4. Edit `CONFIG` at the top of `Code.gs`:
   - `accessKey`: a long random string, for example from <https://www.random.org/strings/>.
   - `familyName`, `latitude`/`longitude`, `temperatureUnit`.
   - `calendars`: leave it empty to show every calendar checked in Google Calendar, or list specific calendar IDs with custom names and colors.
5. Choose the `authorize` function in the toolbar and click **Run**. Approve the permissions (Calendar, Tasks, external requests). Check the log to confirm your calendars appear.
6. Click **Deploy → New deployment → Web app**. Set **Execute as: Me** and **Who has access: Anyone**. Copy the `/exec` URL.

Later code changes need **Deploy → Manage deployments → Edit → Version: New version**. If you skip that, the URL keeps serving the old code.

## 2. Host the page

Pick one:
- **GitHub Pages / Netlify / any static host.** Upload `index.html`. The page holds no secrets; the key lives only in the tablet's URL.
- **On the tablet itself.** Copy `index.html` to the tablet and open it as a local file in Fully Kiosk.

Open the page once with your details:

```
https://<where-you-host-it>/index.html?api=<your /exec URL>&key=<your accessKey>
```

The page remembers both values afterwards.

## 3. Set up the Fire tablet

1. **Keep the screen on:** Settings → Device Options → About → tap *Serial number* 7 times. Then Developer Options → enable **Stay awake** (applies while charging).
2. **Browser:**
   - *Recommended:* **Fully Kiosk Browser**. Enable Settings → Security → *Apps from unknown sources*, then download the APK from fully-kiosk.com. Set the Start URL to the address above and turn on *Keep screen on* and *Launch on boot*. Screen-off scheduling and motion wake need a Fully Plus license.
   - *Simplest:* the Silk browser. Open the URL and bookmark it.
3. Mount the tablet in landscape and plug it in.

## Features

- **Views:** Day (timeline with a "now" line), Week, Month, Agenda (14 days), Lists (Google Tasks; tap an item to check it off).
- **Tiles:** greeting, live clock over a seasonal scene that shows snow or rain when it's falling, a countdown to the next event with "birthday" or "anniversary" in its title, and Up Next.
- Weather for today and the coming days, plus a daily quote.
- Events on several family calendars appear once, with a dot for each calendar.
- A "35m" badge on events starting within the hour.
- Swipe left or right to page. Tap a day to open it; tap an event for its details.
- The display returns to this week after 3 minutes idle and rolls over at midnight. It syncs every 5 minutes and shows the last saved data if Wi-Fi drops.
- Settings: hide or show calendars, Monday week start, 24-hour clock, night dimming (22:00–06:00).
