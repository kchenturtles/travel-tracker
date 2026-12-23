"use strict";
/*
  LOADER
  ------
  Finds your trip list and starts the page. It looks for, in this order:

    1. data/trips.locked.json  a password-locked copy (made with lock.html).
                               If it is there, the page asks for the password.
    2. data/trips.json         the plain trip list.
    3. If the page was opened straight from a folder on your computer, the
       browser will not let it read files by itself, so it asks you to
       choose data/trips.json.
*/
const LOCKED_FILE = "data/trips.locked.json";
const PLAIN_FILE = "data/trips.json";
const REMEMBER_KEY = "two-turtles-password"; // kept only until the tab is closed
let UNLOCKED_WITH = null; // the password that opened the list, so the editor can lock it again

// Reads a JSON file next to the page. Gives null if it is not there, and
// stops with a readable message if it is there but has a typo in it.
async function fetchJson(url) {
  let text;
  try {
    const reply = await fetch(url, { cache: "no-store" });
    if (!reply.ok) return null;
    text = await reply.text();
  } catch (e) {
    return null; // not there, or the browser refused (page opened from a folder)
  }
  try {
    return JSON.parse(text);
  } catch (e) {
    throw new Error(url + " has a typo in it, so it could not be read: " + e.message);
  }
}

// Catches the usual slips in trips.json and says where they are.
function checkTrips(trips) {
  const problem = (where, what) => {
    throw new Error(where + ": " + what);
  };
  if (!trips.places || !trips.years) problem("trips.json", 'it needs "places" and "years".');
  for (const year of trips.years) {
    for (const who of ["him", "me"]) {
      if (!trips.places[year.start[who]]) problem(year.year + " start", `"${year.start[who]}" is not in places.`);
    }
    year.journeys.forEach((journey) => {
      journey.legs.forEach((leg, n) => {
        const where = `${year.year}, "${journey.title}", leg ${n + 1}`;
        for (const end of ["from", "to"]) {
          if (!trips.places[leg[end]]) problem(where, `the place "${leg[end]}" is not in places.`);
        }
        if (!["him", "me", "both"].includes(leg.who))
          problem(where, `who is "${leg.who}", but it must be him, me or both.`);
        if (!["air", "drive", "train"].includes(leg.by))
          problem(where, `by is "${leg.by}", but it must be air, drive or train.`);
        if (leg.date !== null && !/^\d{4}-\d{2}-\d{2}$/.test(leg.date))
          problem(where, `date is "${leg.date}", but it must look like 2026-05-08, or be null.`);
      });
    });
  }
}

// The little box in the middle of the screen that asks for a password or a file.
function showGate({ title, text, mode }) {
  $("#gate").hidden = false;
  $("#gateTitle").textContent = title;
  $("#gateText").textContent = text;
  $("#gatePass").hidden = mode !== "password";
  $("#gateFile").hidden = mode !== "file";
  $("#gateGo").hidden = mode !== "password";
  $("#gateErr").hidden = true;
  if (mode === "password") $("#gatePass").focus();
}
function gateError(message) {
  $("#gateErr").textContent = message;
  $("#gateErr").hidden = false;
}

function askForPassword(lockedFile) {
  return new Promise((done) => {
    const tryPassword = async (password, quiet) => {
      try {
        const trips = await unlockTrips(lockedFile, password);
        UNLOCKED_WITH = password;
        try {
          sessionStorage.setItem(REMEMBER_KEY, password);
        } catch (e) {}
        done(trips);
      } catch (e) {
        if (!quiet) gateError("That password did not open it. Try again.");
      }
    };
    showGate({ title: "This map is locked", text: "Type the password to open it.", mode: "password" });
    $("#gateForm").addEventListener("submit", (event) => {
      event.preventDefault();
      tryPassword($("#gatePass").value, false);
    });
    // If you already typed it in this tab, do not ask again after a reload.
    let remembered = null;
    try {
      remembered = sessionStorage.getItem(REMEMBER_KEY);
    } catch (e) {}
    if (remembered) tryPassword(remembered, true);
  });
}

function askForFile() {
  return new Promise((done) => {
    showGate({
      title: "Choose your trip list",
      text: "You opened this page straight from a folder, so the browser will not let it read the trip list by itself. Choose the file data/trips.json to carry on.",
      mode: "file",
    });
    $("#gateFile").addEventListener("change", async (event) => {
      const file = event.target.files[0];
      if (!file) return;
      try {
        const loaded = JSON.parse(await file.text());
        if (loaded.locked) done(await askForPassword(loaded));
        else done(loaded);
      } catch (e) {
        gateError("That file could not be read as a trip list. " + e.message);
      }
    });
  });
}

async function loadTrips() {
  const locked = await fetchJson(LOCKED_FILE);
  if (locked) return askForPassword(locked);
  const plain = await fetchJson(PLAIN_FILE);
  if (plain) return plain;
  if (location.protocol === "file:") return askForFile();
  showGate({
    title: "No trip list found",
    text: "The page could not find data/trips.json or data/trips.locked.json next to it.",
    mode: "none",
  });
  return new Promise(() => {});
}

function showProblem(error) {
  console.error(error);
  $("#page").hidden = true;
  showGate({ title: "Something in the trip list is not right", text: String(error.message || error), mode: "none" });
}

loadTrips()
  .then((trips) => {
    checkTrips(trips);
    GEO = MAP_OUTLINE; // from js/map-outline.js
    DATA = trips;
    $("#gate").hidden = true;
    $("#page").hidden = false;
    start();
    wireEditor();
  })
  .catch(showProblem);
