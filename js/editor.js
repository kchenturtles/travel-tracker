"use strict";
/*
  EDITOR
  ------
  The "Edit trips" box: add a leg (to a journey you have, or a new one),
  take a leg out, or add a place, all from the page itself.

  The website is only files, so it cannot save changes by itself. Edits
  show on the map straight away but only last until the tab is closed.
  To keep them, press "Save locked file" and upload what it gives you
  over data/trips.locked.json (or "Save trips.json" for the plain copy).
*/
let editCount = 0;

function openEditor() {
  fillEditor();
  $("#editor").hidden = false;
  $("#edDate").focus();
}
function closeEditor() {
  $("#editor").hidden = true;
}
function edSay(text, bad) {
  const m = $("#edMsg");
  m.textContent = text;
  m.classList.toggle("bad", !!bad);
  m.hidden = !text;
}

const placeOptions = () =>
  Object.entries(DATA.places)
    .sort((a, b) => a[1].name.localeCompare(b[1].name))
    .map(([c, p]) => `<option value="${esc(c)}">${esc(p.name)} (${esc(c)})</option>`)
    .join("");

// The year whose from..to holds this date, if any.
const yearForDate = (date) => DATA.years.find((y) => date && utc(y.from) <= utc(date) && utc(date) <= utc(y.to));

function fillEditor() {
  const jr = $("#edJourney"),
    keep = jr.value;
  jr.innerHTML =
    `<option value="new">+ New journey…</option>` +
    DATA.years
      .map(
        (y, yi) =>
          `<optgroup label="${y.year}">${y.journeys
            .map((j, ji) => `<option value="${yi}:${ji}">${String(ji + 1).padStart(2, "0")} · ${esc(j.title)}</option>`)
            .join("")}</optgroup>`,
      )
      .join("");
  if ([...jr.options].some((o) => o.value === keep)) jr.value = keep;
  $("#edYear").innerHTML = DATA.years.map((y, yi) => `<option value="${yi}">${y.year}</option>`).join("");
  for (const id of ["#edFrom", "#edTo"]) {
    const s = $(id),
      v = s.value;
    s.innerHTML = placeOptions();
    if (v && DATA.places[v]) s.value = v;
  }
  $("#edWho").innerHTML = ["him", "me", "both"]
    .map((w) => `<option value="${w}">${esc(w === "both" ? "Both of us" : DATA.people[w])}</option>`)
    .join("");
  if (!$("#edDate").value) $("#edDate").value = new Date().toISOString().slice(0, 10);
  syncEditor();
  $("#edCount").textContent = editCount
    ? `${editCount} change${editCount > 1 ? "s" : ""} not saved yet. Save before you close the tab.`
    : "No changes yet.";
  $("#edSaveLocked").hidden = !UNLOCKED_WITH;
  $("#edNextNow").textContent = DATA.next_together
    ? `Set to ${DATA.next_together.replace("T", " at ")}.`
    : "Not set, so the countdown uses your planned trips.";
  if (DATA.next_together && !$("#edNext").value)
    $("#edNext").value = DATA.next_together.includes("T") ? DATA.next_together : DATA.next_together + "T00:00";
}

// Shows the new-journey fields or the chosen journey's legs.
function syncEditor() {
  const v = $("#edJourney").value,
    isNew = v === "new",
    noDate = $("#edNoDate").checked;
  $("#edDate").disabled = noDate;
  $("#edNewBits").hidden = !isNew;
  if (isNew && !noDate) {
    const y = yearForDate($("#edDate").value);
    if (y) $("#edYear").value = String(DATA.years.indexOf(y));
  }
  const list = $("#edLegs");
  if (isNew) {
    list.innerHTML = "";
    return;
  }
  const [yi, ji] = v.split(":").map(Number),
    J = DATA.years[yi].journeys[ji];
  list.innerHTML =
    `<div class="eyebrow" style="font-size:11px">Legs in this journey</div>` +
    J.legs
      .map(
        (l, li) =>
          `<div class="ed-leg"><span class="d">${l.date || "tbd"}</span><span>${esc(l.from)} → ${esc(l.to)} · ${esc(l.who === "both" ? "both" : DATA.people[l.who])} · ${esc(l.flight || BYLABEL[l.by])}</span><button type="button" class="tbtn" data-del="${li}" aria-label="Remove this leg">Remove</button></div>`,
      )
      .join("");
  // fill "from" with where the journey left off, a handy default
  const last = J.legs[J.legs.length - 1];
  if (last && !$("#edFrom").dataset.touched) $("#edFrom").value = last.to;
}

// Puts a leg into its journey in date order (legs must be in the order they happened).
function insertLeg(J, leg) {
  if (!leg.date) return J.legs.push(leg);
  let at = J.legs.length;
  while (at > 0 && (!J.legs[at - 1].date || J.legs[at - 1].date > leg.date)) at--;
  J.legs.splice(at, 0, leg);
}

// Checks the whole list, puts it back if something is wrong, and redraws the page.
function commit(undo) {
  try {
    checkTrips(DATA);
  } catch (e) {
    undo();
    edSay(String(e.message || e), true);
    return false;
  }
  editCount++;
  const shown = Y ? Y.year : DATA.years[0].year;
  showYear(shown === "all" || DATA.years.some((y) => y.year === shown) ? shown : DATA.years[0].year);
  fillEditor();
  return true;
}

function addLeg(e) {
  e.preventDefault();
  const noDate = $("#edNoDate").checked,
    date = noDate ? null : $("#edDate").value,
    v = $("#edJourney").value,
    leg = { date, from: $("#edFrom").value, to: $("#edTo").value, by: $("#edBy").value, who: $("#edWho").value };
  const flight = $("#edFlight").value.trim(),
    note = $("#edNote").value.trim();
  if (flight) leg.flight = flight;
  if (note) leg.note = note;
  if (!noDate && !date) return edSay("Pick a date, or tick “Date not known yet”.", true);
  if (leg.from === leg.to) return edSay("From and to are the same place.", true);
  let yi, J, undo;
  if (v === "new") {
    const title = $("#edTitle").value.trim();
    if (!title) return edSay("Give the new journey a name.", true);
    yi = +$("#edYear").value;
    J = { title, legs: [] };
    DATA.years[yi].journeys.push(J);
    undo = () => DATA.years[yi].journeys.pop();
  } else {
    const [a, b] = v.split(":").map(Number);
    yi = a;
    J = DATA.years[a].journeys[b];
    const before = J.legs.slice();
    undo = () => (J.legs = before);
  }
  const Yr = DATA.years[yi];
  if (date && (utc(date) < utc(Yr.from) || utc(date) > utc(Yr.to))) {
    undo();
    return edSay(`${date} is outside ${Yr.year} (${Yr.from} to ${Yr.to}). Pick a journey in the right year.`, true);
  }
  insertLeg(J, leg);
  if (!commit(undo)) return;
  if (v === "new") $("#edJourney").value = `${yi}:${Yr.journeys.length - 1}`;
  $("#edTitle").value = "";
  $("#edFlight").value = "";
  $("#edNote").value = "";
  delete $("#edFrom").dataset.touched;
  $("#edFrom").value = leg.to;
  syncEditor();
  edSay(`Added ${leg.from} → ${leg.to}${date ? " on " + date : ""}.`);
}

function removeLeg(li) {
  const [yi, ji] = $("#edJourney").value.split(":").map(Number),
    js = DATA.years[yi].journeys,
    J = js[ji],
    gone = J.legs[li];
  if (!confirm(`Remove ${gone.from} → ${gone.to}${gone.date ? " on " + gone.date : ""}?`)) return;
  const before = J.legs.slice();
  J.legs.splice(li, 1);
  const emptied = !J.legs.length;
  if (emptied) js.splice(ji, 1); // a journey with no legs left goes too
  const ok = commit(() => {
    J.legs = before;
    if (emptied) js.splice(ji, 0, J);
  });
  if (ok) {
    if (emptied) $("#edJourney").value = "new";
    syncEditor();
    edSay(`Removed ${gone.from} → ${gone.to}.${emptied ? " That was its last leg, so the journey is gone too." : ""}`);
  }
}

function addPlace(e) {
  e.preventDefault();
  const code = $("#pcCode").value.trim().toUpperCase(),
    name = $("#pcName").value.trim(),
    lat = parseFloat($("#pcLat").value),
    lon = parseFloat($("#pcLon").value);
  if (!code || !name) return edSay("A new place needs a short code and a name.", true);
  if (DATA.places[code]) return edSay(`There is already a place called ${code}.`, true);
  if (!(lat >= 18 && lat <= 50 && lon >= -161 && lon <= -66))
    return edSay("Those coordinates are off the map. Latitude is about 18 to 50, longitude about -161 to -66.", true);
  DATA.places[code] = { name, lon, lat, color: $("#pcColor").value, side: $("#pcSide").value };
  if (!commit(() => delete DATA.places[code])) return;
  $("#placeForm").reset();
  edSay(`Added ${name} (${code}). It is now in the From and To lists.`);
}

// The countdown's date. Without one, the countdown uses the planned trips.
function setNext(e) {
  e.preventDefault();
  const v = $("#edNext").value; // "2026-12-31T15:00"
  if (!v) return edSay("Pick a date first.", true);
  const before = DATA.next_together;
  DATA.next_together = v.endsWith("T00:00") ? v.slice(0, 10) : v;
  if (commit(() => (DATA.next_together = before))) edSay("Countdown set.");
}
function clearNext() {
  if (!DATA.next_together) return edSay("The countdown already uses your planned trips.");
  const before = DATA.next_together;
  delete DATA.next_together;
  $("#edNext").value = "";
  if (commit(() => (DATA.next_together = before))) edSay("The countdown uses your planned trips again.");
}

function download(obj, filename) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([JSON.stringify(obj, null, obj.locked ? 0 : 1)], { type: "application/json" }));
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
// A clean copy of the list: no worked-out numbers the page added to places.
const cleanTrips = () =>
  JSON.parse(JSON.stringify(DATA, (k, v) => (k.startsWith("_") ? undefined : v)));

async function saveLocked() {
  edSay("Locking…");
  const locked = await lockTrips(cleanTrips(), UNLOCKED_WITH);
  await unlockTrips(locked, UNLOCKED_WITH); // make sure it opens again before handing it over
  download(locked, "trips.locked.json");
  editCount = 0;
  fillEditor();
  edSay("Saved trips.locked.json. Upload it over data/trips.locked.json so the website has the changes.");
}
function savePlain() {
  download(cleanTrips(), "trips.json");
  edSay("Saved trips.json. Keep it on your computer only; it is not locked.");
}

function wireEditor() {
  $("#editOpen").onclick = openEditor;
  $("#edClose").onclick = closeEditor;
  $("#editor").addEventListener("click", (e) => {
    if (e.target.id === "editor") closeEditor();
  });
  addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !$("#editor").hidden) closeEditor();
  });
  $("#legForm").addEventListener("submit", addLeg);
  $("#placeForm").addEventListener("submit", addPlace);
  $("#nextForm").addEventListener("submit", setNext);
  $("#edNextClear").onclick = clearNext;
  $("#edJourney").addEventListener("change", () => {
    delete $("#edFrom").dataset.touched;
    syncEditor();
  });
  $("#edDate").addEventListener("change", syncEditor);
  $("#edNoDate").addEventListener("change", syncEditor);
  $("#edFrom").addEventListener("change", (e) => (e.target.dataset.touched = "1"));
  $("#edLegs").addEventListener("click", (e) => {
    const b = e.target.closest("[data-del]");
    if (b) removeLeg(+b.dataset.del);
  });
  $("#edSaveLocked").onclick = () => saveLocked().catch((e) => edSay("Could not lock it: " + e.message, true));
  $("#edSavePlain").onclick = savePlain;
  addEventListener("beforeunload", (e) => {
    if (editCount) {
      e.preventDefault();
      e.returnValue = "";
    }
  });
}
