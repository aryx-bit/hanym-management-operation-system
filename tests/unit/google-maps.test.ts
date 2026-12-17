import { describe, expect, it } from 'vitest';
import {
  buildGoogleMapsEmbedUrl,
  parseGoogleMapsCoordinates,
} from '../../apps/web/src/lib/google-maps.js';

describe('Google Maps coordinate links', () => {
  it('parses the coordinate query used by direct Google Maps links', () => {
    expect(
      parseGoogleMapsCoordinates('https://maps.google.com/?q=-6.200001,106.816666'),
    ).toEqual({ latitude: -6.200001, longitude: 106.816666 });
  });

  it('parses coordinates from place URLs and encoded map data', () => {
    expect(
      parseGoogleMapsCoordinates('https://www.google.com/maps/place/Test/@-6.2,106.8,17z'),
    ).toEqual({ latitude: -6.2, longitude: 106.8 });
    expect(
      parseGoogleMapsCoordinates(
        'https://www.google.com/maps/place/Test/data=!3d-6.21!4d106.81',
      ),
    ).toEqual({ latitude: -6.21, longitude: 106.81 });
  });

  it('rejects short links without coordinates, invalid bounds, and non-Google URLs', () => {
    expect(parseGoogleMapsCoordinates('https://maps.app.goo.gl/abc123')).toBeNull();
    expect(parseGoogleMapsCoordinates('https://maps.google.com/?q=91,106')).toBeNull();
    expect(parseGoogleMapsCoordinates('http://maps.google.com/?q=-6.2,106.8')).toBeNull();
    expect(parseGoogleMapsCoordinates('https://example.com/?q=-6.2,106.8')).toBeNull();
  });

  it('builds an embedded map URL centered on the exact pin', () => {
    const embedUrl = new URL(
      buildGoogleMapsEmbedUrl({ latitude: -6.2, longitude: 106.8 }),
    );
    expect(embedUrl.hostname).toBe('www.google.com');
    expect(embedUrl.searchParams.get('q')).toBe('-6.2,106.8');
    expect(embedUrl.searchParams.get('output')).toBe('embed');
  });
});
