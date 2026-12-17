import type { LatLng } from "@/lib/geo";
import { distanceKm } from "@/lib/geo";
import type { BustFactor, SpotType } from "@/lib/spot-labels";

export type SpotFilters = {
  /** Case-insensitive match against the spot name. */
  query: string;
  /** null = any distance. Ignored when the user's location is unknown. */
  maxDistanceKm: number | null;
  /** Empty = any type; otherwise the spot must have at least one of these. */
  types: SpotType[];
  /** Empty = any bust factor; otherwise the spot's must be one of these. */
  bustFactors: BustFactor[];
  /** true = only spots with at least one photo; false = any. */
  hasPhotos: boolean;
  /** true = only spots their owner has tagged as needing work; false = any. */
  needsWork: boolean;
  /** true = only the signed-in user's favourites; false = any. */
  favorites: boolean;
};

export const DEFAULT_FILTERS: SpotFilters = {
  query: "",
  maxDistanceKm: null,
  types: [],
  bustFactors: [],
  hasPhotos: false,
  needsWork: false,
  favorites: false,
};

/** Preset radii offered by the distance filter, in kilometres. */
export const DISTANCE_PRESETS_KM = [1, 5, 10, 25] as const;

type FilterableSpot = LatLng & {
  _id: string;
  name: string;
  types: SpotType[];
  bustFactor: BustFactor;
  previewPhotoUrl: string | null;
  needsWork: boolean;
};

export function applyFilters<T extends FilterableSpot>(
  spots: T[],
  filters: SpotFilters,
  userLocation: LatLng | null,
  favoriteIds: ReadonlySet<string> = new Set(),
): T[] {
  const query = filters.query.trim().toLowerCase();
  return spots.filter((spot) => {
    if (query && !spot.name.toLowerCase().includes(query)) {
      return false;
    }
    if (
      filters.maxDistanceKm !== null &&
      userLocation &&
      distanceKm(userLocation, spot) > filters.maxDistanceKm
    ) {
      return false;
    }
    if (filters.types.length > 0 && !spot.types.some((type) => filters.types.includes(type))) {
      return false;
    }
    if (filters.bustFactors.length > 0 && !filters.bustFactors.includes(spot.bustFactor)) {
      return false;
    }
    if (filters.hasPhotos && spot.previewPhotoUrl === null) {
      return false;
    }
    if (filters.needsWork && !spot.needsWork) {
      return false;
    }
    if (filters.favorites && !favoriteIds.has(spot._id)) {
      return false;
    }
    return true;
  });
}

/** How many of the sheet's filters are narrowing results (search excluded). */
export function countActiveFilters(filters: SpotFilters) {
  return [
    filters.maxDistanceKm !== null,
    filters.types.length > 0,
    filters.bustFactors.length > 0,
    filters.hasPhotos,
    filters.needsWork,
    filters.favorites,
  ].filter(Boolean).length;
}

/** True when search or any sheet filter is narrowing the map. */
export function hasActiveFilters(filters: SpotFilters) {
  return filters.query.trim().length > 0 || countActiveFilters(filters) > 0;
}

/**
 * The spots to list under the search bar: nearest first when the user's
 * location is known, otherwise alphabetical, capped at `limit`.
 */
export function rankSuggestions<T extends FilterableSpot>(
  spots: T[],
  userLocation: LatLng | null,
  limit = 6,
): T[] {
  const sorted = [...spots].sort((a, b) =>
    userLocation
      ? distanceKm(userLocation, a) - distanceKm(userLocation, b)
      : a.name.localeCompare(b.name),
  );
  return sorted.slice(0, limit);
}

/**
 * Identity of a "frame the results" request, or null when there is nothing to
 * frame (no active filters, or no matches yet). Two equal keys mean the
 * viewport is already framed for this state, so the map doesn't re-fit on
 * unrelated re-renders — but it does once location becomes known or results
 * reappear after being empty.
 */
export function fitKeyFor(
  filters: SpotFilters,
  userLocation: LatLng | null,
  resultCount: number,
): string | null {
  if (resultCount === 0 || !hasActiveFilters(filters)) {
    return null;
  }
  return JSON.stringify({ filters, userLocation });
}
