import type { Vec3, WorldLandmark } from './types';

/**
 * Unified 160 km x 160 km Giant Open-World Multi-Biome Continent (64-bit Floating Origin):
 * Distinct terrains genuinely far apart (12 km - 38 km) for real cross-country jet navigation!
 *
 *   - Sector A (Center 0, 0):       Grand Military Airbase · Runway 28 (2,539 m x 46 m, hdg 280°)
 *   - Sector B (5 km WNW):          Titan Mega Power Plant (-4,200, -3,200) & Valkyrie Hydro Dam (-5,350, -4,350)
 *   - Sector C (13 km East):        Ironwood Grand River Canyon (+12,500, -3,800) & Steel Arch Bridge
 *   - Sector D (15 km South):       USS Dwight D. Eisenhower (CVN-69) Carrier Strike Group (+2,400, +14,800)
 *   - Sector E (26 km NE):          Emerald Granite Mountains (+22,000, -14,000) — rugged 1,900 m alpine range
 *   - Sector F (29 km SW Coast):    Bayview Coastal Metropolis (-24,000, +16,500) — full Manhattan-scale skyscraper cityscape!
 *   - Sector G (30 km NW):          Boreal Snowy Mountains (-18,000, -24,000) — glacial winter snowfields & ridges
 *   - Sector H (35 km Far North):   Sentinel Snow-Capped Super-Peaks (+6,500, -34,000) — towering 3,800 m Himalayan massifs
 *   - Sector I (32 km SSW Ocean):   Caldera Volcano Island (-14,800, +28,500) & Emerald Bay Archipelago
 */
export const VAPO_FIELD_ELEVATION_M = 592;
export const RUNWAY_LENGTH_M = 2539;
export const RUNWAY_WIDTH_M = 46;
export const RUNWAY_HEADING_DEG = 280;
export const RUNWAY_HEADING_RAD = (RUNWAY_HEADING_DEG * Math.PI) / 180;

// Unit forward vector pointing down Runway 28 (heading 280°)
export const RWY28_FWD_X = Math.sin(RUNWAY_HEADING_RAD);   // -0.98480775
export const RWY28_FWD_Z = -Math.cos(RUNWAY_HEADING_RAD);  // -0.17364818

// Unit right vector perpendicular to Runway 28 (pointing North-Northeast, 010°)
export const RWY28_RIGHT_X = -RWY28_FWD_Z; // +0.17364818
export const RWY28_RIGHT_Z = RWY28_FWD_X;  // -0.98480775

// Initial yaw (YXZ Euler) so aircraft nose (-Z) aligns with Runway 28 (280°)
export const RWY28_YAW_RAD = -RUNWAY_HEADING_RAD + Math.PI * 2; // +80° = 1.3962634 rad

// Unified Giant World Distant Biome Coordinates (12 km - 38 km apart!)
export const POWER_PLANT_X = -4200;
export const POWER_PLANT_Z = -3200;
export const POWER_PLANT_Y = 16.0;

export const HYDRO_DAM_X = -5350;
export const HYDRO_DAM_Z = -4350;
export const HYDRO_RESERVOIR_Y = 114.0;

export const CANYON_BRIDGE_X = 12500;
export const CANYON_BRIDGE_Z = -3800;

export const MEGA_CARRIER_X = 2400;
export const MEGA_CARRIER_Z = 14800;
export const MEGA_CARRIER_DECK_Y = 20.0;

export const STRAIT_BRIDGE_X = 8800;
export const STRAIT_BRIDGE_Z = 11200;

export const METROPOLIS_X = -24000;
export const METROPOLIS_Z = 16500;
export const METROPOLIS_Y = 6.0;

export const HORIZON_CITY_X = 5600;
export const HORIZON_CITY_Z = 6200;
export const HORIZON_CITY_Y = 8.0;

export const GRANITE_MTS_X = 22000;
export const GRANITE_MTS_Z = -14000;

export const SNOWY_MTS_X = -18000;
export const SNOWY_MTS_Z = -24000;

export const SNOWCAP_PEAKS_X = 6500;
export const SNOWCAP_PEAKS_Z = -34000;

export const CALDERA_ISLAND_X = -14800;
export const CALDERA_ISLAND_Z = 28500;

export const EMERALD_ISLAND_X = -6800;
export const EMERALD_ISLAND_Z = 16200;

// Compact Dogfight Combat Cauldron (centers right between Airbase & Titan Mega Power Plant!)
export const DOGFIGHT_ARENA_CENTER_X = -1650;
export const DOGFIGHT_ARENA_CENTER_Z = -1250;
export const DOGFIGHT_ARENA_RADIUS_M = 5800;

export const WORLD_LANDMARKS: readonly WorldLandmark[] = [
  {
    id: 'airbase',
    name: 'CENTRAL AIRBASE · RWY 28',
    shortName: 'RWY28',
    x: 0,
    y: 0,
    z: 0,
    category: 'airbase',
    description: 'Home Fighter Base & Rearm Runway',
  },
  {
    id: 'plant',
    name: 'TITAN MEGA POWER PLANT',
    shortName: 'PLANT',
    x: POWER_PLANT_X,
    y: POWER_PLANT_Y + 95,
    z: POWER_PLANT_Z,
    category: 'plant',
    description: '4 Cooling Towers, Twin Reactors & Refinery',
  },
  {
    id: 'dam',
    name: 'VALKYRIE HYDRO DAM',
    shortName: 'DAM',
    x: HYDRO_DAM_X,
    y: HYDRO_RESERVOIR_Y,
    z: HYDRO_DAM_Z,
    category: 'plant',
    description: 'Alpine Concrete Arch Dam & Reservoir',
  },
  {
    id: 'canyon',
    name: 'IRONWOOD GRAND CANYON',
    shortName: 'CANYON',
    x: CANYON_BRIDGE_X,
    y: 135,
    z: CANYON_BRIDGE_Z,
    category: 'canyon',
    description: 'Deep Sandstone Gorge & Flyable Arch Bridge',
  },
  {
    id: 'carrier',
    name: 'USS EISENHOWER CVN-69',
    shortName: 'CVN69',
    x: MEGA_CARRIER_X,
    y: MEGA_CARRIER_DECK_Y,
    z: MEGA_CARRIER_Z,
    category: 'carrier',
    description: 'Nuclear Supercarrier Strike Group',
  },
  {
    id: 'bridge',
    name: 'EMERALD STRAIT BRIDGE',
    shortName: 'BRIDGE',
    x: STRAIT_BRIDGE_X,
    y: 55,
    z: STRAIT_BRIDGE_Z,
    category: 'bridge',
    description: 'Coastal Suspension Span & Headland',
  },
  {
    id: 'horizon_city',
    name: 'HORIZON CITY · SUNRISE BAY',
    shortName: 'HORIZON',
    x: HORIZON_CITY_X,
    y: 220,
    z: HORIZON_CITY_Z,
    category: 'city',
    description: 'Vibrant Coastal Downtown, Stadium & Ferris Wheel',
  },
  {
    id: 'city',
    name: 'BAYVIEW COASTAL METROPOLIS',
    shortName: 'CITY',
    x: METROPOLIS_X,
    y: 260,
    z: METROPOLIS_Z,
    category: 'city',
    description: 'Full High-Rise Downtown Skyline & Harbor',
  },
  {
    id: 'granite',
    name: 'GRANITE SPINE MOUNTAINS',
    shortName: 'MTNS',
    x: GRANITE_MTS_X,
    y: 1750,
    z: GRANITE_MTS_Z,
    category: 'mountain',
    description: 'Rugged Timberline Ridges & Granite Cliffs',
  },
  {
    id: 'snowy',
    name: 'BOREAL SNOWY MOUNTAINS',
    shortName: 'SNOWY',
    x: SNOWY_MTS_X,
    y: 2250,
    z: SNOWY_MTS_Z,
    category: 'snow',
    description: 'Sub-Arctic Snowfields & Glacial Valleys',
  },
  {
    id: 'peaks',
    name: 'SENTINEL SNOW-CAPPED PEAKS',
    shortName: 'PEAKS',
    x: SNOWCAP_PEAKS_X,
    y: 3450,
    z: SNOWCAP_PEAKS_Z,
    category: 'snow',
    description: 'Towering 3,800m Snow-Capped Alpine Massifs',
  },
  {
    id: 'volcano',
    name: 'CALDERA VOLCANO ISLAND',
    shortName: 'CALDERA',
    x: CALDERA_ISLAND_X,
    y: 780,
    z: CALDERA_ISLAND_Z,
    category: 'island',
    description: 'Oceanic Volcanic Crater & Turquoise Reef',
  },
];

export function headingDegFromForward(fx: number, fz: number): number {
  const deg = (Math.atan2(fx, -fz) * 180) / Math.PI;
  return ((deg % 360) + 360) % 360;
}

export function forwardFromYawPitch(yaw: number, pitch: number): Vec3 {
  const cp = Math.cos(pitch);
  return {
    x: -Math.sin(yaw) * cp,
    y: Math.sin(pitch),
    z: -Math.cos(yaw) * cp,
  };
}

export function worldToRunwayLocal(x: number, z: number): { along: number; cross: number } {
  const along = x * RWY28_FWD_X + z * RWY28_FWD_Z;
  const cross = x * RWY28_RIGHT_X + z * RWY28_RIGHT_Z;
  return { along, cross };
}

export function runwayLocalToWorld(along: number, cross: number): { x: number; z: number } {
  return {
    x: along * RWY28_FWD_X + cross * RWY28_RIGHT_X,
    z: along * RWY28_FWD_Z + cross * RWY28_RIGHT_Z,
  };
}

export function isOnRunway28(x: number, z: number, marginM = 6): boolean {
  const { along, cross } = worldToRunwayLocal(x, z);
  const halfLen = RUNWAY_LENGTH_M * 0.5 + 80;
  const halfWid = RUNWAY_WIDTH_M * 0.5 + marginM;
  return Math.abs(along) <= halfLen && Math.abs(cross) <= halfWid;
}

// Fast deterministic 2D gradient/value noise + domain-warped Swiss-erosion ridged fBm
function hash2(ix: number, iz: number): number {
  const h = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return h - Math.floor(h);
}

function valueNoise2(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

/**
 * 6-octave Swiss/Jordan domain-warped eroded ridged fBm:
 * Produces sharp knife-edge mountain arêtes, branching ridges, eroded valleys & cliff cirques.
 */
function erodedRidgedFbm(x: number, z: number, octaves = 5): number {
  const wx = (valueNoise2(x * 0.52 + 7.3, z * 0.52 - 4.1) - 0.5) * 0.68;
  const wz = (valueNoise2(x * 0.52 - 9.1, z * 0.52 + 5.7) - 0.5) * 0.68;
  const px = x + wx;
  const pz = z + wz;

  let sum = 0;
  let amp = 0.54;
  let freq = 1.0;
  let weight = 1.0;
  for (let i = 0; i < octaves; i++) {
    const rx = (px * 0.8 - pz * 0.6) * freq;
    const rz = (px * 0.6 + pz * 0.8) * freq;
    const n = valueNoise2(rx, rz);
    const ridge = 1 - Math.abs(n * 2 - 1);
    const sharpened = ridge * ridge * weight;
    sum += sharpened * amp;
    weight = Math.max(0.18, Math.min(1.0, sharpened * 1.65));
    freq *= 2.08;
    amp *= 0.49;
  }
  return sum;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Computes the meandering Southern Coastline Z-coordinate for any world X.
 * Gently curves southward toward the Bayview Metropolis peninsula on the West so the city sits
 * naturally on a dramatic coastal harbor, while opening a wide deep ocean bay to the South!
 */
export function getCoastlineZ(x: number): number {
  // West peninsula extends out around x = -24,000 for Bayview Coastal Metropolis
  const cityPeninsula = 8200 * Math.exp(-Math.pow((x - METROPOLIS_X) / 7200, 2));
  return (
    8200 +
    cityPeninsula +
    Math.sin(x * 0.00021) * 1450 +
    Math.cos(x * 0.00047 + 1.1) * 720 +
    Math.sin(x * 0.00105 - 0.6) * 280
  );
}

/**
 * Computes the meandering centerline Z-coordinate of the Eastern Ironwood Grand River Canyon (x > 3,400 m).
 */
export function getCanyonCenterZ(x: number): number {
  return (
    -3800 +
    Math.sin((x - CANYON_BRIDGE_X) * 0.00032) * 1450 +
    Math.cos((x - CANYON_BRIDGE_X) * 0.00072 + 0.5) * 420
  );
}

/**
 * Checks whether (x, z) is on the USS Eisenhower CVN-69 flight deck in the Unified Giant World.
 */
export function isOnMegaCarrierDeck(x: number, z: number, marginM = 8): boolean {
  const dx = Math.abs(x - MEGA_CARRIER_X);
  const dz = Math.abs(z - MEGA_CARRIER_Z);
  return dx <= CARRIER_BEAM_M * 0.5 + marginM && dz <= CARRIER_LENGTH_M * 0.5 + marginM;
}

/**
 * Returns local snow-coverage intensity (0..1) for any world coordinate — used by BOTH the
 * terrain shader and the World Map renderer so Snowy Mountains (-18km, -24km) and
 * Snow-Capped Peaks (+6.5km, -34km) look authentically alpine & glacial!
 */
export function getSnowRegionFactor(x: number, z: number, heightM: number): number {
  // Boreal Snowy Mountains region (NW): heavy snow even down into valleys & timberline
  const dSnowy = Math.hypot((x - SNOWY_MTS_X) / 14500, (z - SNOWY_MTS_Z) / 12000);
  const borealSnow = smoothstep(1.25, 0.35, dSnowy);

  // Far-North Sentinel Snow-Capped Super-Peaks: majestic snow-draped summits above 1,050m
  const dPeaks = Math.hypot((x - SNOWCAP_PEAKS_X) / 18000, (z - SNOWCAP_PEAKS_Z) / 15000);
  const alpineSnow = smoothstep(1.3, 0.4, dPeaks);

  const snowLineM = 1280 - borealSnow * 760 - alpineSnow * 260;
  return smoothstep(snowLineM - 160, snowLineM + 320, heightM);
}

/**
 * Continuous 160 km x 160 km Multi-Biome Open-World Elevation (meters).
 * Guarantees exact Y = 0 on Airbase RWY 28, graded Y = 16 m at Titan Mega Power Plant,
 * graded coastal harbor plateau Y = 6 m at Bayview Metropolis (-24 km, +16.5 km),
 * deep incised Grand River Canyon (+12.5 km E), Granite Mountains (+22 km NE),
 * Boreal Snowy Mountains (-18 km NW), towering 3,800 m Snow-Capped Super-Peaks (+6.5 km, -34 km N),
 * and deep Southern Ocean + Volcanic Archipelago!
 */
export function getTerrainHeight(x: number, z: number, includeCarrierDeck = false): number {
  if (includeCarrierDeck && isOnMegaCarrierDeck(x, z, 2)) {
    return MEGA_CARRIER_DECK_Y;
  }

  // 1. Airbase flat plateau around Runway 28 (exact Y = 0 across runway, taxiways & HAS apron)
  const { along, cross } = worldToRunwayLocal(x, z);
  const dAlong = Math.max(0, Math.abs(along) - 1850);
  const dCross = Math.max(0, Math.abs(cross) - 720);
  const flatDist = Math.hypot(dAlong, dCross);
  const airbaseFlatBlend = smoothstep(0, 1250, flatDist);

  // 2. Macro Tectonic Biomes spread genuinely far apart across 160 km x 160 km
  const ridgeBroad = erodedRidgedFbm(x * 0.000108 + 11.4, z * 0.000108 - 6.8, 5);
  const ridgeMid = erodedRidgedFbm(x * 0.00032 - 3.2, z * 0.00032 + 14.1, 4);
  const rollingHills = valueNoise2(x * 0.00024 + 2.1, z * 0.00024 - 8.3);
  // Multi-scale geological crag, serrated ridge arêtes & hydraulic erosion couloir channels!
  const rx1 = x * 0.80 - z * 0.60;
  const rz1 = x * 0.60 + z * 0.80;
  const rx2 = x * 0.54 + z * 0.84;
  const rz2 = -x * 0.84 + z * 0.54;
  const cragN1 = 1 - Math.abs(valueNoise2(rx1 * 0.00058 + 5.2, rz1 * 0.00058 - 3.9) * 2 - 1);
  const cragN2 = 1 - Math.abs(valueNoise2(rx2 * 0.00108 - 8.4, rz2 * 0.00108 + 6.1) * 2 - 1);
  const gullyN = 1 - Math.abs(valueNoise2(rx1 * 0.00165 + 1.7, rz1 * 0.00165 - 2.3) * 2 - 1);
  const ridgeCrag = cragN1 * cragN1 * 0.56 + cragN2 * cragN2 * 0.28 + Math.pow(gullyN, 3) * 0.16;
  // Carved radial hydraulic erosion flutes cut deeply into mid-to-upper mountain flanks
  const erosionCouloir = Math.pow(1 - Math.abs(valueNoise2(rx2 * 0.00135 + ridgeBroad * 1.4, rz2 * 0.00135 - ridgeMid * 1.2) * 2 - 1), 2.4);

  // A. Central & Foothill Rolling Highlands
  let h = 24 + rollingHills * 145 + ridgeBroad * 340 + ridgeMid * 112 + (ridgeCrag - 0.34) * 38;

  // B. Rugged Granite Spine Mountains (26 km NE around +22,000, -14,000) — sharp 1,100-2,050 m craggy peaks
  const dGranite = Math.hypot((x - GRANITE_MTS_X) / 14000, (z - GRANITE_MTS_Z) / 11500);
  const graniteMask = Math.exp(-dGranite * dGranite * 1.15);
  const graniteHorn = Math.pow(Math.max(0, ridgeBroad), 1.28);
  h += graniteMask * (440 + graniteHorn * 1360 + ridgeMid * 480 + ridgeCrag * 280 - (1 - erosionCouloir) * 145);

  // C. Boreal Snowy Mountains (30 km NW around -18,000, -24,000) — jagged 1,450-2,850 m glacial ridges & cirques
  const dSnowy = Math.hypot((x - SNOWY_MTS_X) / 15500, (z - SNOWY_MTS_Z) / 13000);
  const snowyMask = Math.exp(-dSnowy * dSnowy * 1.05);
  const snowyHorn = Math.pow(Math.max(0, ridgeBroad), 1.32);
  h += snowyMask * (710 + snowyHorn * 1820 + ridgeMid * 560 + ridgeCrag * 340 - (1 - erosionCouloir) * 190);

  // D. Sentinel Snow-Capped Super-Peaks (35 km Far North around +6,500, -34,000) — colossal 2,200-3,950 m Himalayan knife-edge massifs!
  const dPeaks = Math.hypot((x - SNOWCAP_PEAKS_X) / 19500, (z - SNOWCAP_PEAKS_Z) / 15500);
  const peaksMask = Math.exp(-dPeaks * dPeaks * 0.95);
  const peakSpire = Math.pow(Math.max(0, ridgeBroad), 1.44);
  const areteKnife = Math.pow(Math.max(0, ridgeMid), 1.35);
  h += peaksMask * (1080 + peakSpire * 2820 + areteKnife * 820 + ridgeCrag * 430 - (1 - erosionCouloir) * 240);

  // E. Outer Continental Rim Mountains beyond 44 km North so horizon stays dramatic everywhere
  const farNorthWall = smoothstep(-26000, -48000, z);
  h += farNorthWall * (680 + ridgeBroad * 1480 + ridgeCrag * 230);

  // F. Iconic Local Framing Ridges (4.5-9 km from airbase so Dogfight Arena has dramatic vertical backdrop)
  const northFoothill = Math.exp(
    -(Math.pow((x + 1200) / 5200, 2) + Math.pow((z + 7400) / 2800, 2)),
  );
  h += northFoothill * (255 + ridgeMid * 365 + ridgeCrag * 125);

  // 3. Southern Coastline & Deep Pelagic Ocean + Bayview Coastal Metropolis Peninsula!
  const coastZ = getCoastlineZ(x);
  const landMask = 1.0 - smoothstep(coastZ - 2600, coastZ + 950, z);
  const oceanDepth = smoothstep(coastZ - 150, coastZ + 2200, z);
  h = h * landMask - oceanDepth * 26.0;

  // 4. Bayview Coastal Metropolis Flat Harbor Plateau (-24,000, +16,500) — exact Y = 6.0 m for skyscraper footprint!
  const cityDx = (x - METROPOLIS_X) / 1950;
  const cityDz = (z - METROPOLIS_Z) / 2850;
  const cityEllip = Math.hypot(cityDx, cityDz);
  if (cityEllip < 1.85) {
    const cityFlat = 1.0 - smoothstep(0.75, 1.55, cityEllip);
    h = h * (1 - cityFlat) + METROPOLIS_Y * cityFlat;
  }

  // 4B. Horizon City · Sunrise Bay Coastal Downtown Plateau (+5,600, +6,200) — exact Y = 8.0 m (8.3 km SE of Runway 28!)
  const hcDx = (x - HORIZON_CITY_X) / 1180;
  const hcDz = (z - HORIZON_CITY_Z) / 1080;
  const hcEllip = Math.hypot(hcDx, hcDz);
  if (hcEllip < 1.78) {
    const hcFlat = 1.0 - smoothstep(0.76, 1.52, hcEllip);
    h = h * (1 - hcFlat) + HORIZON_CITY_Y * hcFlat;
  }

  // 5. Volcanic Archipelago Islands in the Southern Ocean (far out to sea!)
  // Island 1: Emerald Bay Lighthouse Island (-6,800, +16,200) — Na Pali Coast fluted basalt ridge spires & dramatic coves!
  const dIsl1 = Math.hypot((x - EMERALD_ISLAND_X) / 2150, (z - EMERALD_ISLAND_Z) / 1850);
  if (dIsl1 < 1.38) {
    const isl1Angle = Math.atan2(z - EMERALD_ISLAND_Z, x - EMERALD_ISLAND_X);
    // Deeply indented coastal coves & headlands (matched 1:1 in water shader sampleCoastalShallows!)
    const coastWarp = Math.sin(isl1Angle * 3.0 + 0.6) * 0.11 + Math.cos(isl1Angle * 5.0 - 0.9) * 0.055;
    const dIsl1W = dIsl1 + coastWarp;
    // Crisp coastal cliff rise from seabed so island rises into dramatic volcanic cliffs instead of a flat oval pancake
    const isl1Mask = smoothstep(1.16, 0.18, dIsl1W);
    const flutedRibs =
      Math.pow(0.5 + 0.5 * Math.sin(isl1Angle * 11.0 + ridgeMid * 3.6), 1.7) *
      smoothstep(1.10, 0.24, dIsl1W) *
      smoothstep(0.06, 0.34, dIsl1W);
    const twinPeakSpine =
      Math.exp(-Math.pow((x - (EMERALD_ISLAND_X - 540)) / 620, 2) - Math.pow((z - (EMERALD_ISLAND_Z + 220)) / 480, 2)) * 310 +
      Math.exp(-Math.pow((x - (EMERALD_ISLAND_X + 620)) / 560, 2) - Math.pow((z - (EMERALD_ISLAND_Z - 320)) / 440, 2)) * 225 +
      Math.exp(-Math.pow((x - (EMERALD_ISLAND_X - 60)) / 420, 2) - Math.pow((z - (EMERALD_ISLAND_Z - 580)) / 360, 2)) * 165;
    const isl1H =
      -18 +
      Math.pow(isl1Mask, 0.92) * (195 + ridgeMid * 215 + ridgeCrag * 165) +
      flutedRibs * 145 +
      twinPeakSpine * (0.68 + ridgeCrag * 0.52);
    h = Math.max(h, isl1H);
  }
  // Island 2: Caldera Volcano Island (-14,800, +28,500) — dramatic 1,380m craggy stratovolcano with sharp caldera rim & ravines!
  const dIsl2 = Math.hypot((x - CALDERA_ISLAND_X) / 3600, (z - CALDERA_ISLAND_Z) / 3400);
  if (dIsl2 < 1.38) {
    const radialAngle = Math.atan2(z - CALDERA_ISLAND_Z, x - CALDERA_ISLAND_X);
    const radialRavines =
      (0.5 + 0.5 * Math.sin(radialAngle * 13.0 + ridgeMid * 3.4)) *
      smoothstep(1.18, 0.24, dIsl2) *
      smoothstep(0.14, 0.34, dIsl2);
    const sharpRimRidge = Math.exp(-Math.pow((dIsl2 - 0.24) / 0.065, 2)) * (135 + ridgeCrag * 115);
    const volcanoCone =
      Math.pow(smoothstep(1.26, 0.08, dIsl2), 1.38) * (1320 + ridgeMid * 270) +
      radialRavines * 185 +
      ridgeCrag * smoothstep(1.12, 0.22, dIsl2) * 140 +
      sharpRimRidge;
    const craterCarve = Math.exp(-Math.pow(dIsl2 / 0.185, 2)) * 560;
    h = Math.max(h, -20 + volcanoCone - craterCarve);
  }
  // Island 3: East Strait Headland (+10,600, +12,600) — rugged cliff headland anchoring the Emerald Strait Bridge
  const dIsl3 = Math.hypot((x - 10600) / 1950, (z - 12600) / 1700);
  if (dIsl3 < 1.36) {
    const isl3Ang = Math.atan2(z - 12600, x - 10600);
    const isl3Mask = smoothstep(1.22, 0.14, dIsl3 + Math.sin(isl3Ang * 4.0) * 0.06);
    const isl3Flutes = (0.5 + 0.5 * Math.sin(isl3Ang * 7.0 + ridgeMid * 2.5)) * smoothstep(1.12, 0.28, dIsl3);
    h = Math.max(h, -16 + isl3Mask * (230 + ridgeMid * 185 + ridgeCrag * 95) + isl3Flutes * 78);
  }
  // Island 4: Far SE Tropical Atoll (+19,500, +22,400)
  const dIsl4 = Math.hypot((x - 19500) / 2850, (z - 22400) / 2600);
  if (dIsl4 < 1.35) {
    const atollRing = Math.exp(-Math.pow((dIsl4 - 0.56) / 0.25, 2)) * 185;
    h = Math.max(h, -18 + atollRing + ridgeMid * 45 * smoothstep(1.1, 0.4, dIsl4));
  }

  // 6. Deep Incised Ironwood Grand River Canyon (East sector x > 4,400 m) with stepped Redwall sedimentary terraces!
  if (x > 4400 && z < coastZ + 900) {
    const canyonZ = getCanyonCenterZ(x);
    const distCanyon = Math.abs(z - canyonZ);
    const canyonStart = smoothstep(4400, 7200, x);
    const rimHalfW = 480 + Math.sin(x * 0.0006) * 90;
    const rawCarve = 1.0 - smoothstep(105, rimHalfW, distCanyon);
    // Geological Redwall Limestone / Coconino Sandstone stepped canyon bench terraces!
    const steppedCarve = Math.max(0, Math.min(1, rawCarve + Math.sin(rawCarve * Math.PI * 4.0) * 0.055));
    const canyonCarve = steppedCarve * canyonStart;
    // Dramatic flanking red-rock plateau rims rising 245 m above the incised river channel!
    const canyonShelfBoost = smoothstep(rimHalfW + 1400, rimHalfW + 150, distCanyon) * canyonStart * 245;
    if (canyonCarve > 0.001 || canyonShelfBoost > 0.5) {
      const canyonFloorY = -5.5;
      h = (h + canyonShelfBoost) * (1 - canyonCarve) + canyonFloorY * canyonCarve;
    }
  }

  // 7. Titan Mega Power Plant Graded Industrial Plateau (-4,200, -3,200) -> flat Y = 16.0 m
  const plantDist = Math.hypot((x - POWER_PLANT_X) / 960, (z - POWER_PLANT_Z) / 860);
  if (plantDist < 1.9) {
    const plantFlat = 1.0 - smoothstep(0.68, 1.55, plantDist);
    h = h * (1 - plantFlat) + POWER_PLANT_Y * plantFlat;
  }

  // Cooling-water intake canal connecting the Power Plant toward the Southern Coast
  const canalDistX = Math.abs(x - (POWER_PLANT_X + 340));
  if (z > POWER_PLANT_Z + 480 && z < coastZ + 400 && canalDistX < 280) {
    const canalCut = (1.0 - smoothstep(65, 240, canalDistX)) * smoothstep(POWER_PLANT_Z + 480, POWER_PLANT_Z + 950, z);
    h = h * (1 - canalCut) + -4.5 * canalCut;
  }

  // 8. Valkyrie Hydroelectric Dam Mountain Gorge & Elevated Alpine Reservoir Basin (-5,350, -4,350)
  // Dam faces SE (+0.707, +0.707) toward Titan Mega Power Plant (-4,200, -3,200):
  //   - Wide downstream tailrace gorge (|perpDam| <= 300 m) guarantees multiple terrain mesh vertices
  //     drop cleanly to Y = 14 m right in front of the 640 m curved concrete arch dam!
  //   - Flanking alpine shoulders (|perpDam| = 360..760 m) grip both wings of the arch dam!
  //   - Upstream reservoir basin drops cleanly to Y = 88 m under the Y = 114 m turquoise reservoir lake!
  const damDx = x - HYDRO_DAM_X;
  const damDz = z - HYDRO_DAM_Z;
  const alongDam = (damDx + damDz) * 0.70710678; // +SE downstream toward Power Plant, -NW upstream into Reservoir
  const perpDam = (damDx - damDz) * 0.70710678;  // Cross-gorge axis along dam crest

  if (alongDam > -190 && alongDam < 1780 && Math.abs(perpDam) < 760) {
    const tailLenMask = smoothstep(-190, 20, alongDam) * (1.0 - smoothstep(1150, 1780, alongDam));
    const gorgeFloorMask = 1.0 - smoothstep(260, 480, Math.abs(perpDam));
    const gorgeCut = tailLenMask * gorgeFloorMask;
    if (gorgeCut > 0.001) {
      h = h * (1 - gorgeCut) + 14.0 * gorgeCut;
    }
    const abutmentMask =
      smoothstep(340, 480, Math.abs(perpDam)) *
      (1.0 - smoothstep(560, 760, Math.abs(perpDam))) *
      (1.0 - smoothstep(180, 560, Math.abs(alongDam)));
    if (abutmentMask > 0.001) {
      h = Math.max(h, 210.0 * abutmentMask + h * (1 - abutmentMask));
    }
  }

  // Upstream elevated turquoise alpine reservoir basin behind Valkyrie Dam (centered at -6750, -5650)
  const resDx = (x - -6750) / 1950;
  const resDz = (z - -5650) / 1750;
  const resEllip = Math.hypot(resDx, resDz);
  if (resEllip < 1.55 && alongDam < -20) {
    const behindDamMask = smoothstep(-20, -140, alongDam);
    const resBowl = (1.0 - smoothstep(0.62, 1.38, resEllip)) * behindDamMask;
    const basinFloor = HYDRO_RESERVOIR_Y - 26; // 88 m floor cleanly beneath 114 m water plane!
    h = h * (1 - resBowl) + basinFloor * resBowl;
  }

  // Apply airbase flat blend last so Runway 28 (0, 0, 0) is ALWAYS dead-flat Y = 0.00 m
  h *= airbaseFlatBlend;

  return h;
}

export function getTerrainSlopeAndNormal(
  x: number,
  z: number,
  sampleStepM = 20,
): { height: number; normal: Vec3; slopeRad: number } {
  const hC = getTerrainHeight(x, z, false);
  const hL = getTerrainHeight(x - sampleStepM, z, false);
  const hR = getTerrainHeight(x + sampleStepM, z, false);
  const hD = getTerrainHeight(x, z - sampleStepM, false);
  const hU = getTerrainHeight(x, z + sampleStepM, false);
  const nx = (hL - hR) / (2 * sampleStepM);
  const nz = (hD - hU) / (2 * sampleStepM);
  const len = Math.hypot(nx, 1, nz) || 1;
  const ny = 1 / len;
  return {
    height: hC,
    normal: { x: nx / len, y: ny, z: nz / len },
    slopeRad: Math.acos(Math.max(-1, Math.min(1, ny))),
  };
}

export function getRunway28SpawnPosition(): Vec3 {
  const pos2d = runwayLocalToWorld(-RUNWAY_LENGTH_M * 0.5 + 235, 0);
  return { x: pos2d.x, y: 2.35, z: pos2d.z };
}

export function getMegaCarrierSpawnPosition(): Vec3 {
  return {
    x: MEGA_CARRIER_X - 4,
    y: MEGA_CARRIER_DECK_Y + 2.35,
    z: MEGA_CARRIER_Z + 118,
  };
}

// ============================================================================
// Legacy New York City Theater Helpers (Retained for Unit Test Compatibility)
// ============================================================================
export const CARRIER_CENTER_X = 0;
export const CARRIER_CENTER_Z = 2950;
export const CARRIER_DECK_Y = 20.0;
export const CARRIER_LENGTH_M = 336;
export const CARRIER_BEAM_M = 78;

export function isOnCarrierDeck(x: number, z: number, marginM = 8): boolean {
  const dx = Math.abs(x - CARRIER_CENTER_X);
  const dz = Math.abs(z - CARRIER_CENTER_Z);
  return dx <= CARRIER_BEAM_M * 0.5 + marginM && dz <= CARRIER_LENGTH_M * 0.5 + marginM;
}

export function getNewYorkSurfaceHeight(x: number, z: number): number {
  if (isOnCarrierDeck(x, z, 2)) {
    return CARRIER_DECK_Y;
  }
  const manhattanHalfW = z > 700 ? Math.max(120, 760 - (z - 700) * 0.65) : 760;
  if (Math.abs(x) <= manhattanHalfW && z <= 1580 && z >= -5600) {
    return 4.0;
  }
  if (x >= 1420 && z <= 3200 && z >= -6400) {
    return 6.0;
  }
  if (x <= -1520 && z <= 3600 && z >= -6400) {
    return 9.0;
  }
  if (Math.hypot(x + 1180, z - 2250) < 110) {
    return 4.5;
  }
  return 0;
}

export function getCarrierSpawnPosition(): Vec3 {
  return {
    x: CARRIER_CENTER_X - 4,
    y: CARRIER_DECK_Y + 2.35,
    z: CARRIER_CENTER_Z + 118,
  };
}

/**
 * Unified surface elevation across the Giant World (includes USS Eisenhower CVN-69 deck!).
 */
export function getTheaterTerrainHeight(
  x: number,
  z: number,
  theater: 'newyork' | 'lohegaon' = 'lohegaon',
): number {
  if (theater === 'newyork') return getNewYorkSurfaceHeight(x, z);
  return getTerrainHeight(x, z, true);
}

/**
 * Unified landing/rearm deck check: both Runway 28 AND USS Eisenhower CVN-69 in the Giant World!
 */
export function isOnTheaterLandingSurface(
  x: number,
  z: number,
  theater: 'newyork' | 'lohegaon' = 'lohegaon',
  marginM = 10,
): boolean {
  if (theater === 'newyork') return isOnCarrierDeck(x, z, marginM);
  return isOnRunway28(x, z, marginM) || isOnMegaCarrierDeck(x, z, marginM);
}

/**
 * Returns the nearest scenic landmark & bearing in degrees from a world position.
 */
export function findNearestWorldLandmark(
  x: number,
  z: number,
): { name: string; distKm: number; bearingDeg: number } {
  let best = WORLD_LANDMARKS[0];
  let bestDist = Infinity;
  for (const lm of WORLD_LANDMARKS) {
    const d = Math.hypot(lm.x - x, lm.z - z);
    if (d < bestDist) {
      bestDist = d;
      best = lm;
    }
  }
  const bearingDeg = headingDegFromForward(best.x - x, best.z - z);
  return {
    name: best.name,
    distKm: bestDist / 1000,
    bearingDeg,
  };
}
