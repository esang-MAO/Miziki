// docs/60_CITY_ROOMS.md, CR1: the city rooms. Twenty-four room colours,
// one for each of these cities, each in that city's own light and colours
// (no logos or landmarks). A whole record that finishes while you're
// nearer to a city than to any other on this list finds its room
// (src/profile/room-finds.js); it stays found after you leave.
//
// The nearest city is worked out here, on the device, from the location
// Sundown already asks for (S.sun.lat/lon, src/sundown/location.js). The
// location and the city are never saved or sent: only the room's own find
// is kept in S.roomsFound, like every other room colour. With location off
// there is no lat/lon, so no city room is found.
//
// The four room values (shape, shape2, edge, sky) are the same shape as
// SHELF_FINISHES' (src/profile/shelf-finish.js adds these to that list),
// and 18-storefront.css holds the same values under [data-finish]. Each
// room's touch of weather or light (`detail`) is drawn over the sky on the
// profile and in the library only, by 36-city-rooms.css; the swatch and
// the share card keep the plain sky. Coordinates are city centres.

export const CITY_ROOMS = [
  {id: 'new-york', label: 'New York', lat: 40.7128, lon: -74.0060, detail: 'lights',
    note: 'Hudson dusk. Orange dusk over the river, the city\'s lights coming on.',
    shape: '#1A1A24', shape2: '#121219', edge: 'rgba(255,190,130,.6)',
    sky: 'linear-gradient(175deg,#1B2340 0%,#5A4A6E 55%,#E28A5A 100%)'},
  {id: 'los-angeles', label: 'Los Angeles', lat: 34.0522, lon: -118.2437, detail: 'haze',
    note: 'Smog gold. Gold and pink haze over the basin at day\'s end.',
    shape: '#2A1C28', shape2: '#1E141D', edge: 'rgba(255,200,160,.6)',
    sky: 'linear-gradient(175deg,#2E3A6A 0%,#D2708A 55%,#F7C27A 100%)'},
  {id: 'washington', label: 'Washington', lat: 38.9072, lon: -77.0369, detail: 'blossom',
    note: 'Cherry blossom. Pink blossom along the water in early spring.',
    shape: '#221E34', shape2: '#18152A', edge: 'rgba(255,210,225,.6)',
    sky: 'linear-gradient(175deg,#2E2A48 0%,#A07AA0 55%,#F2C8D4 100%)'},
  {id: 'philadelphia', label: 'Philadelphia', lat: 39.9526, lon: -75.1652, detail: 'lights',
    note: 'Brick dusk. Red brick warming in the last light.',
    shape: '#241614', shape2: '#1A100E', edge: 'rgba(255,180,130,.55)',
    sky: 'linear-gradient(175deg,#2A1E2A 0%,#7A3E3A 55%,#D88A5A 100%)'},
  {id: 'chicago', label: 'Chicago', lat: 41.8781, lon: -87.6298, detail: null,
    note: 'Lake wind. Cold blue off the lake on a clear day.',
    shape: '#121C28', shape2: '#0C141E', edge: 'rgba(200,225,245,.55)',
    sky: 'linear-gradient(175deg,#1C2A3E 0%,#4A6A8A 55%,#A8C0D0 100%)'},
  {id: 'detroit', label: 'Detroit', lat: 42.3314, lon: -83.0458, detail: 'lights',
    note: 'Night shift. Amber factory light under a dark sky.',
    shape: '#101218', shape2: '#0A0C10', edge: 'rgba(255,170,100,.55)',
    sky: 'linear-gradient(175deg,#14161E 0%,#3A3A4A 55%,#C87A3A 100%)'},
  {id: 'atlanta', label: 'Atlanta', lat: 33.7490, lon: -84.3880, detail: 'haze',
    note: 'Peach haze. Warm summer haze, peach and gold.',
    shape: '#2A1A1A', shape2: '#1E1212', edge: 'rgba(255,200,160,.6)',
    sky: 'linear-gradient(175deg,#2E2A4A 0%,#D0806A 55%,#F4C08A 100%)'},
  {id: 'miami', label: 'Miami', lat: 25.7617, lon: -80.1918, detail: null,
    note: 'Deco night. Teal and pink neon on a warm night.',
    shape: '#0C1630', shape2: '#081024', edge: 'rgba(140,240,230,.6)',
    sky: 'linear-gradient(175deg,#12204A 0%,#1E8A9A 55%,#F29AC0 100%)'},
  {id: 'new-orleans', label: 'New Orleans', lat: 29.9511, lon: -90.0715, detail: 'lamp',
    note: 'Gaslight. Gas lamps in a humid green evening.',
    shape: '#16201A', shape2: '#0F1712', edge: 'rgba(240,200,120,.55)',
    sky: 'linear-gradient(175deg,#1E2A22 0%,#4A5A3A 55%,#C89A4A 100%)'},
  {id: 'houston', label: 'Houston', lat: 29.7604, lon: -95.3698, detail: 'haze',
    note: 'Gulf heat. Heavy gold heat off the Gulf.',
    shape: '#241C14', shape2: '#1A140E', edge: 'rgba(255,225,170,.6)',
    sky: 'linear-gradient(175deg,#2A3A5A 0%,#C8A060 55%,#F4D8A0 100%)'},
  {id: 'denver', label: 'Denver', lat: 39.7392, lon: -104.9903, detail: 'sun',
    note: 'Mountain light. High, thin blue light and snow-pale ground.',
    shape: '#1A2230', shape2: '#121824', edge: 'rgba(240,230,210,.6)',
    sky: 'linear-gradient(175deg,#1A3A6A 0%,#5A8AC0 55%,#E8D8B8 100%)'},
  {id: 'phoenix', label: 'Phoenix', lat: 33.4484, lon: -112.0740, detail: null,
    note: 'Desert dusk. Red rock and orange sky as the heat breaks.',
    shape: '#2A1410', shape2: '#1E0E0A', edge: 'rgba(255,190,120,.6)',
    sky: 'linear-gradient(175deg,#3A2240 0%,#C8603A 55%,#F4B060 100%)'},
  {id: 'san-francisco', label: 'San Francisco', lat: 37.7749, lon: -122.4194, detail: 'mist',
    note: 'Fog bay. Grey fog rolling in, with a warm red edge.',
    shape: '#2A1E1C', shape2: '#1E1614', edge: 'rgba(255,190,160,.55)',
    sky: 'linear-gradient(175deg,#3A4A5A 0%,#8A9AA8 55%,#E0D8D0 100%)'},
  {id: 'seattle', label: 'Seattle', lat: 47.6062, lon: -122.3321, detail: 'drizzle',
    note: 'Cedar rain. Soft rain over dark green cedar.',
    shape: '#142020', shape2: '#0E1717', edge: 'rgba(200,230,220,.5)',
    sky: 'linear-gradient(175deg,#1E2A2A 0%,#3E5A56 55%,#90A8A0 100%)'},
  {id: 'mexico-city', label: 'Mexico City', lat: 19.4326, lon: -99.1332, detail: 'petals',
    note: 'Jacaranda. Violet of the jacaranda trees in spring.',
    shape: '#241A36', shape2: '#1A1228', edge: 'rgba(230,200,255,.6)',
    sky: 'linear-gradient(175deg,#3A2A5C 0%,#7E5AA8 55%,#E6B8D8 100%)'},
  {id: 'sao-paulo', label: 'São Paulo', lat: -23.5505, lon: -46.6333, detail: 'drizzle',
    note: 'Garoa. The city\'s grey-green drizzle.',
    shape: '#1A2024', shape2: '#12171A', edge: 'rgba(210,230,225,.5)',
    sky: 'linear-gradient(175deg,#2A3238 0%,#5E6E74 55%,#A8B4B0 100%)'},
  {id: 'london', label: 'London', lat: 51.5074, lon: -0.1278, detail: 'lamp',
    note: 'Lamplight fog. Fog lit amber by the streetlamps.',
    shape: '#1C1C20', shape2: '#141417', edge: 'rgba(255,210,140,.5)',
    sky: 'linear-gradient(175deg,#2A2A30 0%,#6A6050 55%,#C8A86A 100%)'},
  {id: 'lagos', label: 'Lagos', lat: 6.5244, lon: 3.3792, detail: 'haze',
    note: 'Harmattan. Dust-gold haze of the dry season.',
    shape: '#2E1E12', shape2: '#22160D', edge: 'rgba(255,220,160,.6)',
    sky: 'linear-gradient(175deg,#5A3A22 0%,#C08A4A 55%,#EBD3A0 100%)'},
  {id: 'kinshasa', label: 'Kinshasa', lat: -4.4419, lon: 15.2663, detail: 'river',
    note: 'River dusk. Green banks and brown water of the Congo at dusk.',
    shape: '#142014', shape2: '#0E170E', edge: 'rgba(230,210,140,.55)',
    sky: 'linear-gradient(175deg,#1E2A1E 0%,#4A6A3A 55%,#C89A5A 100%)'},
  {id: 'cairo', label: 'Cairo', lat: 30.0444, lon: 31.2357, detail: null,
    note: 'Nile evening. Violet sky over warm sandstone.',
    shape: '#2A1E1A', shape2: '#1F1612', edge: 'rgba(255,215,160,.6)',
    sky: 'linear-gradient(175deg,#3A2A4A 0%,#B07A5A 55%,#F0C890 100%)'},
  {id: 'johannesburg', label: 'Johannesburg', lat: -26.2041, lon: 28.0473, detail: 'clouds',
    note: 'Highveld storm. Storm clouds with a low gold light under them.',
    shape: '#161A22', shape2: '#0F1218', edge: 'rgba(255,200,130,.55)',
    sky: 'linear-gradient(175deg,#1E2430 0%,#4A5468 55%,#E0A060 100%)'},
  {id: 'mumbai', label: 'Mumbai', lat: 19.0760, lon: 72.8777, detail: 'rain',
    note: 'Monsoon. Sea-green rain of the monsoon.',
    shape: '#10221F', shape2: '#0B1816', edge: 'rgba(190,240,220,.5)',
    sky: 'linear-gradient(175deg,#1A3238 0%,#2E6A6A 55%,#9AC8B8 100%)'},
  {id: 'tokyo', label: 'Tokyo', lat: 35.6762, lon: 139.6503, detail: 'wet',
    note: 'After rain. Night streets still wet, with pink light on them.',
    shape: '#0C0E1C', shape2: '#080A14', edge: 'rgba(255,140,190,.55)',
    sky: 'linear-gradient(175deg,#10142A 0%,#3A2A5A 55%,#D05A8A 100%)'},
  {id: 'sydney', label: 'Sydney', lat: -33.8688, lon: 151.2093, detail: 'sun',
    note: 'Harbour noon. Bright harbour blue at midday.',
    shape: '#0E2A40', shape2: '#0A1F30', edge: 'rgba(220,245,255,.6)',
    sky: 'linear-gradient(175deg,#1A4A8A 0%,#3A8AC8 55%,#BFE4F0 100%)'},
];

export const CITY_ROOM_IDS = CITY_ROOMS.map(c => c.id);

const RAD = Math.PI / 180;

// Great-circle angle between two points, in radians (haversine). Only
// compared, never shown, so no Earth radius is needed.
function angleBetween(lat1, lon1, lat2, lon2){
  const dLat = (lat2 - lat1) * RAD, dLon = (lon2 - lon1) * RAD;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * RAD) * Math.cos(lat2 * RAD) * Math.sin(dLon / 2) ** 2;
  return 2 * Math.asin(Math.min(1, Math.sqrt(a)));
}

// -> the id of the city room nearest to (lat, lon), or null with no real
// location. Every place on Earth has one. Pure.
export function nearestCityRoom(lat, lon){
  if(!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  let best = null, bestAngle = Infinity;
  for(const c of CITY_ROOMS){
    const d = angleBetween(lat, lon, c.lat, c.lon);
    if(d < bestAngle){ best = c.id; bestAngle = d; }
  }
  return best;
}
