// src/geo.ts
// Math for the camera "field of view" triangle drawn on the map.
// Given the pin location + a bearing (the direction the camera points),
// we project two points out to the left and right to form a wedge.

export type LatLng = { latitude: number; longitude: number };

const EARTH_RADIUS_M = 6371000;
const toRad = (d: number) => (d * Math.PI) / 180;
const toDeg = (r: number) => (r * 180) / Math.PI;

/** Point reached by travelling `distanceM` metres from origin on `bearingDeg`. */
function destination(
  origin: LatLng,
  bearingDeg: number,
  distanceM: number
): LatLng {
  const angular = distanceM / EARTH_RADIUS_M;
  const brng = toRad(bearingDeg);
  const lat1 = toRad(origin.latitude);
  const lng1 = toRad(origin.longitude);

  const lat2 = Math.asin(
    Math.sin(lat1) * Math.cos(angular) +
      Math.cos(lat1) * Math.sin(angular) * Math.cos(brng)
  );
  const lng2 =
    lng1 +
    Math.atan2(
      Math.sin(brng) * Math.sin(angular) * Math.cos(lat1),
      Math.cos(angular) - Math.sin(lat1) * Math.sin(lat2)
    );

  return { latitude: toDeg(lat2), longitude: toDeg(lng2) };
}

/**
 * The three corners of the view wedge: the camera position plus the two
 * outer edges. Returns {latitude, longitude} points (handy for math/UI).
 */
export function fovTriangle(
  origin: LatLng,
  bearingDeg: number,
  fovDeg = 45,
  rangeM = 60
): LatLng[] {
  const left = destination(origin, bearingDeg - fovDeg / 2, rangeM);
  const right = destination(origin, bearingDeg + fovDeg / 2, rangeM);
  return [origin, left, right];
}

/**
 * Same wedge as a GeoJSON Polygon Feature, ready to drop into a MapLibre
 * <ShapeSource>. MapLibre uses [longitude, latitude] order and closed rings.
 * `color` is stashed in properties so one layer can colour every camera.
 */
export function fovGeoJSON(
  origin: LatLng,
  bearingDeg: number,
  color = '#2563eb',
  fovDeg = 45,
  rangeM = 60
) {
  const tri = fovTriangle(origin, bearingDeg, fovDeg, rangeM);
  const ring = [...tri, tri[0]].map((p) => [p.longitude, p.latitude]);
  return {
    type: 'Feature' as const,
    properties: { color },
    geometry: { type: 'Polygon' as const, coordinates: [ring] },
  };
}
