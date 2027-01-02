// The landings and trips in the demo.
export const LANDINGS = {
  "mars": {
    "button": "Land on Mars",
    "name": "Mars, on the ground",
    "kind": "An ancient lake bed, like Jezero Crater",
    "stats": [
      [
        "Gravity",
        "38% of Earth"
      ],
      [
        "A 70 kg person would feel like",
        "26 kg"
      ],
      [
        "Temperature",
        "-83 to -20 °C"
      ],
      [
        "Air pressure",
        "Under 1% of Earth"
      ],
      [
        "The Sun looks",
        "Two-thirds as wide"
      ],
      [
        "Visitors so far",
        "Only robots"
      ]
    ],
    "say": [
      "You are standing on Mars, on a plain modeled on Jezero Crater, where the Perseverance rover landed in twenty twenty-one.",
      "More than three billion years ago, this crater held a lake. A river flowed in and built a delta. The layered hill ahead is like the remains of one.",
      "The ground is red because it is rusty. The dust contains iron that has combined with oxygen.",
      "Look toward the Sun. On Mars, the daytime sky is butterscotch, but the glow around the Sun is blue, because the fine dust bends blue light toward you.",
      "The first powered flight on another planet happened here too. A small helicopter named Ingenuity took off seventy-two times."
    ],
    "ground": {
      "g": 3.72,
      "air": 0.02,
      "sound": 240,
      "bounce": 0.25,
      "rock": {
        "density": 2800,
        "colors": [
          "#5c3a28",
          "#8a5436"
        ]
      }
    },
    "souvenir": {
      "name": "Jar of Mars dust",
      "note": "Red because the iron in it has rusted."
    },
    "scene": {
      "sun": [
        1,
        0.9,
        0.76
      ],
      "power": 3.2,
      "fill": 0.95,
      "dust": [
        0.95,
        0.72,
        0.52
      ],
      "gust": 0.8,
      "wind": [
        0.03,
        520
      ],
      "ship": [
        -7.7,
        -17.4,
        -2.48
      ],
      "view": [
        -0.21,
        0.07
      ]
    }
  },
  "saturn": {
    "button": "Dive into Saturn's clouds",
    "name": "Saturn, in the clouds",
    "kind": "There is no ground here",
    "stats": [
      [
        "Gravity",
        "7% more than Earth"
      ],
      [
        "A 70 kg person would feel like",
        "75 kg"
      ],
      [
        "Temperature",
        "-139 °C at this height"
      ],
      [
        "Air pressure",
        "About the same as Earth"
      ],
      [
        "The Sun looks",
        "One-tenth as wide"
      ],
      [
        "Visitors so far",
        "One, Cassini, in 2017"
      ]
    ],
    "say": [
      "You are floating above the clouds of Saturn. Like Jupiter, it is made of gas, with no surface to land on.",
      "Look up. The rings arch right across the sky, tens of thousands of kilometers wide, and in most places only about ten meters thick.",
      "The gap in the arch is the Cassini Division. It is wide enough to roll the Moon through.",
      "Near the equator, the winds around you could reach eighteen hundred kilometers per hour.",
      "In twenty seventeen, the Cassini spacecraft ended its mission by diving into these clouds, sending back data until its final minute."
    ],
    "ground": {
      "g": 10.4,
      "air": 0.19,
      "clouds": {
        "warm": 134,
        "cp": 12600
      }
    },
    "souvenir": {
      "name": "Flask of Saturn cloud",
      "note": "Ammonia ice again, under a golden haze."
    },
    "scene": {
      "sun": [
        1,
        0.88,
        0.66
      ],
      "power": 2.7,
      "fill": 0.9,
      "air": {
        "toward": 90,
        "below": 0.3,
        "turn": 22,
        "sway": [
          0.08,
          0.008,
          0.4
        ]
      },
      "ship": [
        9.5,
        -25,
        2.35,
        -0.6
      ],
      "view": [
        0,
        0.19
      ],
      "wind": [
        0.06,
        300
      ]
    }
  },
  "moon": {
    "button": "Land on the Moon",
    "name": "The Moon, on the ground",
    "kind": "Highlands near the south pole",
    "stats": [
      [
        "Gravity",
        "17% of Earth"
      ],
      [
        "A 70 kg person would feel like",
        "12 kg"
      ],
      [
        "Temperature",
        "50 °C in sunlight, -200 °C in deep shade"
      ],
      [
        "Air pressure",
        "Almost none"
      ],
      [
        "The Sun looks",
        "The same as from Earth"
      ],
      [
        "Visitors so far",
        "12 people, 1969 to 1972"
      ]
    ],
    "say": [
      "You are standing on the Moon, in the highlands near its south pole.",
      "That is Earth, low above the horizon. From here it looks almost four times as wide as the Moon does from home, and it hardly moves. It never rises or sets.",
      "Near the pole, the Sun only skims along the horizon, so every rock and mountain throws a very long shadow.",
      "Your footprints could last for millions of years. There is no wind or rain to wipe them away, only the slow drizzle of tiny meteorites.",
      "Some craters near here have not seen sunlight for billions of years, and they hold frozen water. That is why future crews hope to land in this region."
    ],
    "ground": {
      "g": 1.62,
      "bounce": 0.15,
      "rock": {
        "density": 2700,
        "colors": [
          "#6a6864",
          "#8e8b85"
        ]
      }
    },
    "souvenir": {
      "name": "Moon rock",
      "note": "Apollo astronauts brought home 382 kilograms of rock and soil like this."
    },
    "scene": {
      "sun": [
        1,
        0.985,
        0.96
      ],
      "power": 13.5,
      "fill": 0.7,
      "earth": [
        -0.2,
        0.267,
        -0.943
      ],
      "stars": 0.3,
      "ship": [
        -11.5,
        -19.9,
        -2.23
      ],
      "view": [
        -0.1,
        0.1
      ]
    }
  }
};

export const TRIPS = {};
