import { buildPlanet } from './planet.js';
import { buildStar } from './star.js';
import { buildBlackHole } from './blackhole.js';
import { buildNebula } from './nebula.js';
import { buildSurface } from './surface.js';
import { buildShip } from '../ship.js';

export const BUILD = { ship: buildShip, planet: buildPlanet, star: buildStar, blackhole: buildBlackHole, nebula: buildNebula, surface: buildSurface };
