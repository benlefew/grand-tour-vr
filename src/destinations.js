// Every place you can visit. This file is pure data: the app, the star map and
// the voiceover generator (tools/make_voiceover.py) all read from it.
//
// say:    narration, one caption per string
// scans:  three features to point at and scan. Planets use lat/lon in degrees
//         (east positive); everything else uses `at`, in object radii.
// scene:  which builder in src/scenes makes it, plus that builder's settings.
//
// Landings are in landings.js and are joined on at the end of this file.

import { LANDINGS, TRIPS } from './landings.js';
import { LOCKED } from './edition.js';
import { ROOM } from './sizes.js';
import { FINALE } from './finale.js';

export const GROUPS = [
  { id: 'planets', title: 'Planets' },
  { id: 'neighbors', title: 'Sun, Moon and Pluto' },
  { id: 'stars', title: 'Stars' },
  { id: 'holes', title: 'Black holes' },
  { id: 'deep', title: 'Deep space' },
];

export const DESTINATIONS = [
  {
    "id": "earth",
    "group": "planets",
    "name": "Earth",
    "kind": "Rocky planet",
    "color": "#7fb6e6",
    "stats": [
      [
        "Diameter",
        "12,742 km (7,918 mi)"
      ],
      [
        "Distance from Sun",
        "150 million km"
      ],
      [
        "Year",
        "365.25 days"
      ],
      [
        "Day",
        "23 h 56 min"
      ],
      [
        "Average temperature",
        "15 °C (59 °F)"
      ],
      [
        "Moons",
        "1"
      ]
    ],
    "say": [
      "This is home. Every person who has ever lived, lived here.",
      "Earth is the only place in the universe where we know that life exists.",
      "It formed about four and a half billion years ago, and life appeared surprisingly early, at least three and a half billion years ago.",
      "Look at the thin blue line along the edge. That is the entire atmosphere. If Earth were the size of an apple, the air would be about as thick as the skin.",
      "Liquid water covers seventy-one percent of the surface, and deep below, a churning core of molten iron creates the magnetic field that shields us from the solar wind.",
      "Astronauts who see this view often describe a deep shift in how they think about our planet. They call it the overview effect."
    ],
    "scans": [
      {
        "id": "air",
        "name": "The atmosphere",
        "lat": 62,
        "lon": -100,
        "text": [
          "Sunlight scatters off air molecules, and blue light scatters most. That is why the sky is blue.",
          "Three quarters of all the air lies within about eleven kilometers of the ground."
        ]
      },
      {
        "id": "lights",
        "name": "City lights",
        "lat": 40,
        "lon": -76,
        "face": 58,
        "text": [
          "On the night side you can see us.",
          "These are real city lights, recorded by satellite. They trace coastlines, highways and rivers, and they show where billions of people live."
        ]
      },
      {
        "id": "ocean",
        "name": "The Pacific Ocean",
        "lat": 5,
        "lon": -150,
        "text": [
          "The Pacific alone is larger than all of the land on Earth combined.",
          "Only about a quarter of the global sea floor has been mapped in detail. We have better maps of the surface of Mars."
        ]
      }
    ],
    "scene": {
      "type": "planet",
      "map": "earth_day",
      "night": "earth_night",
      "clouds": "earth_clouds",
      "spec": true,
      "tilt": 0.2,
      "sunFrom": [
        -0.88,
        0.1,
        0.46
      ],
      "sunAU": 1,
      "yaw": -125,
      "moon": true,
      "atmo": {
        "color": [
          0.24,
          0.5,
          1
        ],
        "height": 0.022,
        "strength": 1,
        "mie": 0.25
      }
    }
  },
  {
    "id": "mars",
    "group": "planets",
    "name": "Mars",
    "kind": "Rocky planet",
    "color": "#e07b4c",
    "stats": [
      [
        "Diameter",
        "6,779 km (4,212 mi)"
      ],
      [
        "Distance from Sun",
        "228 million km"
      ],
      [
        "Year",
        "687 Earth days"
      ],
      [
        "Day",
        "24 h 37 min"
      ],
      [
        "Average temperature",
        "-63 °C (-81 °F)"
      ],
      [
        "Gravity",
        "38% of Earth"
      ]
    ],
    "say": [
      "Welcome to Mars, the red planet.",
      "Its color is rust. Iron in the dust has reacted with oxygen, and winds have spread that dust across the whole world.",
      "Mars is about half as wide as Earth, and its air is less than one percent as thick, far too thin to breathe.",
      "But it was not always like this. Dry riverbeds, deltas and lake beds show that billions of years ago, water flowed here.",
      "Mars has the tallest volcano and one of the largest canyons in the solar system, and you can see both from here.",
      "So far, every resident of Mars has been a robot. It may be the first other planet that humans walk on."
    ],
    "scans": [
      {
        "id": "olympus",
        "name": "Olympus Mons",
        "lat": 18.65,
        "lon": -133.8,
        "text": [
          "Olympus Mons is the tallest volcano known in the solar system, about twenty-two kilometers high. That is two and a half times the height of Mount Everest.",
          "It is as wide as the state of Arizona, with slopes so gentle that, standing on it, you could not see that you were on a mountain."
        ]
      },
      {
        "id": "valles",
        "name": "Valles Marineris",
        "lat": -12,
        "lon": -70,
        "text": [
          "This canyon system is about four thousand kilometers long and up to seven kilometers deep.",
          "On Earth, it would stretch across the entire United States. It probably began as a crack, when the crust was pulled apart."
        ]
      },
      {
        "id": "jezero",
        "name": "Jezero Crater",
        "lat": 18.4,
        "lon": 77.5,
        "text": [
          "More than three and a half billion years ago, a river poured into this crater and formed a lake.",
          "NASA's Perseverance rover landed here in February twenty twenty-one, to search the old river delta for signs of ancient microbes."
        ]
      }
    ],
    "scene": {
      "type": "planet",
      "map": "mars",
      "tilt": 0.12,
      "sunAU": 1.52,
      "yaw": -100,
      "relief": 1.2,
      "atmo": {
        "color": [
          0.85,
          0.55,
          0.36
        ],
        "height": 0.014,
        "strength": 0.35,
        "mie": 0.8
      }
    }
  },
  {
    "id": "jupiter",
    "group": "planets",
    "name": "Jupiter",
    "kind": "Gas giant",
    "color": "#e0b48c",
    "stats": [
      [
        "Diameter",
        "139,820 km (86,881 mi)"
      ],
      [
        "Distance from Sun",
        "778 million km"
      ],
      [
        "Year",
        "11.9 Earth years"
      ],
      [
        "Day",
        "9 h 56 min"
      ],
      [
        "Cloud tops",
        "-110 °C (-166 °F)"
      ],
      [
        "Mass",
        "318 Earths"
      ]
    ],
    "say": [
      "Jupiter, the giant of the solar system.",
      "Eleven Earths would fit side by side across its face, and it holds more than twice as much mass as all the other planets put together.",
      "There is no ground to stand on. Jupiter is mostly hydrogen and helium, and the gas simply grows denser and hotter as you fall.",
      "Deep inside, the pressure is so extreme that hydrogen behaves like a liquid metal, and drives the strongest magnetic field of any planet.",
      "It also spins faster than any other planet. A day here lasts less than ten hours, and that rapid spin stretches the clouds into bands.",
      "The bright points beside it are its four largest moons. Galileo spotted them in sixteen ten, and they helped to prove that not everything circles the Earth."
    ],
    "scans": [
      {
        "id": "spot",
        "name": "Great Red Spot",
        "lat": -22.5,
        "lon": -108,
        "text": [
          "The Great Red Spot is a storm wider than the entire Earth.",
          "Astronomers have followed it for at least one hundred and ninety years. It has been shrinking, and nobody knows for certain how long it will last."
        ]
      },
      {
        "id": "bands",
        "name": "Cloud bands",
        "lat": 9,
        "lon": -76,
        "text": [
          "The pale zones are rising gas, topped with ammonia ice. The dark belts are where the gas sinks again.",
          "NASA's Juno spacecraft discovered that these jet streams reach about three thousand kilometers down."
        ]
      },
      {
        "id": "europa",
        "name": "Europa",
        "moon": "europa",
        "text": [
          "Under Europa's shell of ice lies a salty ocean, which may hold twice as much water as all of Earth's oceans.",
          "That makes it one of the best places to look for life. The Europa Clipper spacecraft is on its way, and arrives in twenty thirty."
        ]
      }
    ],
    "scene": {
      "type": "planet",
      "map": "jupiter",
      "gas": {
        "flow": 1,
        "vortex": [
          0.2,
          0.375,
          0.034,
          0.036
        ]
      },
      "oblate": 0.065,
      "tilt": 0.054,
      "sunAU": 5.2,
      "yaw": -98,
      "spin": 0.02,
      "moons": [
        {
          "id": "io",
          "map": "io",
          "r": 0.05,
          "at": [
            1.38,
            -0.7,
            0.13
          ]
        },
        {
          "id": "europa",
          "map": "europa",
          "r": 0.045,
          "at": [
            -0.78,
            -0.35,
            0.95
          ]
        },
        {
          "id": "ganymede",
          "map": "ganymede",
          "r": 0.07,
          "at": [
            2,
            0.24,
            -0.5
          ]
        },
        {
          "id": "callisto",
          "map": "callisto",
          "r": 0.066,
          "at": [
            -2.3,
            -0.63,
            -0.8
          ]
        }
      ]
    }
  },
  {
    "id": "saturn",
    "group": "planets",
    "name": "Saturn",
    "kind": "Gas giant",
    "color": "#e6cf9c",
    "stats": [
      [
        "Diameter",
        "116,460 km (72,367 mi)"
      ],
      [
        "Distance from Sun",
        "1.4 billion km"
      ],
      [
        "Year",
        "29.4 Earth years"
      ],
      [
        "Day",
        "10 h 33 min"
      ],
      [
        "Cloud tops",
        "-140 °C (-220 °F)"
      ],
      [
        "Ring span",
        "280,000 km"
      ]
    ],
    "say": [
      "This is Saturn, the jewel of the solar system.",
      "Its rings stretch two hundred and eighty thousand kilometers from edge to edge, yet in most places they are only about ten meters thick.",
      "If you built a model of the rings one kilometer wide, it would be far thinner than a sheet of paper.",
      "They are made of countless pieces of nearly pure water ice, from grains of dust to chunks as big as a house, each one on its own orbit.",
      "The planet itself is a giant ball of hydrogen and helium, so light for its size that its average density is lower than water.",
      "More than two hundred and ninety moons have been found here, more than around any other planet.",
      "Look for the shadow that Saturn casts across its own rings."
    ],
    "scans": [
      {
        "id": "cassini",
        "name": "Cassini Division",
        "at": [
          1.45,
          0,
          1.36
        ],
        "ring": true,
        "text": [
          "This dark gap is the Cassini Division, about forty-eight hundred kilometers wide.",
          "The little moon Mimas made it. Ice in this zone orbits exactly twice for each orbit of Mimas, and those repeated tugs sweep most of it away."
        ]
      },
      {
        "id": "hexagon",
        "name": "The Hexagon",
        "lat": 80,
        "lon": 0,
        "text": [
          "Around the north pole, a jet stream flows in the shape of a hexagon.",
          "Each side is wider than the Earth. Similar shapes have been made in spinning tanks of water in the laboratory, but nothing else like it has been seen on any planet."
        ]
      },
      {
        "id": "enceladus",
        "name": "Enceladus",
        "moon": "enceladus",
        "text": [
          "Tiny Enceladus sprays jets of water ice into space through cracks near its south pole.",
          "The Cassini spacecraft flew straight through them, and found salt, organic molecules and phosphorus, the ingredients for life, from a hidden ocean below."
        ]
      }
    ],
    "scene": {
      "type": "planet",
      "map": "saturn",
      "gas": {
        "flow": 0.35
      },
      "oblate": 0.098,
      "tilt": 0.42,
      "roll": 0.16,
      "sunAU": 9.6,
      "yaw": 0,
      "spin": 0.02,
      "rings": "saturn",
      "distance": 3.1,
      "moons": [
        {
          "id": "enceladus",
          "map": "enceladus",
          "r": 0.03,
          "at": [
            -0.9,
            0.585,
            1.41
          ]
        },
        {
          "id": "titan",
          "map": "titan",
          "r": 0.055,
          "at": [
            3.2,
            0.75,
            -0.9
          ]
        }
      ]
    }
  },
  {
    "id": "moon",
    "group": "neighbors",
    "name": "The Moon",
    "kind": "Earth's moon",
    "color": "#d6d3cc",
    "stats": [
      [
        "Diameter",
        "3,474 km (2,159 mi)"
      ],
      [
        "Distance from Earth",
        "384,400 km"
      ],
      [
        "Orbit",
        "27.3 days"
      ],
      [
        "Gravity",
        "17% of Earth"
      ],
      [
        "Temperature",
        "-173 to 127 °C"
      ],
      [
        "Visitors",
        "12 have walked here"
      ]
    ],
    "say": [
      "This is the Moon, the only other world where humans have stood.",
      "It probably formed about four and a half billion years ago, when an object the size of Mars slammed into the young Earth, and the debris gathered in orbit.",
      "The dark patches are called seas, but they are plains of ancient lava that filled giant craters.",
      "The Moon turns once for each trip around the Earth, so we always see the same face. Turn it with your controller to see the far side, which nobody had seen until nineteen fifty-nine.",
      "Its gravity raises our ocean tides, and helps to keep Earth's tilt, and so our seasons, steady.",
      "It is slowly leaving us, by almost four centimeters every year."
    ],
    "scans": [
      {
        "id": "apollo",
        "name": "Tranquility Base",
        "lat": 0.67,
        "lon": 23.47,
        "text": [
          "On July twentieth, nineteen sixty-nine, Neil Armstrong and Buzz Aldrin landed here in the Sea of Tranquility.",
          "With no wind and no rain, their footprints could last for millions of years."
        ]
      },
      {
        "id": "tycho",
        "name": "Tycho Crater",
        "lat": -43.3,
        "lon": -11.4,
        "text": [
          "Tycho is about eighty-five kilometers wide, and only about one hundred and eight million years old. Dinosaurs were alive when it formed.",
          "Its bright rays of debris reach across much of the near side, and you can see them from Earth with binoculars."
        ]
      },
      {
        "id": "south",
        "name": "South Pole",
        "lat": -84,
        "lon": 10,
        "text": [
          "Craters near the south pole have been in shadow for billions of years, and they are among the coldest places ever measured in the solar system.",
          "They hold water ice, which future crews could turn into drinking water, air and rocket fuel."
        ]
      }
    ],
    "scene": {
      "type": "planet",
      "map": "moon",
      "tilt": 0.03,
      "sunFrom": [
        -0.58,
        0.26,
        0.78
      ],
      "sunAU": 1,
      "gain": 3,
      "yaw": 0,
      "relief": 1.2,
      "spin": 0.002,
      "earthInSky": true
    }
  },
  {
    "id": "betelgeuse",
    "group": "stars",
    "name": "Betelgeuse",
    "kind": "Red supergiant star",
    "color": "#ff8a4a",
    "stats": [
      [
        "Distance",
        "about 600 light-years"
      ],
      [
        "Diameter",
        "about 760 Suns"
      ],
      [
        "Mass",
        "about 15 to 19 Suns"
      ],
      [
        "Surface",
        "3,300 °C (6,000 °F)"
      ],
      [
        "Age",
        "about 10 million years"
      ],
      [
        "Constellation",
        "Orion"
      ]
    ],
    "say": [
      "This monster is Betelgeuse, the red shoulder of Orion.",
      "It is a red supergiant. If it took the place of our Sun, it would swallow Mercury, Venus, Earth and Mars, and reach out past the asteroid belt.",
      "Its outer layers are so puffed up that they are far thinner than the air you breathe.",
      "Betelgeuse is only about ten million years old, but it is already near the end. Massive stars burn bright and die young.",
      "Some day, probably within the next hundred thousand years, its core will collapse and it will explode as a supernova.",
      "When that light reaches Earth, it will rival the Moon, and people will see it in broad daylight. We are far enough away to be perfectly safe."
    ],
    "scans": [
      {
        "id": "cells",
        "name": "Giant bubbles",
        "at": [
          0.28,
          0.3,
          0.91
        ],
        "text": [
          "The surface of Betelgeuse boils in cells so huge that only a few cover the whole star.",
          "A single one can be larger than the entire orbit of the Earth. They make the star lumpy, uneven and constantly changing."
        ]
      },
      {
        "id": "dust",
        "name": "The Great Dimming",
        "at": [
          -0.55,
          -0.62,
          0.62
        ],
        "text": [
          "In late twenty nineteen, Betelgeuse suddenly lost more than half of its brightness, and many people wondered if it was about to explode.",
          "In fact, it had coughed out a huge cloud of gas, which cooled into dust and hid part of the star."
        ]
      },
      {
        "id": "stuff",
        "name": "Element factory",
        "at": [
          0.62,
          -0.52,
          0.6
        ],
        "text": [
          "Stars like this forge carbon, oxygen and silicon in their cores, and scatter them when they explode.",
          "Most of the oxygen in your lungs was made inside massive stars that died before the Sun was born."
        ]
      }
    ],
    "scene": {
      "type": "star",
      "temp": 3500,
      "tint": [
        1,
        0.36,
        0.12
      ],
      "cells": 3.2,
      "spots": 0,
      "corona": 0.8,
      "prominences": 0,
      "bright": 0.95,
      "lumpy": 0.05,
      "dust": [
        -0.55,
        -0.62,
        0.62
      ]
    }
  },
  {
    "id": "m87",
    "group": "holes",
    "name": "M87*",
    "kind": "Giant black hole with a jet",
    "color": "#ffac5e",
    "stats": [
      [
        "Distance",
        "54 million light-years"
      ],
      [
        "Mass",
        "6.5 billion Suns"
      ],
      [
        "Event horizon",
        "38 billion km across"
      ],
      [
        "Jet",
        "over 3,000 light-years long"
      ],
      [
        "Host galaxy",
        "Messier 87"
      ],
      [
        "First image",
        "April 2019"
      ]
    ],
    "say": [
      "This is the first black hole that humanity ever photographed.",
      "It sits in the heart of the galaxy Messier eighty-seven, fifty-four million light-years from Earth, and it has the mass of six and a half billion Suns.",
      "It is so large that our whole solar system, all the way out to Pluto, would fit inside the event horizon with room to spare.",
      "To take that picture in twenty seventeen, astronomers linked radio telescopes across the planet, to act as one telescope the size of the Earth.",
      "The blazing column is a jet. Magnetic fields catch some of the infalling matter, and fling it away at almost the speed of light.",
      "The light you see left this place when the age of the dinosaurs was only recently over."
    ],
    "scans": [
      {
        "id": "jet",
        "name": "The jet",
        "at": [
          0.6,
          7.5,
          0
        ],
        "text": [
          "The jet reaches thousands of light-years into space, far enough to leave the center of its galaxy.",
          "An astronomer named Heber Curtis first noticed it in nineteen eighteen. He described a curious straight ray, and had no idea what it was."
        ]
      },
      {
        "id": "ring",
        "name": "The famous ring",
        "at": [
          -3.4,
          -1.6,
          0.6
        ],
        "text": [
          "In the famous photograph, this glow appears as a blurry orange ring.",
          "It was like reading a newspaper in New York from a café in Paris. The dark center matched the size that Einstein's theory predicts."
        ]
      },
      {
        "id": "horizon",
        "name": "Point of no return",
        "at": [
          0,
          0,
          0.3
        ],
        "text": [
          "For a black hole this large, crossing the horizon would feel like nothing at all. The tides there are gentler than on the surface of the Earth.",
          "But there would be no way back. Every path inside leads toward the center."
        ]
      }
    ],
    "scene": {
      "type": "blackhole",
      "inner": 3,
      "outer": 10,
      "temp": 4200,
      "tilt": 0.36,
      "roll": 0.1,
      "bright": 0.85,
      "distance": 24,
      "sky": 0.22,
      "jet": true
    }
  },
  {
    "id": "pillars",
    "group": "deep",
    "name": "Pillars of Creation",
    "kind": "Star-forming nebula",
    "color": "#d9a86c",
    "stats": [
      [
        "Distance",
        "6,500 light-years"
      ],
      [
        "Tallest pillar",
        "about 4 light-years"
      ],
      [
        "Host nebula",
        "Eagle Nebula (M16)"
      ],
      [
        "Made of",
        "Cold hydrogen and dust"
      ],
      [
        "Constellation",
        "Serpens"
      ],
      [
        "Age of nearby stars",
        "1 to 2 million years"
      ]
    ],
    "say": [
      "You are floating in front of the Pillars of Creation, deep inside the Eagle Nebula.",
      "These towers of cold gas and dust are so big that light needs about four years to travel from the bottom of the tallest one to its top.",
      "New stars are being born inside. Gravity pulls clumps of gas together, until they grow hot enough to ignite.",
      "The light that shapes them comes from a cluster of young, massive stars above. Their fierce radiation is slowly boiling the pillars away.",
      "The view is built from a real Hubble Space Telescope photograph, given depth so that you can move around in front of it.",
      "The colors show chemistry. In the original image, green is hydrogen, red is sulfur, and blue is oxygen."
    ],
    "scans": [
      {
        "id": "tip",
        "name": "Stellar nursery",
        "at": [
          -0.19,
          0.74,
          0.12
        ],
        "text": [
          "The fingers at the tips are dense knots of gas, each one wider than our whole solar system.",
          "Some of them hide newborn stars. The James Webb Space Telescope can look through the dust and see them glowing red."
        ]
      },
      {
        "id": "edge",
        "name": "Evaporating gas",
        "at": [
          0.22,
          0.42,
          0.12
        ],
        "text": [
          "The ghostly glow along the edges is gas streaming off into space, as ultraviolet light heats the surface.",
          "In a few million years, the pillars will probably be gone."
        ]
      },
      {
        "id": "us",
        "name": "Our own beginning",
        "at": [
          -0.32,
          -0.2,
          0.2
        ],
        "text": [
          "Our Sun was probably born in a cloud like this one, together with many sister stars.",
          "They drifted apart billions of years ago. Astronomers are still searching for them."
        ]
      }
    ],
    "scene": {
      "type": "nebula",
      "variant": "pillars"
    }
  },
];

/** Where the tour starts: your own small ship, with the star map aboard. */
export const SHIP = {
  id: 'ship', group: 'ship', name: 'Your ship', kind: 'High above Earth', color: '#f0b070', stats: [], scans: [],
  say: [
  "Welcome aboard. This little ship is where your grand tour begins.",
  "The glowing map in front of you shows the universe. In this demo, eight places are open. The ones with a lock are waiting for you in the full game.",
  "Choose any open place, and I will take you there.",
  "You can also land on the Moon and on Mars, or dive into the clouds of Saturn.",
  "Come back to the ship whenever you like. So, where shall we go first?"
],
  again: ['Welcome back aboard. Where would you like to go next?'],
  scene: { type: 'ship', wind: [0.03, 210] },
};

/**
 * Places you can go on to from a destination: down to its surface, to one of its
 * moons, or on one of the special trips. They come in the order they are offered.
 * `key` is what the save file and the shelf of souvenirs call them.
 */
for (const d of DESTINATIONS) d.trips = [];
const add = (key, id, t, type) => { const d = DESTINATIONS.find((x) => x.id === (t.of ?? key)); d.trips.push({ group: d.group, color: d.color, back: t.of ? `Back to ${d.name}` : 'Back to orbit', ...t, key, id, base: d, scans: [], landing: type === 'surface', scene: { type, ...t.scene } }); };
for (const [key, l] of Object.entries(LANDINGS)) add(key, `${key}-land`, { short: l.scene.air ? 'Dive' : 'Land', ...l }, 'surface');
for (const [key, t] of Object.entries(TRIPS)) add(key, key, t, t.scene.type);

/** Everything on the star map, in order: the places you can visit, and in the demo the locked ones too. */
export const PLACES = [...DESTINATIONS];
for (const l of LOCKED) PLACES.splice(l.at, 0, { ...l, locked: true, stats: [], scans: [], trips: [] });

export const ALL_TRIPS = DESTINATIONS.flatMap((d) => d.trips);
if (FINALE) FINALE.base = SHIP;
export const BY_ID = Object.fromEntries([...DESTINATIONS, SHIP, ...(ROOM.locked ? [] : [ROOM]), ...(FINALE ? [FINALE] : []), ...ALL_TRIPS].map((d) => [d.id, d]));
export const TOTAL_SCANS = DESTINATIONS.reduce((n, d) => n + d.scans.length, 0);
export const TOTAL_LANDINGS = ALL_TRIPS.filter((t) => t.landing).length;

/** Every narration clip as [file name, lines], and sometimes the seconds of quiet after each line. */
export const CLIPS = [['ship', SHIP.say], ['ship-again', SHIP.again], ...(ROOM.locked ? [] : [['sizes', ROOM.say], ['sizes-again', ROOM.again], ...ROOM.pairs.map((p) => [`sizes-${p.id}`, p.text])]), ...(FINALE ? [['finale', FINALE.say, FINALE.rests], ['finale-end', FINALE.end]] : []), ...DESTINATIONS.flatMap((d) => [[d.id, d.say], ...d.scans.map((s) => [`${d.id}-${s.id}`, s.text]), ...d.trips.flatMap((t) => [[t.id, t.say], ...(t.end ? [[`${t.id}-end`, t.end]] : [])])])];
