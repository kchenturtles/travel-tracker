# Travel tracker

A little website that shows where two turtles have been: a map they
draw as you press play, a timeline of every night, journey cards and
a journey log. Everything on the page is worked out from one file,
`data/trips.json`.

There is nothing to install and nothing to build. It is plain HTML, CSS and
JavaScript, so it works on GitHub Pages, on any other web host, or straight
from this folder.

## What is in the folder

| File | What it is | Change it? |
| --- | --- | --- |
| `data/trips.json` | Every place, journey and leg. **The file you edit.** | Yes, often |
| `css/style.css` | The look. All colours and fonts are in the first block. | Yes, for design |
| `js/settings.js` | Playback speeds, turtle size and colours. | Yes, for design |
| `js/art.js` | The drawings: turtles, heart, plane, car, train. | If you want new drawings |
| `index.html` | The page's skeleton and its headings. | Rarely |
| `js/engine.js` | The workings. | No need |
| `js/loader.js`, `js/lock.js`, `lock.html` | Loading the trip list, and the optional password lock. | No need |
| `js/map-outline.js` | The map's outline. | No |

## Updating trips

Open `data/trips.json` in any text editor. Save, then reload the page.

### Add a leg

Find the journey and add a line to its `legs`:

```json
{"date": "2027-02-14", "from": "SFO", "to": "BOS", "by": "air", "who": "him", "flight": "UA 2356"}
```

- `date` is year-month-day. Use `null` (no quotes) if you do not know it yet;
  the leg is then drawn as a dashed line and left off the timeline.
- `from` and `to` are place codes from the `places` list at the top.
- `by` is `"air"`, `"drive"` or `"train"`.
- `who` is `"him"`, `"me"` or `"both"`.
- `flight` and `note` are optional. For a train or drive, `flight` is the
  label shown instead, such as `"Amtrak"`.

Legs must be in the order they happened. Every line in a list ends with a
comma **except the last one**; a missing or extra comma is the usual reason
the page stops loading. If something is wrong, the page says which journey
and leg to look at.

Two flights on the same day where one lands where the next takes off are
shown as a connection automatically.

### Add a journey

Add a block to the year's `journeys`:

```json
{"title": "Valentine's visit", "legs": [
  {"date": "2027-02-12", "from": "SFO", "to": "BOS", "by": "air", "who": "him"},
  {"date": "2027-02-16", "from": "BOS", "to": "SFO", "by": "air", "who": "him"}
]}
```

### Add a place

Add a line to `places`. `lon` and `lat` are the longitude and latitude (west
and south are negative); you can copy them from any map site.

```json
"SEA": {"name": "Seattle", "lon": -122.31, "lat": 47.45, "color": "#B9E0FF", "side": "left"}
```

- `color` is the place's colour on the timeline.
- `side` is which side of the dot its label sits on: `"left"` or `"right"`.
- `tag` (optional) is the short label, if you do not want the code shown.

The map covers the lower 48 states and Hawaii. A place elsewhere (Alaska,
abroad) would land off the map.

### Add a year

Copy a whole year block in `years` and change:

- `year`, `from` and `to` (the first and last day shown on the timeline),
- `tagline` (the two halves of the big title; the second half is coloured),
- `start` (where each of you wakes up on the first day),
- `journeys`.

Each year gets its own tab.

### Names and the anniversary

- `people` holds the two names.
- `together_since` is the date the anniversaries count from. Remove the line
  to switch the hearts off.

## Changing the look

- **Colours and fonts:** the first block of `css/style.css`. Each line says
  what it colours. Blue, pink and purple each have three shades: the line
  colour, a pale tint, and a dark shade for text.
- **Speed, turtle size, turtle colours:** `js/settings.js`.
- **Drawings:** `js/art.js`.
- **Headings** such as "The journeys": `index.html`.

## This copy is locked

This repository holds only the locked trip list, `data/trips.locked.json`.
The plain `data/trips.json` is kept off GitHub. To update the site: edit
your own `trips.json`, open `lock.html`, make a new locked file with the
same password, and upload it over `data/trips.locked.json`.

## Looking at it on your computer

Double-click `index.html`. Browsers do not let a page opened from a folder
read other files by itself, so it asks you to choose `data/trips.json`. Pick
it and the page opens.

To skip that step, serve the folder instead. If you have Python, run this in
the folder and open http://localhost:8000:

```
python3 -m http.server
```

## Putting it online with GitHub Pages

1. Make a GitHub account and create a new repository.
2. Upload everything in this folder ("Add file", then "Upload files").
3. In the repository, open Settings, then Pages. Under "Build and
   deployment" choose "Deploy from a branch", pick the `main` branch and the
   `/ (root)` folder, and save.
4. After a minute or two the site is at
   `https://YOUR-NAME.github.io/YOUR-REPOSITORY/`.

To update it later, edit or re-upload `data/trips.json` on GitHub.

On a free GitHub account the repository has to be public for Pages to work,
so anyone can read every file in it. That is what the password lock is for.

## Locking it with a password (optional)

Without a lock, anyone with the link can see every trip, including ones still
ahead. To lock it:

1. Double-click `lock.html`. Choose `data/trips.json`, pick a password, and
   save the file it makes as `data/trips.locked.json`.
2. Put the site online **without** `data/trips.json`. Keep the plain file on
   your computer only; it is the one you edit.
3. The page now asks for the password before showing anything. It remembers
   it until the tab is closed.
4. After each change to `trips.json`, make a new locked file and upload it.

What the lock does and does not do:

- The trip list is properly scrambled (AES-256), not just hidden, so the
  locked file is unreadable without the password. It is only as strong as
  the password, so make it long.
- Names, dates, places and flight numbers are all inside the locked file.
  The page's code, the map outline and the drawings stay readable.
- Anyone you give the password to can read everything, and you cannot take
  it back from them except by locking again with a new password.
- If the plain `trips.json` was ever uploaded to a public repository, it
  stays in that repository's history even after you delete it. If that
  happens, start a fresh repository.
- If the page finds both files, it uses the locked one and asks for the
  password, but the plain one would still be readable by anyone who guesses
  its address. Do not upload it.

## Fonts

The page loads its three fonts (Fredoka, Nunito, DM Mono) from Google Fonts,
so they need an internet connection. Offline it falls back to your
computer's own fonts and everything else still works.
