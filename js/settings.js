"use strict";
/*
  SETTINGS
  --------
  The knobs you are most likely to want to turn. Change a number, save,
  and reload the page. Colours of the page itself live in css/style.css.
*/
const SETTINGS = {
  // How long one trip takes to draw when you press play.
  // time (in milliseconds) = baseMs + distance on the map x msPerMapUnit,
  // kept between minMs and maxMs. Bigger numbers = slower turtles.
  travel: { baseMs: 1100, msPerMapUnit: 1.6, minMs: 1700, maxMs: 3000 },

  // How fast the days go by while nobody is travelling.
  // A whole quiet stretch takes about stretchMs, but each day takes
  // at least minMsPerDay and at most maxMsPerDay.
  staying: { stretchMs: 4200, minMsPerDay: 60, maxMsPerDay: 210 },

  // Quiet days the two of you spend together go by slower than days apart.
  // Each one takes `slowerBy` times as long as a normal quiet day,
  // kept between minMsPerDay and maxMsPerDay. Bigger numbers = slower.
  together: { slowerBy: 3, minMsPerDay: 350, maxMsPerDay: 700 },

  // How long playback pauses on a monthly anniversary.
  anniversaryPauseMs: 1300,

  // While playing, a finished journey fades. It ends up at `floor`
  // brightness (0 to 1); `days` is how quickly it gets there.
  fade: { floor: 0.24, extra: 0.6, days: 6 },

  // Turtle size on the map (1 = natural size).
  turtleSize: 0.92,
  turtleSizeOnPhones: 0.72,

  // Turtle colours: [shell, skin, outline].
  turtles: {
    him: ["#7CC4F8", "#D4EDFF", "#3A8AD4"],
    me: ["#FF9CC6", "#FFD9E9", "#D95C95"],
  },

  // Auto zoom: a run of trips counts as "one corner of the map" when it
  // fits inside this share of the map's width and height.
  autoZoom: { maxWidth: 0.34, maxHeight: 0.5 },
};
