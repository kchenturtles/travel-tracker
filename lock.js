"use strict";
/*
  LOCKING
  -------
  Scrambles the trip list with a password (AES-256, the key made from the
  password with PBKDF2), so a website can hold the trips without anyone
  being able to read them unless they know the password.

  Used by lock.html (to make data/trips.locked.json) and by loader.js
  (to open it again). You should not need to change this file.
*/
const LOCK_ROUNDS = 250000;

const toBase64 = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const fromBase64 = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

async function keyFromPassword(password, salt, rounds) {
  const material = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, [
    "deriveKey",
  ]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: rounds, hash: "SHA-256" },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

// trips: the object from trips.json. Returns the object to save as trips.locked.json.
async function lockTrips(trips, password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await keyFromPassword(password, salt, LOCK_ROUNDS);
  const plain = new TextEncoder().encode(JSON.stringify(trips));
  const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plain);
  // btoa on a big array needs chunks, so build the text piece by piece
  let binary = "";
  for (const b of new Uint8Array(data)) binary += String.fromCharCode(b);
  return { locked: 1, rounds: LOCK_ROUNDS, salt: toBase64(salt), iv: toBase64(iv), data: btoa(binary) };
}

// Returns the trips object, or throws if the password is wrong.
async function unlockTrips(lockedFile, password) {
  const key = await keyFromPassword(password, fromBase64(lockedFile.salt), lockedFile.rounds || LOCK_ROUNDS);
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: fromBase64(lockedFile.iv) },
    key,
    fromBase64(lockedFile.data),
  );
  return JSON.parse(new TextDecoder().decode(plain));
}
