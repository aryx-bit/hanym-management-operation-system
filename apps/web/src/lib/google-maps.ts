export interface GoogleMapsCoordinates {
  latitude: number;
  longitude: number;
}

const COORDINATE_PAIR = /(-?\d{1,3}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)/;

function validCoordinates(
  latitude: string | number | undefined,
  longitude: string | number | undefined,
): GoogleMapsCoordinates | null {
  if (latitude === undefined || longitude === undefined) return null;

  const lat = Number(latitude);
  const lng = Number(longitude);
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180
  ) {
    return null;
  }

  return { latitude: lat, longitude: lng };
}

/**
 * Reads coordinates from common Google Maps share URLs:
 * `?q=lat,lng`, `?ll=lat,lng`, `/@lat,lng,17z`, and `!3dLAT!4dLNG`.
 * Short links without coordinates are intentionally rejected so a map pin is
 * never silently placed at an approximate or unrelated location.
 */
export function parseGoogleMapsCoordinates(value: string): GoogleMapsCoordinates | null {
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return null;
  }

  const host = url.hostname.toLowerCase();
  const isGoogleMapsHost =
    host === 'maps.google.com' ||
    host === 'maps.app.goo.gl' ||
    host === 'google.com' ||
    host.endsWith('.google.com');
  if (url.protocol !== 'https:' || !isGoogleMapsHost) return null;

  const queryCoordinates =
    url.searchParams.get('q') ??
    url.searchParams.get('query') ??
    url.searchParams.get('ll') ??
    url.searchParams.get('center');
  if (queryCoordinates) {
    const match = queryCoordinates.match(COORDINATE_PAIR);
    if (match) {
      const coordinates = validCoordinates(match[1], match[2]);
      if (coordinates) return coordinates;
    }
  }

  const pathCoordinates = url.pathname.match(
    /\/@(-?\d{1,3}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?)(?:,|\/|$)/,
  );
  if (pathCoordinates) {
    const coordinates = validCoordinates(pathCoordinates[1], pathCoordinates[2]);
    if (coordinates) return coordinates;
  }

  const dataCoordinates = url.href.match(/!3d(-?\d{1,3}(?:\.\d+)?)!4d(-?\d{1,3}(?:\.\d+)?)/);
  if (dataCoordinates) {
    return validCoordinates(dataCoordinates[1], dataCoordinates[2]);
  }

  return null;
}

export function buildGoogleMapsEmbedUrl(coordinates: GoogleMapsCoordinates): string {
  const query = new URLSearchParams({
    q: `${coordinates.latitude},${coordinates.longitude}`,
    z: '16',
    output: 'embed',
  });
  return `https://www.google.com/maps?${query.toString()}`;
}
