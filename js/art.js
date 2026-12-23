"use strict";
/*
  ART
  ---
  The little drawings: the two turtles, the heart, and the plane, car and
  train they ride. Each drawing is SVG, drawn around the point (0, 0) and
  facing right; the page flips it when the turtle is heading left.

  Turtle colours are in settings.js. Parts of a vehicle marked class="acc"
  take the colour of whoever is riding (blue, pink, or purple for both).
  The versions ending in 2 are the long ones that carry both turtles.
  SEAT says where on each vehicle a turtle sits: y is how high, xs is how
  far along (one number per turtle).
*/

function turtleSide(p) {
  const [shell, skin, dark] = SETTINGS.turtles[p],
    st = `stroke="${dark}" stroke-width="1.2" stroke-linejoin="round"`;
  return (
    `<path d="M-17 -8 L-23 -6 L-17 -4 Z" fill="${skin}" ${st}/><ellipse cx="-9" cy="-3" rx="4.2" ry="3.6" fill="${skin}" ${st}/><ellipse cx="8" cy="-3" rx="4.2" ry="3.6" fill="${skin}" ${st}/>` +
    `<path d="M10 -9 Q12 -20 19 -20 Q26 -20 26 -13.5 Q26 -7 19 -7 L10 -6 Z" fill="${skin}" ${st}/>` +
    `<path d="M-18 -7 Q-18 -25 -1 -25 Q16 -25 16 -7 Z" fill="${shell}" stroke="${dark}" stroke-width="1.5" stroke-linejoin="round"/>` +
    `<path d="M-9 -8 Q-8 -17 -1 -18 Q6 -17 7 -8 M-1 -18 L-1 -24.5 M-8.5 -14 L-15 -17 M6.5 -14 L13 -17" fill="none" stroke="${dark}" stroke-width="1.2" stroke-linecap="round" opacity=".75"/>` +
    `<rect x="-19" y="-9" width="36" height="4.6" rx="2.3" fill="${skin}" ${st}/>` +
    `<circle cx="21.5" cy="-14.6" r="1.7" fill="#4A3B5C"/><circle cx="22.1" cy="-15.2" r=".6" fill="#fff"/><ellipse cx="18.4" cy="-10.6" rx="2" ry="1.2" fill="#FF8FB3" opacity=".85"/><path d="M22.4 -10.6 q1.3 1 2.4 -.2" fill="none" stroke="#4A3B5C" stroke-width="1" stroke-linecap="round"/>`
  );
}
const tIcon = (p, w = 28) =>
  `<svg class="tic" width="${w}" height="${Math.round((w * 29) / 52)}" viewBox="-24 -27 52 29" aria-hidden="true">${turtleSide(p)}</svg>`;
const HEART =
  "M0 9 C-9 2 -12 -2 -12 -6 C-12 -9.5 -9.2 -12 -6 -12 C-3.4 -12 -1.4 -10.5 0 -8.4 C1.4 -10.5 3.4 -12 6 -12 C9.2 -12 12 -9.5 12 -6 C12 -2 9 2 0 9 Z";
const VST = 'stroke="#8B78A8" stroke-width="1.5" stroke-linejoin="round"';
const VEHICLE = {
  air: `<path class="acc" d="M-17 -5 L-25 -17 L-19 -17 L-8 -5.5 Z" ${VST}/><path d="M-26 0 Q-26 -5 -18 -5.5 L10 -5.5 Q22 -5.5 28 0 Q22 5.5 10 5.5 L-18 5.5 Q-26 5 -26 0 Z" fill="#fff" ${VST}/><path class="acc" d="M-2 2 L-12 15 L-5 15 L9 2 Z" ${VST}/><path d="M17 -4.2 Q22 -3.6 24.5 -1 L17 -1 Z" fill="#BFE6FF"/>${[-9, -4, 1, 6, 11].map((x) => `<circle cx="${x}" cy="-1.6" r="1.4" fill="#BFE6FF"/>`).join("")}`,
  air2: `<path class="acc" d="M-31 -6 L-41 -21 L-34 -21 L-20 -6.5 Z" ${VST}/><path d="M-42 0 Q-42 -6 -32 -6.5 L22 -6.5 Q36 -6.5 44 0 Q36 6.5 22 6.5 L-32 6.5 Q-42 6 -42 0 Z" fill="#fff" ${VST}/><path class="acc" d="M-2 2.5 L-16 20 L-7 20 L12 2.5 Z" ${VST}/><path d="M30 -5 Q37 -4.2 40.5 -1 L30 -1 Z" fill="#BFE6FF"/>${[-24, -17, -10, -3, 4, 11, 18, 25].map((x) => `<circle cx="${x}" cy="-1.8" r="1.6" fill="#BFE6FF"/>`).join("")}`,
  drive: `<path d="M6 -4 L10 -11 L12.5 -11 L11.5 -4 Z" fill="#BFE6FF" ${VST}/><path class="acc" d="M-19 7 L-19 1 Q-19 -4 -13 -4 L9 -4 Q18 -3.5 20 2 L20 7 Z" ${VST}/><circle cx="18.6" cy="1.4" r="1.6" fill="#FFE28A"/><circle cx="-10" cy="7.5" r="4.6" fill="#5B4A6B"/><circle cx="-10" cy="7.5" r="1.8" fill="#fff"/><circle cx="11" cy="7.5" r="4.6" fill="#5B4A6B"/><circle cx="11" cy="7.5" r="1.8" fill="#fff"/>`,
  drive2: `<path d="M24 -4 L28 -11 L30.5 -11 L29.5 -4 Z" fill="#BFE6FF" ${VST}/><path class="acc" d="M-37 7 L-37 1 Q-37 -4 -31 -4 L27 -4 Q36 -3.5 38 2 L38 7 Z" ${VST}/><circle cx="36.6" cy="1.4" r="1.6" fill="#FFE28A"/><circle cx="-25" cy="7.5" r="4.8" fill="#5B4A6B"/><circle cx="-25" cy="7.5" r="1.9" fill="#fff"/><circle cx="26" cy="7.5" r="4.8" fill="#5B4A6B"/><circle cx="26" cy="7.5" r="1.9" fill="#fff"/>`,
  train: `<circle cx="10" cy="-18" r="3" fill="#fff" opacity=".9"/><circle cx="14" cy="-23" r="2.1" fill="#fff" opacity=".7"/><rect x="7" y="-13" width="5.5" height="8" rx="1.8" fill="#fff" ${VST}/><path class="acc" d="M14 -1 L21 4 L21 7 L14 7 Z" ${VST}/><rect class="acc" x="-19" y="-6" width="34" height="13" rx="5" ${VST}/><rect x="-14" y="-3" width="7" height="5.5" rx="1.8" fill="#BFE6FF"/><circle cx="-12" cy="7.5" r="4" fill="#5B4A6B"/><circle cx="-12" cy="7.5" r="1.6" fill="#fff"/><circle cx="0" cy="7.5" r="4" fill="#5B4A6B"/><circle cx="0" cy="7.5" r="1.6" fill="#fff"/><circle cx="11" cy="7.5" r="4" fill="#5B4A6B"/><circle cx="11" cy="7.5" r="1.6" fill="#fff"/>`,
  train2:
    `<path d="M-9 3 H1" stroke="#8B78A8" stroke-width="2.2" stroke-linecap="round"/><rect class="acc" x="-43" y="-5" width="34" height="12" rx="4.5" ${VST}/><rect x="-38" y="-2.5" width="7" height="5" rx="1.6" fill="#BFE6FF"/><rect x="-27" y="-2.5" width="7" height="5" rx="1.6" fill="#BFE6FF"/><circle cx="-35" cy="7.5" r="4" fill="#5B4A6B"/><circle cx="-35" cy="7.5" r="1.6" fill="#fff"/><circle cx="-17" cy="7.5" r="4" fill="#5B4A6B"/><circle cx="-17" cy="7.5" r="1.6" fill="#fff"/>` +
    `<circle cx="30" cy="-18" r="3" fill="#fff" opacity=".9"/><circle cx="34" cy="-23" r="2.1" fill="#fff" opacity=".7"/><rect x="27" y="-13" width="5.5" height="8" rx="1.8" fill="#fff" ${VST}/><path class="acc" d="M34 -1 L41 4 L41 7 L34 7 Z" ${VST}/><rect class="acc" x="1" y="-6" width="34" height="13" rx="5" ${VST}/><rect x="6" y="-3" width="7" height="5.5" rx="1.8" fill="#BFE6FF"/><circle cx="8" cy="7.5" r="4" fill="#5B4A6B"/><circle cx="8" cy="7.5" r="1.6" fill="#fff"/><circle cx="20" cy="7.5" r="4" fill="#5B4A6B"/><circle cx="20" cy="7.5" r="1.6" fill="#fff"/><circle cx="31" cy="7.5" r="4" fill="#5B4A6B"/><circle cx="31" cy="7.5" r="1.6" fill="#fff"/>`,
};
const SEAT = {
  air: { y: -4, xs: [-2] },
  drive: { y: -2, xs: [-4] },
  train: { y: -4, xs: [-7] },
  air2: { y: -4.5, xs: [14, -24] },
  drive2: { y: -2, xs: [4, -23] },
  train2: { y: -3.5, xs: [13, -27] },
};
