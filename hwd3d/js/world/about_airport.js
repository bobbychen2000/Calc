// What the About sheet says about the airport itself (phase 4, W1; docs/phase4_design.md 10): one short line for each part, collected from the modules that draw it, each with its mark
// (measured or read; partly worked out; worked out or assumed). js/live/about.js shows them as the section "The airport".
import { SITE } from './site_model.js';
import * as terrain from './terrain.js'; import * as water from './water.js'; import * as tower from './tower.js'; import * as town from './town.js'; import * as signs from './signs.js';
import * as gear from './field_gear.js'; import * as ramp from './ramp_life.js'; import * as fences from './fences.js'; import * as buildings from '../live/buildings.js'; import * as markings from '../live/markings.js'; import * as lights from '../live/lights.js';

const PAVEMENT = [
  { what: 'Pavement', src: 'mixed', text: 'One measured surface for the picture and for the wheels: aerial photographs of five years (USDA NAIP, 2016 to 2024) and the laser survey. Under hangars and aircraft it is filled in. Disused taxiways are drawn as old asphalt and are not used.' },
  { what: 'Colour of the ground', src: 'mixed', text: 'The aerial photograph of May 2024, 0.6 m a pixel around the field. Cracks and patches of the asphalt come from the brightness of the laser survey of 2019. Grain and blades of grass finer than that are drawn.' },
];
const RAMPS = [
  { what: 'Aircraft on the ramps', src: 'mixed', text: 'Only aircraft that sent a signal in the time shown are drawn, so the ramps look emptier than they are. In reality many more stand tied down with everything switched off: on the aerial photograph of May 2024 an aircraft stands on 107 of the 286 places drawn here.' },
];
const TOWN_GAPS = [
  { what: 'Blocks without houses', src: 'mixed', text: 'Some blocks, most of them north and north-west of the airport, show trees and streets but no houses: OpenStreetMap has no outlines there yet, and none are made up.' },
];
export const isNew = () => SITE.ground === 'new' && SITE.buildings === 'new';
export const lines = () => [{ ABOUT: RAMPS }, terrain, { ABOUT: PAVEMENT }, water, buildings, tower, town, { ABOUT: TOWN_GAPS }, markings, signs, lights, gear, ramp, fences].flatMap(m => m.ABOUT || []);
const MARK = { obs: '', mixed: ' <span class="inf" title="partly worked out or assumed">partly inf</span>', inf: ' <span class="inf" title="worked out or assumed">inf</span>' };
export const airportHtml = () => `<h4>The airport</h4>
<ul>
${lines().map(l => `<li><b>${l.what}.</b>${MARK[l.src] || ''} ${l.text}</li>`).join('\n')}
</ul>`;
export const CREDITS = [
  'Heights, roofs, places of signs and lights: U.S. Geological Survey, 3D Elevation Program (laser survey CA_AlamedaCo_2_2021, flown August 2019, and 1/3 arc-second heights), public domain',
  'Water levels: NOAA station 9414688, San Leandro Marina. Outline of the outer Bay and of Lake Chabot: U.S. Census Bureau, TIGER 2025. Public domain',
  'Paint, pavement and parked aircraft: USDA NAIP photographs 2016 to 2024 (USDA Farm Production and Conservation Business Center, Geospatial Enterprise Operations), public domain',
  'Contains modified Copernicus Sentinel data 2024 to 2026 (hangars built since the photographs)',
];
