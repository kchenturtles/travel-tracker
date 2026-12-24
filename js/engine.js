"use strict";
/*
  ENGINE
  ------
  Everything that turns the trip list into the page: working out where each
  of you was every night, drawing the map and the turtles, the timeline, the
  cards, play and zoom. You should not need to change this file to add trips
  (edit data/trips.json) or to change the look (css/style.css, js/settings.js,
  js/art.js). It is split into sections, each starting with a banner comment.

  A few names used throughout:
    DATA  the trip list (trips.json)        GEO  the map outline
    Y     the year being shown, worked out  S    what is on screen now (day, playing...)
    V     the map's zoom and position       "leg" one hop, e.g. SFO to BOS
*/

const $ = (s, el = document) => el.querySelector(s);
const DAY = 864e5,
  NS = "http://www.w3.org/2000/svg";
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = (k) => (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const utc = (s) => {
  const [y, m, d] = s.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
};
const fmt = (ms, o) => new Date(ms).toLocaleDateString("en-US", { timeZone: "UTC", ...o });
const bez = (A, C, B, u) => {
  const v = 1 - u;
  return [v * v * A[0] + 2 * v * u * C[0] + u * u * B[0], v * v * A[1] + 2 * v * u * C[1] + u * u * B[1]];
};
const BYLABEL = { air: "flight", drive: "drive", train: "train" };

let GEO,
  DATA,
  Y = null;
const S = { day: -1, ms: null, playing: false, paused: false, cue: false, playTo: 0, speed: 1, sel: null, auto: false };
const V = { k: 1, tx: 0, ty: 0, fit: 1, cw: 0, ch: 0, preset: "all" };
const openCards = new Set();

const monthsText = (m) => {
  const yv = Math.floor(m / 12),
    mo = m % 12,
    p = [];
  if (yv) p.push(yv + (yv > 1 ? " years" : " year"));
  if (mo || !yv) p.push(mo + (mo === 1 ? " month" : " months"));
  return p.join(", ");
};
const annivLabel = (m) => (m === 0 ? "The day we got together" : monthsText(m) + " together");

/* ---------- projection (Albers USA, same numbers the map outline was drawn with) ---------- */
const RAD = Math.PI / 180,
  P0 = 29.5 * RAD,
  P1 = 45.5 * RAD,
  AN = (Math.sin(P0) + Math.sin(P1)) / 2,
  AC = 1 + Math.sin(P0) * (2 * AN - Math.sin(P0)),
  AR0 = Math.sqrt(AC) / AN;
const rawAlb = (lam, phi) => {
  const r = Math.sqrt(AC - 2 * AN * Math.sin(phi)) / AN;
  return [r * Math.sin(lam * AN), AR0 - r * Math.cos(lam * AN)];
};
const ACTR = rawAlb(-0.6 * RAD, 38.7 * RAD);
function project(lon, lat) {
  const p = lon < -140 ? GEO.hi : GEO.proj,
    [x, y] = rawAlb((lon + 96) * RAD, lat * RAD);
  return [p.tx + p.k * (x - ACTR[0]), p.ty - p.k * (y - ACTR[1])];
}
const XY = (code) => {
  const p = DATA.places[code];
  return p._xy || (p._xy = project(p.lon, p.lat));
};
const tagOf = (code) => DATA.places[code].tag || code;
const nameOf = (code) => DATA.places[code].name;
function milesBetween(a, b) {
  const A = DATA.places[a],
    B = DATA.places[b];
  if (a === b) return 0;
  const h =
    Math.sin(((B.lat - A.lat) * RAD) / 2) ** 2 +
    Math.cos(A.lat * RAD) * Math.cos(B.lat * RAD) * Math.sin(((B.lon - A.lon) * RAD) / 2) ** 2;
  return 2 * 3958.8 * Math.asin(Math.sqrt(h));
}

/* ---------- build one year from the trip list ---------- */
function buildYear(cfg) {
  const y = { cfg, year: cfg.year, label: cfg.all ? "All time" : String(cfg.year), d0: utc(cfg.from) };
  y.N = Math.round((utc(cfg.to) - y.d0) / DAY) + 1;
  const t = new Date();
  y.today = Math.round((Date.UTC(t.getFullYear(), t.getMonth(), t.getDate()) - y.d0) / DAY);
  y.legs = [];
  y.dayLegs = Array.from({ length: y.N }, () => []);
  y.journeys = cfg.journeys.map((j, ji) => {
    const J = { i: ji, title: j.title, note: j.note, legs: [] };
    for (const l of j.legs) {
      const L = { ...l, j: ji, id: y.legs.length, idx: l.date ? Math.round((utc(l.date) - y.d0) / DAY) : null };
      if (L.idx != null && (L.idx < 0 || L.idx >= y.N)) L.idx = null;
      L.planned = L.idx == null || L.idx > y.today;
      y.legs.push(L);
      J.legs.push(L);
      if (L.idx != null) y.dayLegs[L.idx].push(L);
    }
    for (let k = 0; k < J.legs.length - 1; k++) {
      const a = J.legs[k],
        b = J.legs[k + 1];
      if (a.idx != null && a.idx === b.idx && a.to === b.from && a.by === "air" && b.by === "air") {
        a.connTo = true;
        b.connFrom = true;
      }
    }
    const idxs = J.legs.filter((l) => l.idx != null).map((l) => l.idx);
    J.first = idxs.length ? Math.min(...idxs) : null;
    J.last = idxs.length ? Math.max(...idxs) : null;
    const who = new Set(J.legs.map((l) => l.who));
    J.who = who.size === 1 ? [...who][0] : "both";
    return J;
  });
  y.night = { him: [], me: [] };
  for (const p of ["him", "me"]) {
    let loc = cfg.start[p];
    for (let i = 0; i < y.N; i++) {
      for (const l of y.dayLegs[i]) if (l.who === p || l.who === "both") loc = l.to;
      y.night[p].push(loc);
    }
  }
  const lastLeg = Math.max(-1, ...y.legs.filter((l) => l.idx != null).map((l) => l.idx));
  y.known = Math.min(y.N - 1, Math.max(lastLeg, y.today));
  if (y.known < 0) y.known = -1;
  // nights only count as "together" from together_since on (the first night together)
  y.ts = DATA.together_since ? Math.round((utc(DATA.together_since) - y.d0) / DAY) : -Infinity;
  y.tog = y.night.him.map((h, i) => (i <= y.known && i >= y.ts && h === y.night.me[i] ? h : null));
  // miles between where each of us slept, every night (for the graph under the timeline)
  // rounded to the nearest 10, the same number the "On this night" card shows
  y.dist = y.night.him.map((h, i) => Math.round(milesBetween(h, y.night.me[i]) / 10) * 10);
  // arcs: each leg bows to the left of its direction of travel, so there-and-back makes a loop
  const cnt = {};
  for (const l of y.legs) {
    const A = XY(l.from),
      B = XY(l.to),
      dx = B[0] - A[0],
      dy = B[1] - A[1],
      len = Math.hypot(dx, dy) || 1;
    const c = (cnt[l.from + ">" + l.to] = (cnt[l.from + ">" + l.to] || 0) + 1);
    const h = len > 300 ? 0.05 + 0.02 * c : len > 120 ? 0.1 + 0.04 * c : 0.2 + 0.1 * c;
    l.A = A;
    l.B = B;
    l.len = len;
    l.C = [(A[0] + B[0]) / 2 + dy * h, (A[1] + B[1]) / 2 - dx * h];
    l.dur = clamp(
      SETTINGS.travel.baseMs + len * SETTINGS.travel.msPerMapUnit,
      SETTINGS.travel.minMs,
      SETTINGS.travel.maxMs,
    );
  }
  // legs on one day: each of us moves as soon as we are free, so separate trips run side by side
  y.dayMs = y.dayLegs.map((ls) => {
    const ready = { him: 0, me: 0 };
    let end = 0;
    for (const l of ls) {
      const ps = l.who === "both" ? ["him", "me"] : [l.who];
      l.t0 = Math.max(...ps.map((p) => ready[p]));
      l.t1 = l.t0 + l.dur;
      for (const p of ps) ready[p] = l.t1 + 160;
      end = Math.max(end, l.t1);
    }
    return ls.length ? end + 380 : 0;
  });
  y.idleMs = new Array(y.N).fill(0);
  for (let i = 0; i < y.N;) {
    if (y.dayLegs[i].length) {
      i++;
      continue;
    }
    let k = i;
    while (k < y.N && !y.dayLegs[k].length) k++;
    const ms = clamp(SETTINGS.staying.stretchMs / (k - i), SETTINGS.staying.minMsPerDay, SETTINGS.staying.maxMsPerDay);
    const T = SETTINGS.together;
    for (let q = i; q < k; q++)
      y.idleMs[q] = y.tog[q] ? clamp(ms * T.slowerBy, T.minMsPerDay, T.maxMsPerDay) : ms;
    i = k;
  }
  y.anniv = {};
  if (DATA.together_since) {
    const s0 = new Date(utc(DATA.together_since));
    for (let i = 0; i < y.N; i++) {
      const d = new Date(y.d0 + i * DAY);
      if (d.getUTCDate() === s0.getUTCDate()) {
        const m = (d.getUTCFullYear() - s0.getUTCFullYear()) * 12 + d.getUTCMonth() - s0.getUTCMonth();
        if (m >= 0) {
          y.anniv[i] = m;
          if (!y.dayLegs[i].length) y.idleMs[i] = Math.max(y.idleMs[i], SETTINGS.anniversaryPauseMs);
        }
      }
    }
  }
  // auto zoom: runs of travel days that all stay in one corner of the map
  const tdays = [];
  y.dayLegs.forEach((ls, i) => {
    if (ls.length) tdays.push(i);
  });
  const box = (ls) => {
    const b = [1e9, 1e9, -1e9, -1e9];
    for (const l of ls)
      for (let u = 0; u <= 1.001; u += 0.125) {
        const p = bez(l.A, l.C, l.B, u);
        b[0] = Math.min(b[0], p[0]);
        b[1] = Math.min(b[1], p[1]);
        b[2] = Math.max(b[2], p[0]);
        b[3] = Math.max(b[3], p[1]);
      }
    return b;
  };
  const small = (b) =>
    b[2] - b[0] < GEO.W * SETTINGS.autoZoom.maxWidth && b[3] - b[1] < GEO.H * SETTINGS.autoZoom.maxHeight;
  y.zoomBox = new Array(y.N).fill(null);
  for (let a = 0; a < tdays.length;) {
    let legs = [...y.dayLegs[tdays[a]]];
    if (!small(box(legs))) {
      a++;
      continue;
    }
    let b = a;
    while (b + 1 < tdays.length) {
      const more = legs.concat(y.dayLegs[tdays[b + 1]]);
      if (small(box(more))) {
        legs = more;
        b++;
      } else break;
    }
    if (legs.length >= 2) {
      const bb = box(legs),
        cx = (bb[0] + bb[2]) / 2,
        cy = (bb[1] + bb[3]) / 2,
        w = Math.max(bb[2] - bb[0] + 130, 320),
        h = Math.max(bb[3] - bb[1] + 130, 200),
        zb = [cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2];
      for (let i = Math.max(tdays[a] - 2, a > 0 ? tdays[a - 1] + 1 : 0); i <= tdays[b]; i++) y.zoomBox[i] = zb;
    }
    a = b + 1;
  }
  // places on this year's map; a place nobody sleeps at is a connection
  const used = new Set([cfg.start.him, cfg.start.me]);
  y.legs.forEach((l) => {
    used.add(l.from);
    used.add(l.to);
  });
  const slept = new Set([cfg.start.him, cfg.start.me]);
  for (let i = 0; i <= y.known; i++) {
    slept.add(y.night.him[i]);
    slept.add(y.night.me[i]);
  }
  y.legs.filter((l) => l.idx == null).forEach((l) => slept.add(l.to));
  y.places = [...used].map((code) => ({ code, conn: !slept.has(code) }));
  y.stats = computeStats(y);
  return y;
}

function computeStats(y) {
  const n = y.known + 1,
    st = { n, tog: 0, byPlace: {}, him: {}, me: {} };
  for (let i = 0; i < n; i++) {
    const h = y.night.him[i],
      m = y.night.me[i];
    st.him[h] = (st.him[h] || 0) + 1;
    st.me[m] = (st.me[m] || 0) + 1;
    if (y.tog[i] != null) {
      st.tog++;
      st.byPlace[h] = (st.byPlace[h] || 0) + 1;
    }
  }
  // "together" starts at together_since; every other night, before then too, counts as apart
  st.apart = n - st.tog;
  const streak = (pred) => {
    let best = [0, 0],
      s = null;
    for (let i = 0; i <= n; i++) {
      if (i < n && pred(i)) {
        if (s == null) s = i;
      } else {
        if (s != null && i - s > best[1] - best[0]) best = [s, i];
        s = null;
      }
    }
    return best;
  };
  st.longTog = streak((i) => y.tog[i] != null);
  st.longApart = streak((i) => y.tog[i] == null);
  st.flights = { him: 0, me: 0, all: 0 };
  st.miles = { him: 0, me: 0 };
  const routes = {};
  for (const l of y.legs) {
    if (l.by !== "air" || l.idx == null) continue;
    st.flights.all++;
    const mi = milesBetween(l.from, l.to);
    for (const p of l.who === "both" ? ["him", "me"] : [l.who]) {
      st.flights[p]++;
      st.miles[p] += mi;
    }
    const k = [l.from, l.to].sort().join(" ⇄ ");
    routes[k] = (routes[k] || 0) + 1;
  }
  st.topRoute = Object.entries(routes).sort((a, b) => b[1] - a[1])[0] || null;
  return st;
}

/* ---------- static parts for a year ---------- */
const sDate = (i) =>
  fmt(Y.d0 + i * DAY, Y.cfg.all ? { month: "numeric", day: "numeric", year: "2-digit" } : { month: "numeric", day: "numeric" });
const iso = (i) => new Date(Y.d0 + i * DAY).toISOString().slice(0, 10);
const lDate = (i) => fmt(Y.d0 + i * DAY, { month: "short", day: "numeric" });
function flightChip(l) {
  if (l.by === "air")
    return l.flight ? `<span class="fl w-${l.who}">${esc(l.flight)}</span>` : `<span class="fl none">no number</span>`;
  return `<span class="fl by i-${l.who}">${esc(l.flight || BYLABEL[l.by])}</span>`;
}
const arrow = (l) => `<span class="i-${l.who}" style="font-weight:600">${l.by === "air" ? "→" : "⇢"}</span>`;
const route = (l) =>
  `${l.connFrom ? '<span class="conn">↳ </span>' : ""}${esc(tagOf(l.from))} ${arrow(l)} <span class="${l.connTo ? "conn" : ""}">${esc(tagOf(l.to))}</span>`;
const whoLabel = (w) => (w === "both" ? "Both of us" : DATA.people[w]);
const spanOf = (J) =>
  J.first == null ? "Date to come" : J.first === J.last ? sDate(J.first) : `${sDate(J.first)} – ${sDate(J.last)}`;
function mk(tag, attrs, parent) {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  if (parent) parent.appendChild(e);
  return e;
}

function renderYear() {
  const y = Y,
    st = y.stats,
    tg = y.cfg.tagline || ["", ""];
  $("#tagline").innerHTML = `${esc(tg[0])} <em>${esc(tg[1] || "")}</em>`;
  const end = y.d0 + (y.N - 1) * DAY,
    oneYear = fmt(y.d0, { year: "numeric" }) === fmt(end, { year: "numeric" });
  $("#eyebrow").textContent =
    (oneYear
      ? `${fmt(y.d0, { month: "long" })} to ${fmt(end, { month: "long", year: "numeric" })}`
      : `${fmt(y.d0, { month: "long", year: "numeric" })} to ${fmt(end, { month: "long", year: "numeric" })}`) +
    ` · ${DATA.people.him} & ${DATA.people.me}`;
  document
    .querySelectorAll(".tab")
    .forEach((b) => b.setAttribute("aria-selected", String(b.dataset.y === String(y.year))));
  const miles = st.miles.him + st.miles.me,
    r100 = (v) => (Math.round(v / 100) * 100).toLocaleString("en-US");
  $("#tiles").innerHTML = [
    [y.journeys.length, "Journeys", ""],
    [
      st.flights.all,
      "Flights",
      st.flights.all ? `${DATA.people.him} ${st.flights.him} · ${DATA.people.me} ${st.flights.me}` : "",
    ],
    [st.tog, "Nights together", st.n ? `of ${st.n}` : ""],
    [
      miles ? "~" + r100(miles) : "0",
      "Miles flown",
      miles ? `${DATA.people.him} ${r100(st.miles.him)} · ${DATA.people.me} ${r100(st.miles.me)}` : "",
    ],
  ]
    .map(([n, l, s]) => `<div class="tile"><b>${n}</b><span>${l}</span>${s ? `<small>${s}</small>` : ""}</div>`)
    .join("");
  $("#legend").innerHTML =
    `<span>${tIcon("him", 26)}${esc(DATA.people.him)}</span><span>${tIcon("me", 26)}${esc(DATA.people.me)}</span>` +
    [
      ['<line class="s-both" x1="2" y1="5" x2="30" y2="5" stroke-width="3.4" stroke-linecap="round"/>', "Together"],
      [
        '<line x1="2" y1="5" x2="30" y2="5" stroke="currentColor" stroke-width="2.6" stroke-dasharray="1 6" stroke-linecap="round"/>',
        "Drive or train",
      ],
      ['<circle class="pdot" cx="16" cy="5" r="4" style="stroke-width:1.6"/>', "Connection"],
    ]
      .map(([s, l]) => `<span><svg width="32" height="10" aria-hidden="true">${s}</svg>${l}</span>`)
      .join("");
  $("#nmHim").innerHTML = tIcon("him", 30) + `<b>${esc(DATA.people.him)}</b>`;
  $("#nmMe").innerHTML = tIcon("me", 30) + `<b>${esc(DATA.people.me)}</b>`;
  $("#gTrails").innerHTML = "";
  $("#gChev").innerHTML = "";
  $("#gTags").innerHTML = "";
  $("#gPlaces").innerHTML = "";
  for (const l of y.legs) {
    l.el = mk("path", { class: "s-" + l.who, fill: "none", "stroke-linecap": "round" }, $("#gTrails"));
    l.chev = mk(
      "path",
      {
        class: "s-" + l.who,
        fill: "none",
        "stroke-width": 2.2,
        "stroke-linecap": "round",
        "stroke-linejoin": "round",
        d: "M-7 -5 L0 0 L-7 5",
      },
      $("#gChev"),
    );
    const g = mk("g", {}, $("#gTags"));
    const txt = (l.idx != null ? sDate(l.idx) : "date to come") + "  " + (l.flight || BYLABEL[l.by]);
    const w = txt.length * 7.3 + 18;
    mk("rect", { class: "tagbox s-" + l.who, x: -w / 2, y: -12, width: w, height: 24, rx: 12 }, g);
    const te = mk("text", { class: "tagtxt", y: 4.5, "text-anchor": "middle" }, g);
    te.textContent = txt;
    l.tag = g;
  }
  for (const p of y.places) {
    const d = DATA.places[p.code],
      g = mk("g", {}, $("#gPlaces"));
    p.g = g;
    if (p.conn) mk("circle", { class: "pdot", r: 4.5, style: "stroke-width:1.6" }, g);
    else {
      mk("circle", { class: "phalo", r: 10 }, g);
      mk("circle", { class: "pdot", r: 4.5 }, g);
    }
    const side = d.side === "left" ? -1 : 1;
    p.t1 = mk(
      "text",
      { class: "plabel", x: side * 11, y: 4, "text-anchor": side < 0 ? "end" : "start", "font-size": 12.5 },
      g,
    );
    p.t1.textContent = tagOf(p.code);
    p.t2 = mk(
      "text",
      { class: "pname", x: side * 11, y: 19, "text-anchor": side < 0 ? "end" : "start", "font-size": 12 },
      g,
    );
    p.t2.textContent = p.conn ? "connection" : tagOf(p.code) === d.name ? "" : d.name;
  }
  openCards.clear();
  renderTimeline();
  renderStats();
  renderCountdown();
  renderCards();
  renderLog();
  S.sel = null;
  S.ms = null;
  S.playing = false;
  S.paused = false;
  S.cue = false;
  S.day = y.known < 0 ? -1 : clamp(y.today < 0 ? y.known : y.today, 0, y.known);
  $("#scrub").max = Math.max(0, y.N - 1);
  $("#scrub").disabled = y.known < 0;
  $("#play").disabled = y.known < 0;
  $("#play").style.opacity = y.known < 0 ? 0.4 : 1;
  {
    const pk = $("#pick");
    pk.min = iso(0);
    pk.max = iso(Math.max(0, y.known));
    pk.disabled = y.known < 0;
  }
  $("#toToday").hidden = !(y.today >= 0 && y.today <= y.known);
  lastNight = null;
  setPlayUI();
  draw();
}

function renderTimeline() {
  const y = Y,
    N = y.N,
    tw = $("#trHim").clientWidth || 800,
    pct = (i) => ((i / N) * 100).toFixed(3) + "%";
  const lane = (arr, tog) => {
    let o = "",
      s = 0;
    for (let i = 1; i <= N; i++) {
      const a = i <= y.known ? arr[i] : undefined,
        cur = s <= y.known ? arr[s] : null;
      if (i === N || a !== cur || i === y.known + 1) {
        if (cur != null) {
          const d = DATA.places[cur],
            wpx = ((i - s) / N) * tw;
          const txt = tog
            ? ""
            : wpx > d.name.length * 7 + 14
              ? d.name
              : wpx > tagOf(cur).length * 7.6 + 10
                ? tagOf(cur)
                : "";
          o += `<div class="seg${tog ? " b-both" : ""}${s > y.today ? " ahead" : ""}" title="${esc(d.name)}, ${lDate(s)}${i - 1 > s ? " to " + lDate(i - 1) : ""}" style="left:${pct(s)};width:calc(${pct(i - s)} - 1.5px)${tog ? "" : ";background:" + d.color}">${esc(txt)}</div>`;
        }
        s = i;
      }
    }
    return o;
  };
  $("#trHim").innerHTML = lane(y.night.him);
  $("#trMe").innerHTML = lane(y.night.me);
  $("#trTog").innerHTML = lane(y.tog, true);
  renderDist();
  const ticks = (p) =>
    y.legs
      .filter((l) => l.idx != null && (l.who === p || l.who === "both"))
      .map((l) => `<i class="tk b-${l.who}" style="left:${pct(l.idx + 0.5)}"></i>`)
      .join("");
  $("#tkHim").innerHTML = ticks("him");
  $("#tkMe").innerHTML = ticks("me");
  let m = "";
  const d = new Date(y.d0);
  let cur = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
  if (cur < y.d0) cur = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1);
  const narrow = tw / (N / 30.4) < 44;
  while (cur <= y.d0 + (N - 1) * DAY) {
    const i = (cur - y.d0) / DAY;
    // on All time, each January shows its year instead
    const lab =
      y.cfg.all && new Date(cur).getUTCMonth() === 0
        ? (narrow ? "’" + fmt(cur, { year: "2-digit" }) : fmt(cur, { year: "numeric" }))
        : fmt(cur, { month: narrow ? "narrow" : "short" }).toUpperCase();
    m += `<div class="month" style="left:${pct(i)}"><span>${lab}</span></div>`;
    const c = new Date(cur);
    cur = Date.UTC(c.getUTCFullYear(), c.getUTCMonth() + 1, 1);
  }
  for (const i in y.anniv) {
    const a = y.anniv[i];
    m += `<span class="anv" style="left:${pct(+i + 0.5)}">💜${narrow ? "" : `<b>${a === 0 ? "" : a % 12 === 0 ? a / 12 + "y" : a}</b>`}</span>`;
  }
  $("#months").innerHTML = m;
  const tl = $("#todayline");
  tl.hidden = !(y.today >= 0 && y.today < N);
  tl.style.left = pct(y.today + 0.5);
  const used = new Set();
  for (let i = 0; i <= y.known; i++) {
    used.add(y.night.him[i]);
    used.add(y.night.me[i]);
  }
  $("#tlNote").innerHTML =
    y.known < 0
      ? `<span>${y.label} hasn’t started yet.</span>`
      : [...used]
          .map((c) => `<span><i class="sw" style="background:${DATA.places[c].color}"></i>${esc(nameOf(c))}</span>`)
          .join("") +
        `<span><i class="sw b-both"></i>Together</span>` +
        (y.today >= 0 && y.today < N
          ? `<span><i style="width:12px;border-top:1px dashed var(--mute);display:inline-block"></i>Today</span>`
          : "");
}

/* ---------- miles-apart graph (its own card, under the map) ---------- */
const miText = (d) => d.toLocaleString("en-US") + " mi";
const miShort = (d) => (d >= 1000 ? +(d / 1000).toFixed(1) + "k" : String(d)); // for phones
// a round number just above the farthest we were apart, for the top of the graph
function niceTop(v) {
  if (v <= 0) return 100;
  const p = Math.pow(10, Math.floor(Math.log10(v))),
    f = v / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 3 ? 3 : f <= 5 ? 5 : 10) * p;
}
function renderDist() {
  const y = Y,
    N = y.N,
    K = y.known,
    el = $("#trDist"),
    pct = (i) => ((i / N) * 100).toFixed(3) + "%";
  y.distTop = null;
  if (K < 0) {
    el.innerHTML = "";
    $("#distMonths").innerHTML = "";
    $("#distSum").textContent = "";
    return;
  }
  const known = y.dist.slice(0, K + 1),
    far = Math.max(0, ...known),
    top = niceTop(far);
  y.distTop = top;
  // summary: farthest night, and the average on nights apart
  // "apart" means the same nights the Together & apart card counts: every night not together
  const apartMiles = known.filter((d, i) => y.tog[i] == null),
    avg = apartMiles.length ? Math.round(apartMiles.reduce((a, b) => a + b, 0) / apartMiles.length / 10) * 10 : 0;
  $("#distSum").innerHTML = far
    ? `<span>Farthest <b>${miText(far)}</b> · ${lDate(known.indexOf(far))}</span><span><b>${y.stats.apart}</b> nights apart, <b>${miText(avg)}</b> on average</span>`
    : y.stats.apart
      ? `<span><b>${y.stats.apart}</b> nights apart, always in the same city</span>`
      : `<span>Never apart so far 💜</span>`;
  const Yv = (d) => (100 - (d / top) * 100).toFixed(2);
  // a step line: each night is flat across its own day
  const steps = (a, b) => {
    let line = "";
    for (let i = a; i <= b; i++) line += `${i === a ? "M" : "L"}${i} ${Yv(y.dist[i])}H${i + 1}`;
    return { line, area: `M${a} 100${line.replace(/^M/, "L")}V100Z` };
  };
  const cut = clamp(y.today, -1, K),
    past = cut >= 0 ? steps(0, cut) : null,
    ahead = cut < K ? steps(cut + 1, K) : null,
    path = (p, cls) =>
      p
        ? `<path class="da${cls}" d="${p.area}"/><path class="dl${cls}" d="${p.line}" vector-effect="non-scaling-stroke"/>`
        : "";
  // month lines and labels, same as the timeline
  let lines = "",
    labs = "";
  const d0 = new Date(y.d0),
    narrow = (el.clientWidth || 800) / (N / 30.4) < 44;
  let cur = Date.UTC(d0.getUTCFullYear(), d0.getUTCMonth(), 1);
  if (cur < y.d0) cur = Date.UTC(d0.getUTCFullYear(), d0.getUTCMonth() + 1, 1);
  while (cur <= y.d0 + (N - 1) * DAY) {
    const i = (cur - y.d0) / DAY,
      jan = new Date(cur).getUTCMonth() === 0,
      lab =
        y.cfg.all && jan
          ? narrow
            ? "’" + fmt(cur, { year: "2-digit" })
            : fmt(cur, { year: "numeric" })
          : fmt(cur, { month: narrow ? "narrow" : "short" }).toUpperCase();
    lines += `<span class="dist-mline" style="left:${pct(i)}"></span>`;
    labs += `<span style="left:${pct(i)}">${lab}</span>`;
    const c = new Date(cur);
    cur = Date.UTC(c.getUTCFullYear(), c.getUTCMonth() + 1, 1);
  }
  $("#distMonths").innerHTML = labs;
  el.innerHTML =
    lines +
    `<span class="dist-grid" style="top:0"></span><span class="dist-grid" style="top:50%"></span>` +
    `<span class="dist-axis" style="top:0"><b>${miText(top)}</b><i>${miShort(top)}</i></span><span class="dist-axis" style="top:50%"><b>${miText(top / 2)}</b><i>${miShort(top / 2)}</i></span>` +
    `<svg viewBox="0 0 ${N} 100" preserveAspectRatio="none" aria-hidden="true">${path(past, "")}${path(ahead, " ahead")}` +
    `<line class="dbase" x1="0" y1="100" x2="${N}" y2="100" vector-effect="non-scaling-stroke"/></svg>` +
    `<i class="dist-veil" id="distVeil" hidden></i><i class="dist-cur" id="distCur" hidden></i><i class="dist-dot" id="distDot" hidden></i><span class="dist-tip" id="distTip" hidden></span>`;
  invalidate(); // puts the cursor back after a redraw
}
// what the graph says about one night, in words
function distWords(i) {
  const d = Y.dist[i];
  return `${lDate(i)} · ${Y.tog[i] != null ? "together" : d === 0 ? "same city" : miText(d) + " apart"}`;
}
// called from draw(): moves the graph's cursor and dot to the night on screen
function placeDistDot(xPct) {
  const dot = $("#distDot");
  if (!dot) return;
  const off = S.day < 0 || Y.distTop == null;
  dot.hidden = $("#distCur").hidden = off;
  $("#distVeil").hidden = off || !S.playing;
  if (off) return;
  dot.style.left = $("#distCur").style.left = $("#distVeil").style.left = xPct + "%";
  dot.style.top = (100 - (Y.dist[S.day] / Y.distTop) * 100).toFixed(2) + "%";
}
const distDayAt = (e) => {
  const r = $("#trDist").getBoundingClientRect();
  return clamp((e.clientX - r.left) / r.width, 0, 0.9999);
};
function showDistTip(e) {
  const tip = $("#distTip");
  if (!tip || Y.known < 0) return;
  const f = distDayAt(e),
    i = Math.floor(f * Y.N);
  if (i > Y.known) {
    tip.hidden = true;
    return;
  }
  tip.hidden = false;
  tip.textContent = distWords(i);
  tip.style.left = (f * 100).toFixed(2) + "%";
  // keep the tip inside the graph at both ends
  tip.style.transform = `translateX(${f < 0.12 ? "0" : f > 0.88 ? "-100%" : "-50%"})`;
}
// click or drag on the graph to pick a night, hover to read it
function wireDist() {
  const el = $("#trDist");
  let drag = false;
  const go = (e) => goDay(Math.floor(distDayAt(e) * Y.N));
  el.addEventListener("pointerdown", (e) => {
    if (Y.known < 0) return;
    e.preventDefault();
    el.setPointerCapture(e.pointerId);
    drag = true;
    go(e);
  });
  el.addEventListener("pointermove", (e) => {
    if (drag) go(e);
    showDistTip(e);
  });
  const up = () => (drag = false);
  el.addEventListener("pointerup", up);
  el.addEventListener("pointercancel", up);
  el.addEventListener("pointerleave", () => {
    const tip = $("#distTip");
    if (tip) tip.hidden = true;
  });
}

/* ---------- countdown to the next night together ---------- */
// Uses DATA.next_together ("2026-12-31" or "2026-12-31T15:00", local time) when it is
// still ahead; otherwise the first planned night together in the trip list.
let countdownT = 0;
function nextTogether() {
  const now = Date.now();
  if (DATA.next_together) {
    const [d, t] = DATA.next_together.split("T"),
      [Y4, M, D] = d.split("-").map(Number),
      [h, m] = (t || "0:0").split(":").map(Number),
      at = new Date(Y4, M - 1, D, h, m).getTime();
    if (at > now) return { at, set: true, timed: !!t };
  }
  // look through every year at once
  const y = DATA.years.length > 1 ? buildYear(allTimeCfg()) : buildYear(DATA.years[0]);
  const t = y.today;
  if (t >= 0 && t < y.N && y.tog[t] != null) return { now: true, where: y.tog[t] };
  for (let i = Math.max(t + 1, 0); i <= y.known; i++)
    if (y.tog[i] != null) {
      const d = new Date(y.d0 + i * DAY);
      return { at: new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()).getTime(), where: y.tog[i] };
    }
  return null;
}
function renderCountdown() {
  const el = $("#countdown");
  if (!el) return;
  const n = nextTogether();
  clearInterval(countdownT);
  if (!n) {
    el.innerHTML = `<span class="eyebrow">Next time together</span><div class="fine">Nothing planned yet. Add the trip, or set a date in <b>✎ Edit trips</b>.</div>`;
    return;
  }
  if (n.now) {
    el.innerHTML = `<span class="eyebrow">Next time together</span><div class="count-now">Together right now 💜</div><div class="fine">In ${esc(nameOf(n.where))}</div>`;
    return;
  }
  const when = new Date(n.at).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" }),
    time = n.timed ? " · " + new Date(n.at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }) : "";
  el.innerHTML = `<span class="eyebrow">Next time together</span>
    <div class="count-clock" id="countClock"></div>
    <div class="fine"><b>${when}</b>${time}${n.where ? " · " + esc(nameOf(n.where)) : ""}<br>${n.set ? "The date you set" : "From your planned trips"}</div>`;
  const unit = (v, w) => `<span><b>${v}</b>${w}</span>`;
  const tick = () => {
    const left = Math.max(0, n.at - Date.now());
    if (!left) return renderCountdown(); // the moment came: work out the next one
    const s = Math.floor(left / 1000);
    $("#countClock").innerHTML =
      unit(Math.floor(s / 86400), "days") +
      unit(Math.floor((s % 86400) / 3600), "hrs") +
      unit(Math.floor((s % 3600) / 60), "min") +
      unit(String(s % 60).padStart(2, "0"), "sec");
  };
  tick();
  countdownT = setInterval(tick, 1000);
}

function sinceHTML() {
  if (!DATA.together_since) return "";
  const s0 = new Date(utc(DATA.together_since)),
    t = new Date(),
    now = Date.UTC(t.getFullYear(), t.getMonth(), t.getDate());
  const sd = fmt(s0.getTime(), { month: "long", day: "numeric", year: "numeric" });
  if (now < s0.getTime()) return `<div class="since w-both"><span>💜</span><div>Together from <b>${sd}</b></div></div>`;
  const n = new Date(now);
  let m = (n.getUTCFullYear() - s0.getUTCFullYear()) * 12 + n.getUTCMonth() - s0.getUTCMonth();
  if (n.getUTCDate() < s0.getUTCDate()) m--;
  const at = (k) => Date.UTC(s0.getUTCFullYear(), s0.getUTCMonth() + k, s0.getUTCDate()),
    days = Math.round((now - at(m)) / DAY),
    dt = days + (days === 1 ? " day" : " days");
  return `<div class="since w-both"><span>💜</span><div><b>${m ? monthsText(m) + (days ? ", " + dt : "") : dt}</b> together<small>Since ${sd} · ${monthsText(m + 1)} on ${fmt(at(m + 1), { month: "short", day: "numeric" })}</small></div></div>`;
}
function renderStats() {
  const y = Y,
    st = y.stats,
    el = $("#stats");
  if (!st.n) {
    el.innerHTML = `<div class="eyebrow">Together &amp; apart</div><div class="fine">Nothing to count for ${y.label} yet. It starts with both of you in <b>${esc(nameOf(y.cfg.start.him))}</b>${y.cfg.start.him === y.cfg.start.me ? ", together" : ""}.</div>${sinceHTML()}`;
    return;
  }
  const mx = Math.max(1, ...Object.values(st.byPlace));
  const bars = Object.entries(st.byPlace)
    .sort((a, b) => b[1] - a[1])
    .map(
      ([c, n]) =>
        `<div class="bar-row"><span>${esc(nameOf(c))}</span><div class="bar"><i style="width:${((n / mx) * 82).toFixed(1)}%;background:${DATA.places[c].color}"></i><em>${n}</em></div></div>`,
    )
    .join("");
  const stack = (p) => {
    const e = Object.entries(st[p]).sort((a, b) => b[1] - a[1]);
    return `<div class="who-row">${tIcon(p, 28)}<b>${DATA.people[p]}</b></div><div class="stack">${e.map(([c, n]) => `<i style="width:${((n / st.n) * 100).toFixed(2)}%;background:${DATA.places[c].color}" title="${esc(nameOf(c))}: ${n}"></i>`).join("")}</div><div class="stack-legend">${e.map(([c, n]) => `<span><b>${n}</b> ${esc(nameOf(c))}</span>`).join("")}</div>`;
  };
  const run = ([a, b]) => (b > a ? `<b>${b - a} nights</b>, ${lDate(a)} to ${lDate(b - 1)}` : "none");
  el.innerHTML = `<div class="eyebrow">Together &amp; apart</div>
    <div class="big3"><div><b style="color:var(--tog-ink)">${st.tog}</b><span>Together</span></div><div><b>${st.apart}</b><span>Apart</span></div><div><b>${Math.round((st.tog / st.n) * 100)}%</b><span>Of the nights</span></div></div>
    ${bars ? `<div class="eyebrow" style="font-size:11px;margin-top:4px">Where we were together</div>${bars}` : ""}
    <div class="fine">Longest together: ${run(st.longTog)}.<br>Longest apart: ${run(st.longApart)}.${st.topRoute ? `<br>Most-flown route: <b>${esc(st.topRoute[0])}</b>, ${st.topRoute[1]} times.` : ""}</div>
    <hr class="rule"><div class="eyebrow" style="font-size:11px">Where each of us slept, ${st.n} nights</div>${stack("him")}${stack("me")}${sinceHTML() ? '<hr class="rule">' + sinceHTML() : ""}`;
}

function renderCards() {
  $("#cards").innerHTML = Y.journeys
    .map((J) => {
      const L = J.legs,
        mid = [
          ...new Set(
            L.slice(0, -1)
              .filter((l) => !l.connTo)
              .map((l) => l.to),
          ),
        ],
        via = mid.length ? (mid.length <= 2 ? "via " + mid.map(tagOf).join(", ") : mid.length + " stops between") : "";
      const legs = L.map(
        (l) =>
          `<div class="leg${l.planned ? " planned" : ""}"><span class="d">${l.idx != null ? sDate(l.idx) : "tbd"}</span><span class="r">${route(l)}</span>${flightChip(l)}</div>${l.note ? `<div class="leg-note">${esc(l.note)}</div>` : ""}`,
      ).join("");
      return `<article class="jc" data-j="${J.i}">
      <button class="jc-main" type="button" aria-expanded="false" aria-controls="legs${J.i}">
        <span class="jc-top"><span class="jc-n">${String(J.i + 1).padStart(2, "0")}</span><span class="jc-span">${spanOf(J)}</span><span class="badge w-${J.who}">${whoLabel(J.who)}</span><svg class="chev" width="14" height="9" viewBox="0 0 14 9" aria-hidden="true"><path d="M1 1 L7 7 L13 1" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg></span>
        <span class="jc-title">${esc(J.title)}</span>
        <span class="sum"><b>${esc(tagOf(L[0].from))}</b><i></i><b>${esc(tagOf(L[L.length - 1].to))}</b></span>
        <span class="sum-n">${L.length} leg${L.length > 1 ? "s" : ""}${via ? " · " + esc(via) : ""}</span>
      </button>
      <div class="jc-legs" id="legs${J.i}" hidden>${legs}</div>
      <div class="jc-foot"><button class="tbtn" type="button" data-act="show" aria-pressed="false">Show on map</button>${J.first != null ? '<button class="tbtn" type="button" data-act="replay">Replay ▶</button>' : ""}${J.note ? `<small>${esc(J.note)}</small>` : ""}</div></article>`;
    })
    .join("");
}

function renderLog() {
  const y = Y,
    nights = (n) => (n === 1 ? "1 night" : n + " nights"),
    stop = (code, sub, conn) =>
      `<div class="stop${conn ? " conn" : ""}"><b>${esc(tagOf(code))}</b><small>${sub}</small></div>`;
  $("#log").innerHTML = y.journeys
    .map((J) => {
      const L = J.legs;
      let c = stop(L[0].from, "start", false);
      const notes = [];
      L.forEach((l, k) => {
        const nx = L[k + 1],
          who = l.who === "both" ? tIcon("him", 22) + tIcon("me", 22) : tIcon(l.who, 22);
        c += `<button type="button" class="lk c-${l.who}${l.by === "air" ? "" : " ground"}${l.planned ? " planned" : ""}"${l.idx != null ? ` data-day="${l.idx}"` : ""} aria-label="${esc(whoLabel(l.who))}, ${l.idx != null ? lDate(l.idx) : "date to come"}, ${esc(nameOf(l.from))} to ${esc(nameOf(l.to))}${l.flight ? ", " + esc(l.flight) : ""}"><span class="lk-top">${who}<span>${l.idx != null ? sDate(l.idx) : "date to come"}</span></span><span class="lk-line"></span><span class="lk-bot">${flightChip(l)}</span></button>`;
        let sub = "";
        if (nx) {
          if (l.connTo) sub = "connection";
          else if (l.idx != null && nx.idx != null) {
            const n = nx.idx - l.idx;
            sub = n === 0 ? "same day" : nights(n);
          }
        }
        c += stop(l.to, sub, l.connTo);
        if (nx && nx.from !== l.to) c += `<span class="gap">⋯</span>` + stop(nx.from, "", false);
        if (l.note) notes.push(`${l.idx != null ? sDate(l.idx) : ""} ${esc(l.note)}`.trim());
      });
      const last = L[L.length - 1],
        ps = (l) => (l.who === "both" ? ["him", "me"] : [l.who]);
      const join =
        last.idx == null
          ? null
          : y.legs.find(
              (m) =>
                m.j !== J.i &&
                m.id > last.id &&
                m.idx === last.idx &&
                m.from === last.to &&
                ps(last).every((p) => ps(m).includes(p)),
            );
      if (join)
        c += `<button type="button" class="join w-both" data-join="${join.j}">joins ${String(join.j + 1).padStart(2, "0")} · ${esc(y.journeys[join.j].title)} ›</button>`;
      return `<div class="jr" data-j="${J.i}"><button type="button" class="jr-head" aria-label="Show journey ${J.i + 1} on the map"><span class="jc-top"><span class="jc-n">${String(J.i + 1).padStart(2, "0")}</span><span class="jc-span">${spanOf(J)}</span><span class="badge w-${J.who}">${whoLabel(J.who)}</span></span><span class="jc-title">${esc(J.title)}</span>${J.note ? `<small style="font-size:12px;font-weight:700;color:var(--tog-ink)">${esc(J.note)}</small>` : ""}</button>
      <div class="chain">${c}</div>${notes.length ? `<div class="jr-notes">${notes.join(" · ")}</div>` : ""}</div>`;
    })
    .join("");
}

/* ---------- per-frame drawing ---------- */
function legU(l) {
  if (l.idx == null || S.day < 0) return 0;
  if (l.idx < S.day) return 1;
  if (l.idx > S.day) return 0;
  if (S.ms == null) return 1;
  return ease(clamp((S.ms - l.t0) / (l.t1 - l.t0), 0, 1));
}
function personAt(p) {
  if (S.day < 0) return XY(Y.cfg.start[p]);
  const legs = Y.dayLegs[S.day].filter((l) => l.who === p || l.who === "both");
  if (S.ms == null || !legs.length) return XY(Y.night[p][S.day]);
  let loc = S.day > 0 ? Y.night[p][S.day - 1] : Y.cfg.start[p];
  for (const l of legs) {
    if (S.ms < l.t1) return l.from === loc || S.ms >= l.t0 ? XY(l.from) : XY(loc);
    loc = l.to;
  }
  return XY(loc);
}
const face = { him: 1, me: 1 };
let lastNight = null,
  raf = 0,
  turtleEls = null,
  VEH = [],
  autoKey = null;
const invalidate = () => {
  if (!raf)
    raf = requestAnimationFrame(() => {
      raf = 0;
      draw();
    });
};

function draw() {
  if (!Y || !V.cw) return;
  if (S.playing && S.auto) {
    const zb = Y.zoomBox[S.day],
      key = zb ? zb.join() : "all";
    if (key !== autoKey) {
      autoKey = key;
      zoomToBox(zb || GEO.presets.all, zb ? null : "all", 900);
    }
  }
  const { k, tx, ty } = V,
    sc = (p) => [p[0] * k + tx, p[1] * k + ty],
    f = (n) => n.toFixed(1),
    zr = k / V.fit;
  $("#vp").setAttribute("transform", `translate(${f(tx)} ${f(ty)}) scale(${k.toFixed(4)})`);
  const active = [],
    running = S.playing || S.paused;
  for (const l of Y.legs) {
    const A = sc(l.A),
      B = sc(l.B),
      C = sc(l.C),
      u = legU(l),
      dim = S.sel != null && S.sel !== l.j,
      chord = Math.hypot(B[0] - A[0], B[1] - A[1]);
    let d = "",
      op = 0,
      sw = l.who === "both" ? 3.2 : 2.2,
      dash = "";
    if (u > 0) {
      if (u >= 1) d = `M${f(A[0])} ${f(A[1])} Q${f(C[0])} ${f(C[1])} ${f(B[0])} ${f(B[1])}`;
      else {
        const q = [A[0] + (C[0] - A[0]) * u, A[1] + (C[1] - A[1]) * u],
          r = bez(A, C, B, u);
        d = `M${f(A[0])} ${f(A[1])} Q${f(q[0])} ${f(q[1])} ${f(r[0])} ${f(r[1])}`;
        active.push(l);
      }
      op = (l.planned && !running ? 0.72 : 1) * (dim ? 0.13 : 1);
      if (running && u >= 1) {
        const age = S.day - Y.journeys[l.j].last;
        if (age > 0) op *= SETTINGS.fade.floor + SETTINGS.fade.extra * Math.exp(-age / SETTINGS.fade.days);
      }
      dash = l.by === "air" ? "" : "1 6";
      if (l.by !== "air") sw += 0.6;
    } else if (!S.playing || l.idx == null) {
      d = `M${f(A[0])} ${f(A[1])} Q${f(C[0])} ${f(C[1])} ${f(B[0])} ${f(B[1])}`;
      sw = 1.4;
      dash = l.by === "air" ? (l.idx == null ? "6 5" : "") : "1 6";
      op = dim ? 0.06 : S.sel === l.j ? 0.7 : l.idx == null ? 0.6 : 0.3;
    }
    l.el.setAttribute("d", d);
    l.el.setAttribute("stroke-width", sw);
    l.el.setAttribute("stroke-opacity", op);
    l.el.setAttribute("stroke-dasharray", dash);
    const showChev = d && chord > 46 && (u >= 0.55 || u <= 0);
    if (showChev) {
      const m = bez(A, C, B, 0.5),
        ang = (Math.atan2(B[1] - A[1], B[0] - A[0]) * 180) / Math.PI;
      l.chev.setAttribute("transform", `translate(${f(m[0])} ${f(m[1])}) rotate(${f(ang)})`);
      l.chev.setAttribute("stroke-opacity", Math.min(1, op * 1.3));
    }
    l.chev.style.display = showChev ? "" : "none";
    const showTag = S.sel === l.j && chord > 96 && !S.playing;
    if (showTag) {
      const m = bez(A, C, B, 0.5),
        mx = (A[0] + B[0]) / 2,
        my = (A[1] + B[1]) / 2,
        nl = Math.hypot(C[0] - mx, C[1] - my) || 1;
      l.tag.setAttribute(
        "transform",
        `translate(${f(m[0] + ((C[0] - mx) / nl) * 17)} ${f(m[1] + ((C[1] - my) / nl) * 17)})`,
      );
    }
    l.tag.style.display = showTag ? "" : "none";
  }
  for (const p of Y.places) {
    const s = sc(XY(p.code));
    p.g.setAttribute("transform", `translate(${f(s[0])} ${f(s[1])})`);
    p.t2.style.display = zr >= 1.7 && p.t2.textContent ? "" : "none";
    p.g.style.opacity = p.conn ? 0.85 : 1;
  }
  // whatever is moving right now gets a little plane, car or train, one per turtle, with a label
  const T = V.cw < 560 ? SETTINGS.turtleSizeOnPhones : SETTINGS.turtleSize,
    pos = { him: sc(personAt("him")), me: sc(personAt("me")) },
    ride = { him: null, me: null };
  let vi = 0,
    rideTog = null;
  for (const l of active) {
    if (vi >= VEH.length) break;
    const v = VEH[vi++],
      pt = sc(bez(l.A, l.C, l.B, legU(l))),
      dir = l.B[0] < l.A[0] ? -1 : 1,
      two = l.who === "both",
      riders = two ? ["him", "me"] : [l.who];
    const kind = (VEHICLE[l.by] ? l.by : "air") + (two ? "2" : ""),
      seat = SEAT[kind],
      vx = pt[0],
      vy = pt[1] - 10 * T;
    v.g.style.display = "";
    v.g.setAttribute("transform", `translate(${f(vx)} ${f(vy)}) scale(${(dir * T).toFixed(3)} ${T})`);
    if (v.key !== l.id) {
      v.key = l.id;
      v.g.setAttribute("class", "veh v-" + l.who);
      for (const kk in v.kinds) v.kinds[kk].style.display = kk === kind ? "" : "none";
      const txt = l.flight || (l.by === "air" ? "" : BYLABEL[l.by]);
      v.txt = txt;
      v.bub.style.display = txt ? "" : "none";
      if (txt) {
        v.bt.textContent = txt;
        const w = txt.length * 7.8 + 22;
        v.br.setAttribute("x", -w / 2);
        v.br.setAttribute("width", w);
        v.br.setAttribute("class", "tagbox s-" + l.who);
      }
    }
    riders.forEach((p, i) => {
      ride[p] = { x: vx + dir * seat.xs[i] * T, y: vy + (seat.y + 3) * T, dir };
    });
    const mid = two ? ((dir * (seat.xs[0] + seat.xs[1])) / 2) * T : 0;
    if (v.txt)
      v.bub.setAttribute("transform", `translate(${f(vx + mid)} ${f(vy + (seat.y - 21) * T - (two ? 40 : 19))})`);
    if (two) rideTog = [vx + mid, vy + (seat.y - 25) * T];
  }
  for (; vi < VEH.length; vi++) {
    VEH[vi].g.style.display = "none";
    VEH[vi].bub.style.display = "none";
    VEH[vi].key = null;
  }
  const close = !ride.him && !ride.me && Math.hypot(pos.him[0] - pos.me[0], pos.him[1] - pos.me[1]) < 3,
    at = {};
  for (const p of ["him", "me"]) {
    const r = ride[p];
    at[p] = r ? [r.x, r.y] : [pos[p][0] + (close ? (p === "him" ? -1 : 1) * 27 * T : 0), pos[p][1] - 7 * T];
  }
  for (const p of ["him", "me"]) {
    const el = turtleEls[p],
      r = ride[p],
      o = p === "him" ? "me" : "him",
      dx = at[o][0] - at[p][0];
    const fl = r ? r.dir : Math.abs(dx) > 2 ? Math.sign(dx) : p === "him" ? 1 : -1,
      sz = r ? 0.84 : 1;
    el.setAttribute(
      "transform",
      `translate(${f(at[p][0])} ${f(at[p][1])}) scale(${(fl * T * sz).toFixed(3)} ${(T * sz).toFixed(3)})`,
    );
    el.firstChild.classList.toggle("bob", !r);
  }
  // no heart until the first night together
  const hp = S.day < Y.ts ? null : close ? [pos.him[0], pos.him[1] - 46 * T] : rideTog;
  turtleEls.heart.style.display = hp ? "" : "none";
  if (hp) turtleEls.heart.setAttribute("transform", `translate(${f(hp[0])} ${f(hp[1])}) scale(${T * 0.9})`);
  const cap = $("#caption"),
    bits = [];
  if (S.playing && Y.anniv[S.day] != null) bits.push("💜 " + annivLabel(Y.anniv[S.day]));
  if (S.playing && active.length)
    bits.push(
      lDate(S.day) +
        " · " +
        active
          .map((l) => `${whoLabel(l.who)}: ${tagOf(l.from)} ${l.by === "air" ? "→" : "⇢"} ${tagOf(l.to)}`)
          .join("  +  "),
    );
  cap.hidden = !bits.length;
  if (bits.length) cap.textContent = bits.join("   ");
  const cur = $("#cursor"),
    veil = $("#veil");
  if (S.day < 0) {
    cur.hidden = true;
    veil.hidden = true;
  } else {
    cur.hidden = false;
    const dur = Y.dayLegs[S.day].length ? Y.dayMs[S.day] : Y.idleMs[S.day],
      fr = S.ms == null ? 0.5 : clamp(S.ms / (dur || 1), 0, 1),
      x = ((S.day + fr) / Y.N) * 100;
    cur.style.left = x.toFixed(3) + "%";
    placeDistDot(x.toFixed(3));
    veil.hidden = !S.playing;
    veil.style.left = x.toFixed(3) + "%";
    const sl = $("#scrub");
    if (+sl.value !== S.day) sl.value = S.day;
  }
  if (lastNight !== S.day) {
    lastNight = S.day;
    renderNight();
  }
}

function renderNight() {
  const y = Y,
    i = S.day,
    el = $("#night");
  document.querySelectorAll("#log .cur").forEach((r) => r.classList.remove("cur"));
  const pk = $("#pick");
  if (i < 0) {
    pk.value = "";
    el.innerHTML = `<div><div class="night-date">${y.label}</div><div class="night-sub">Hasn’t started yet</div></div>
    <div class="status tog">${y.cfg.start.him === y.cfg.start.me ? "Starting together in " + esc(nameOf(y.cfg.start.him)) : "Starting apart"}</div>
    <div class="who-row">${tIcon("him", 32)}<span><b>${esc(DATA.people.him)}</b> · ${esc(nameOf(y.cfg.start.him))}</span></div><div class="who-row">${tIcon("me", 32)}<span><b>${esc(DATA.people.me)}</b> · ${esc(nameOf(y.cfg.start.me))}</span></div>`;
    $("#readout").textContent = "";
    return;
  }
  document.querySelectorAll(`#log [data-day="${i}"]`).forEach((r) => r.classList.add("cur"));
  const h = y.night.him[i],
    m = y.night.me[i],
    tog = y.tog[i] != null,
    ms = y.d0 + i * DAY,
    mi = y.dist[i];
  const when = i > y.today ? " · still ahead" : i === y.today ? " · today" : "",
    legs = y.dayLegs[i];
  if (document.activeElement !== pk) pk.value = iso(i);
  el.innerHTML = `<div><div class="night-date">${fmt(ms, { month: "long", day: "numeric" })}</div><div class="night-sub">${fmt(ms, { weekday: "long" })}, ${fmt(ms, { year: "numeric" })}${when}</div></div>
    <div class="status${tog ? " tog" : ""}">${tog ? "Together in " + esc(nameOf(h)) : h === m ? "Both in " + esc(nameOf(h)) : "Apart · " + mi.toLocaleString("en-US") + " miles"}</div>${y.anniv[i] != null ? `<div class="anniv w-both">💜 ${annivLabel(y.anniv[i])}</div>` : ""}
    <div class="who-row">${tIcon("him", 32)}<span><b>${esc(DATA.people.him)}</b> · ${esc(nameOf(h))}</span></div>
    <div class="who-row">${tIcon("me", 32)}<span><b>${esc(DATA.people.me)}</b> · ${esc(nameOf(m))}</span></div>
    ${legs.length ? `<div class="travel"><div class="eyebrow">Travel that day</div>${legs.map((l) => `<div class="trow">${l.who === "both" ? tIcon("him", 24) + tIcon("me", 24) : tIcon(l.who, 24)}<span>${route(l)}</span>${flightChip(l)}</div>`).join("")}</div>` : ""}
    <div class="daynav"><button class="tbtn" type="button" data-step="-1" ${i <= 0 ? "disabled" : ""}>‹ Night before</button><button class="tbtn" type="button" data-step="1" ${i >= y.known ? "disabled" : ""}>Night after ›</button></div>`;
  $("#readout").textContent = fmt(ms, { weekday: "short", month: "short", day: "numeric" });
}

/* ---------- time controls ---------- */
function goDay(i) {
  if (Y.known < 0) return;
  stop();
  S.day = clamp(i, 0, Y.known);
  // Remember this spot so the play button picks up from here
  // (unless it is the last day, where there is nothing left to play).
  S.cue = S.day < Y.known;
  setPlayUI();
  draw();
}
function setPlayUI() {
  $("#playIcon").setAttribute("d", S.playing ? "M1 1 H5 V15 H1 Z M9 1 H13 V15 H9 Z" : "M1 1 L13 8 L1 15 Z");
  $("#playLabel").textContent = S.playing ? "Pause" : S.paused ? "Keep playing" : S.cue ? "Play from here" : Y && Y.cfg.all ? "Play it all" : "Play the year";
  document.querySelectorAll(".jr").forEach((r) => r.classList.toggle("on", +r.dataset.j === S.sel));
  document.querySelectorAll(".jc").forEach((c) => {
    const on = +c.dataset.j === S.sel;
    c.classList.toggle("on", on);
    const b = $('[data-act="show"]', c);
    b.setAttribute("aria-pressed", String(on));
    b.textContent = on ? "Showing on map" : "Show on map";
  });
}
let lastT = 0;
function stop() {
  const was = S.playing || S.paused;
  S.playing = false;
  S.paused = false;
  S.cue = false;
  S.ms = null;
  setPlayUI();
  if (was && S.auto && autoKey && autoKey !== "all") zoomToBox(GEO.presets.all, "all", 900);
  autoKey = null;
}
function pause() {
  S.playing = false;
  S.paused = true;
  setPlayUI();
  draw();
}
function play(from, to) {
  if (Y.known < 0) return;
  S.playTo = to == null ? Y.known : to;
  if (from != null) {
    S.day = from;
    S.ms = 0;
  } else if (S.cue) {
    S.ms = 0;
  } else if (!S.paused || S.ms == null) {
    S.day = 0;
    S.ms = 0;
  }
  S.paused = false;
  S.cue = false;
  S.playing = true;
  lastT = performance.now();
  setPlayUI();
  requestAnimationFrame(tick);
}
function tick(now) {
  if (!S.playing) return;
  let dt = Math.min(now - lastT, 80) * S.speed;
  lastT = now;
  while (dt > 0) {
    const dur = Y.dayLegs[S.day].length ? Y.dayMs[S.day] : Y.idleMs[S.day],
      rem = dur - S.ms;
    if (dt < rem) {
      S.ms += dt;
      dt = 0;
    } else {
      dt -= rem;
      if (S.day >= S.playTo) {
        stop();
        break;
      }
      S.day++;
      S.ms = 0;
    }
  }
  draw();
  if (S.playing) requestAnimationFrame(tick);
}
function select(j, zoom = true) {
  S.sel = S.sel === j ? null : j;
  if (S.sel != null) {
    const J = Y.journeys[j];
    stop();
    if (J.last != null) {
      S.day = clamp(J.last, 0, Y.known);
      S.ms = null;
    }
    if (zoom) {
      let x0 = 1e9,
        y0 = 1e9,
        x1 = -1e9,
        y1 = -1e9;
      for (const l of J.legs)
        for (let u = 0; u <= 1; u += 0.1) {
          const p = bez(l.A, l.C, l.B, u);
          x0 = Math.min(x0, p[0]);
          y0 = Math.min(y0, p[1]);
          x1 = Math.max(x1, p[0]);
          y1 = Math.max(y1, p[1]);
        }
      if (x1 - x0 > GEO.W * 0.6) zoomToBox(GEO.presets.all, "all");
      else zoomToBox([x0 - 70, y0 - 70, x1 + 70, y1 + 70], null);
    }
  }
  setPlayUI();
  draw();
}

/* ---------- zoom and pan ---------- */
function clampView(v) {
  v.k = clamp(v.k, V.fit, V.fit * 14);
  const mw = GEO.W * v.k,
    mh = GEO.H * v.k;
  v.tx = mw <= V.cw ? (V.cw - mw) / 2 : clamp(v.tx, V.cw - mw, 0);
  v.ty = mh <= V.ch ? (V.ch - mh) / 2 : clamp(v.ty, V.ch - mh, 0);
  return v;
}
function applyView(v) {
  Object.assign(V, clampView(v));
  $("#map").style.touchAction = V.k > V.fit * 1.02 ? "none" : "pan-y";
  document
    .querySelectorAll("#presets .chip")
    .forEach((c) => c.setAttribute("aria-pressed", String(c.dataset.v === V.preset)));
  invalidate();
}
let viewAnim = 0;
function animateView(t, dur = 420) {
  cancelAnimationFrame(viewAnim);
  clampView(t);
  const a = { k: V.k, tx: V.tx, ty: V.ty },
    t0 = performance.now();
  const step = (now) => {
    const q = ease(clamp((now - t0) / dur, 0, 1));
    applyView({ k: a.k + (t.k - a.k) * q, tx: a.tx + (t.tx - a.tx) * q, ty: a.ty + (t.ty - a.ty) * q });
    if (q < 1) viewAnim = requestAnimationFrame(step);
  };
  viewAnim = requestAnimationFrame(step);
}
function zoomToBox(b, name, dur) {
  V.preset = name;
  const k = name === "all" ? V.fit : Math.min(V.cw / (b[2] - b[0]), V.ch / (b[3] - b[1])) * 0.94;
  animateView({ k, tx: V.cw / 2 - ((b[0] + b[2]) / 2) * k, ty: V.ch / 2 - ((b[1] + b[3]) / 2) * k }, dur);
}
function zoomAt(px, py, factor, anim) {
  V.preset = null;
  const k = clamp(V.k * factor, V.fit, V.fit * 14),
    r = k / V.k,
    t = { k, tx: px - (px - V.tx) * r, ty: py - (py - V.ty) * r };
  if (k <= V.fit * 1.001) V.preset = "all";
  anim ? animateView(t) : applyView(t);
}
function measure() {
  const w = $("#mapwrap"),
    cw = w.clientWidth,
    ch = w.clientHeight;
  if (!cw || !ch) return;
  const atFit = !V.cw || V.preset === "all" || V.k <= V.fit * 1.001;
  V.cw = cw;
  V.ch = ch;
  V.fit = Math.min(cw / GEO.W, ch / GEO.H);
  const svg = $("#map");
  svg.setAttribute("width", cw);
  svg.setAttribute("height", ch);
  if (atFit) {
    V.preset = "all";
    applyView({ k: V.fit, tx: 0, ty: 0 });
  } else applyView({ k: V.k, tx: V.tx, ty: V.ty });
}

function wireMap() {
  const svg = $("#map"),
    ptrs = new Map();
  let pinch = 0;
  const local = (e) => {
    const r = svg.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  svg.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "touch" && V.k <= V.fit * 1.02 && ptrs.size === 0) return;
    svg.setPointerCapture(e.pointerId);
    ptrs.set(e.pointerId, local(e));
    svg.classList.add("drag");
    cancelAnimationFrame(viewAnim);
    if (ptrs.size === 2) {
      const [a, b] = [...ptrs.values()];
      pinch = Math.hypot(a[0] - b[0], a[1] - b[1]);
    }
  });
  svg.addEventListener("pointermove", (e) => {
    if (!ptrs.has(e.pointerId)) return;
    const prev = ptrs.get(e.pointerId),
      now = local(e);
    ptrs.set(e.pointerId, now);
    if (ptrs.size === 1) {
      V.preset = V.k <= V.fit * 1.001 ? "all" : null;
      applyView({ k: V.k, tx: V.tx + now[0] - prev[0], ty: V.ty + now[1] - prev[1] });
    } else if (ptrs.size === 2) {
      const [a, b] = [...ptrs.values()],
        d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (pinch > 0) zoomAt((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, d / pinch);
      pinch = d;
    }
  });
  const up = (e) => {
    ptrs.delete(e.pointerId);
    if (!ptrs.size) svg.classList.remove("drag");
    pinch = 0;
  };
  svg.addEventListener("pointerup", up);
  svg.addEventListener("pointercancel", up);
  svg.addEventListener(
    "wheel",
    (e) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      const [x, y] = local(e);
      zoomAt(x, y, Math.exp(-e.deltaY * 0.012));
    },
    { passive: false },
  );
  svg.addEventListener("dblclick", (e) => {
    const [x, y] = local(e);
    zoomAt(x, y, 1.9, true);
  });
  $("#zin").onclick = () => zoomAt(V.cw / 2, V.ch / 2, 1.6, true);
  $("#zout").onclick = () => zoomAt(V.cw / 2, V.ch / 2, 1 / 1.6, true);
  $("#presets").addEventListener("click", (e) => {
    const c = e.target.closest(".chip");
    if (c) zoomToBox(GEO.presets[c.dataset.v], c.dataset.v);
  });
  new ResizeObserver(() => {
    measure();
    clearTimeout(wireMap.t);
    wireMap.t = setTimeout(() => {
      if (Y) renderTimeline();
    }, 120);
  }).observe($("#mapwrap"));
}

/* ---------- start ---------- */
// Every year joined into one long stretch, for the "All time" tab.
function allTimeCfg() {
  const ys = [...DATA.years].sort((a, b) => utc(a.from) - utc(b.from));
  return {
    year: "all",
    all: true,
    from: ys[0].from,
    to: ys.reduce((m, y) => (utc(y.to) > utc(m) ? y.to : m), ys[0].to),
    start: ys[0].start,
    tagline: ys[ys.length - 1].tagline,
    journeys: ys.flatMap((y) => y.journeys),
  };
}
const hashOf = (key) => (key === "all" ? "#all" : "#y" + key);
const keyOfHash = (h) => (h === "#all" ? "all" : +(h.match(/^#y(\d{4})$/) || [])[1] || null);
function showYear(year) {
  const cfg = year === "all" ? allTimeCfg() : DATA.years.find((y) => y.year === year) || DATA.years[0];
  Y = buildYear(cfg);
  renderYear();
  try {
    if (location.hash !== hashOf(cfg.year)) history.replaceState(null, "", hashOf(cfg.year));
  } catch (e) {}
}

function start() {
  $("#vp").innerHTML =
    `<path class="far" d="${GEO.paths.land}"/><path class="states" d="${GEO.paths.states}"/><path class="borders" d="${GEO.paths.borders}"/>` +
    `<rect class="hibox" x="${GEO.hi.box[0]}" y="${GEO.hi.box[1]}" width="${GEO.hi.box[2]}" height="${GEO.hi.box[3]}" rx="14"/><path class="states" d="${GEO.paths.hawaii}"/>` +
    `<text class="hitxt" x="${GEO.hi.box[0] + 16}" y="${GEO.hi.box[1] + GEO.hi.box[3] - 12}" font-size="17">Hawaii, moved closer</text>`;
  const gt = $("#gTurtles");
  turtleEls = { heart: mk("g", {}, $("#gBub")), him: mk("g", {}, gt), me: mk("g", {}, gt) };
  turtleEls.heart.innerHTML = `<path class="heart beat" d="${HEART}"/>`;
  turtleEls.him.innerHTML = `<g class="bob">${turtleSide("him")}</g>`;
  turtleEls.me.innerHTML = `<g class="bob b2">${turtleSide("me")}</g>`;
  for (let i = 0; i < 2; i++) {
    const g = mk("g", { class: "veh" }, $("#gVeh")),
      fl = mk("g", { class: "float" }, g),
      kinds = {};
    for (const kind in VEHICLE) {
      kinds[kind] = mk("g", {}, fl);
      kinds[kind].innerHTML = VEHICLE[kind];
    }
    const bub = mk("g", {}, $("#gBub")),
      br = mk("rect", { class: "tagbox", y: -13, height: 26, rx: 13 }, bub),
      bt = mk("text", { class: "tagtxt", y: 4.5, "text-anchor": "middle" }, bub);
    g.style.display = "none";
    bub.style.display = "none";
    VEH.push({ g, kinds, bub, br, bt, key: null, txt: "" });
  }
  $("#tabs").innerHTML = DATA.years
    .map(
      (y) => `<button class="tab" role="tab" type="button" data-y="${y.year}" aria-selected="false">${y.year}</button>`,
    )
    .join("") +
    (DATA.years.length > 1
      ? `<button class="tab" role="tab" type="button" data-y="all" aria-selected="false">All time</button>`
      : "");
  $("#tabs").addEventListener("click", (e) => {
    const b = e.target.closest(".tab");
    if (b) showYear(b.dataset.y === "all" ? "all" : +b.dataset.y);
  });
  wireMap();
  measure();
  const now = new Date().getFullYear(),
    years = DATA.years.map((y) => y.year),
    ok = (k) => k === "all" ? years.length > 1 : years.includes(k),
    hash = keyOfHash(location.hash);
  const pick = ok(hash)
    ? hash
    : years.includes(now)
      ? now
      : years.filter((y) => y <= now).pop() || years[0];
  showYear(pick);
  addEventListener("hashchange", () => {
    const h = keyOfHash(location.hash);
    if (h != null && Y && h !== Y.year && ok(h)) showYear(h);
  });
  $("#play").onclick = () => {
    if (S.playing) pause();
    else {
      if (!S.paused) S.sel = null;
      play();
    }
  };
  $("#speed").onclick = () => {
    S.speed = S.speed === 1 ? 2 : S.speed === 2 ? 0.5 : 1;
    $("#speed").textContent = `Speed ${S.speed === 0.5 ? "½" : S.speed}×`;
  };
  $("#auto").onclick = () => {
    S.auto = !S.auto;
    autoKey = null;
    $("#auto").setAttribute("aria-pressed", String(S.auto));
    $("#auto").textContent = S.auto ? "Auto zoom on" : "Auto zoom off";
    try {
      localStorage.setItem("tt-auto", S.auto ? "1" : "0");
    } catch (e) {}
    if (S.playing) draw();
  };
  try {
    if (localStorage.getItem("tt-auto") === "1") $("#auto").click();
  } catch (e) {}
  $("#toToday").onclick = () => goDay(Y.today);
  const sc = $("#scrub"),
    scAt = (e) => {
      const r = sc.getBoundingClientRect();
      goDay(Math.floor(clamp((e.clientX - r.left) / r.width, 0, 0.9999) * Y.N));
    };
  sc.addEventListener("pointerdown", (e) => {
    if (sc.disabled) return;
    e.preventDefault();
    sc.focus();
    sc.setPointerCapture(e.pointerId);
    sc.dataset.drag = "1";
    scAt(e);
  });
  sc.addEventListener("pointermove", (e) => {
    if (sc.dataset.drag) scAt(e);
  });
  wireDist();
  const scUp = () => {
    delete sc.dataset.drag;
  };
  sc.addEventListener("pointerup", scUp);
  sc.addEventListener("pointercancel", scUp);
  sc.addEventListener("input", (e) => goDay(+e.target.value));
  $("#pick").addEventListener("change", (e) => {
    if (e.target.value && Y.known >= 0) goDay(Math.round((utc(e.target.value) - Y.d0) / DAY));
  });
  $("#night").addEventListener("click", (e) => {
    const b = e.target.closest("[data-step]");
    if (b && !b.disabled) goDay(S.day + +b.dataset.step);
  });
  const toMap = () => $("#mapwrap").scrollIntoView({ behavior: "smooth", block: "center" });
  $("#cards").addEventListener("click", (e) => {
    const c = e.target.closest(".jc");
    if (!c) return;
    const j = +c.dataset.j,
      act = (e.target.closest("[data-act]") || { dataset: {} }).dataset.act;
    if (act === "replay") {
      const J = Y.journeys[j];
      S.sel = null;
      select(j);
      play(J.first, J.last);
      toMap();
    } else if (act === "show") select(j);
    else if (e.target.closest(".jc-main")) {
      const open = !openCards.has(j);
      open ? openCards.add(j) : openCards.delete(j);
      $(".jc-main", c).setAttribute("aria-expanded", String(open));
      $(".jc-legs", c).hidden = !open;
    }
  });
  $("#log").addEventListener("click", (e) => {
    const lk = e.target.closest(".lk[data-day]"),
      jn = e.target.closest("[data-join]"),
      hd = e.target.closest(".jr-head");
    if (lk) {
      goDay(+lk.dataset.day);
      toMap();
    } else if (jn) {
      if (S.sel !== +jn.dataset.join) select(+jn.dataset.join);
      toMap();
    } else if (hd) {
      const j = +hd.closest(".jr").dataset.j;
      select(j);
      if (S.sel === j) toMap();
    }
  });
}
