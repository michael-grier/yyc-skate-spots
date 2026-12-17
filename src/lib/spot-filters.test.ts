import { describe, expect, test } from "vitest";

import {
  DEFAULT_FILTERS,
  applyFilters,
  countActiveFilters,
  fitKeyFor,
  hasActiveFilters,
  rankSuggestions,
} from "./spot-filters";

const DOWNTOWN = { latitude: 51.0447, longitude: -114.0719 };

const SPOTS = [
  {
    _id: "harmony",
    name: "Harmony Park",
    types: ["ledge", "stairs"],
    bustFactor: "medium",
    previewPhotoUrl: "https://example.com/harmony.jpg",
    needsWork: false,
    latitude: 51.049144,
    longitude: -114.063528,
  },
  {
    _id: "bowness",
    name: "Bowness Curbs",
    types: ["curb"],
    bustFactor: "low",
    previewPhotoUrl: null,
    needsWork: true,
    latitude: 51.0841944,
    longitude: -114.1868889,
  },
  {
    _id: "chinatown",
    name: "Chinatown 12 Stair",
    types: ["stairs"],
    bustFactor: "high",
    previewPhotoUrl: "https://example.com/chinatown.jpg",
    needsWork: false,
    latitude: 51.050971,
    longitude: -114.065359,
  },
] as const satisfies readonly Parameters<typeof applyFilters>[0][number][];

const names = (spots: readonly { name: string }[]) => spots.map((s) => s.name);

describe("applyFilters", () => {
  test("defaults pass everything through", () => {
    expect(applyFilters([...SPOTS], DEFAULT_FILTERS, null)).toHaveLength(3);
  });

  test("search matches the name case-insensitively", () => {
    expect(
      names(applyFilters([...SPOTS], { ...DEFAULT_FILTERS, query: "  STAIR " }, null)),
    ).toEqual(["Chinatown 12 Stair"]);
  });

  test("types is any-of: a multi-type spot matches on any of its types", () => {
    const result = applyFilters([...SPOTS], { ...DEFAULT_FILTERS, types: ["ledge", "curb"] }, null);
    expect(names(result)).toEqual(["Harmony Park", "Bowness Curbs"]);
  });

  test("bust factors is one-of", () => {
    const result = applyFilters(
      [...SPOTS],
      { ...DEFAULT_FILTERS, bustFactors: ["low", "high"] },
      null,
    );
    expect(names(result)).toEqual(["Bowness Curbs", "Chinatown 12 Stair"]);
  });

  test("has photos drops spots without a photo", () => {
    const result = applyFilters([...SPOTS], { ...DEFAULT_FILTERS, hasPhotos: true }, null);
    expect(names(result)).toEqual(["Harmony Park", "Chinatown 12 Stair"]);
  });

  test("needs work keeps only tagged spots", () => {
    const result = applyFilters([...SPOTS], { ...DEFAULT_FILTERS, needsWork: true }, null);
    expect(names(result)).toEqual(["Bowness Curbs"]);
  });

  test("favourites keeps only the user's saved spots", () => {
    const filters = { ...DEFAULT_FILTERS, favorites: true };
    expect(names(applyFilters([...SPOTS], filters, null, new Set(["bowness"])))).toEqual([
      "Bowness Curbs",
    ]);
    // Nothing is saved until the favourites arrive.
    expect(applyFilters([...SPOTS], filters, null)).toHaveLength(0);
  });

  test("distance keeps spots within the radius of the user", () => {
    // Bowness is ~9 km from downtown; the other two are under 1 km.
    const result = applyFilters([...SPOTS], { ...DEFAULT_FILTERS, maxDistanceKm: 5 }, DOWNTOWN);
    expect(names(result)).toEqual(["Harmony Park", "Chinatown 12 Stair"]);
  });

  test("distance is ignored when the user's location is unknown", () => {
    expect(applyFilters([...SPOTS], { ...DEFAULT_FILTERS, maxDistanceKm: 1 }, null)).toHaveLength(
      3,
    );
  });

  test("filters combine with AND", () => {
    const result = applyFilters(
      [...SPOTS],
      {
        query: "",
        maxDistanceKm: 5,
        types: ["stairs"],
        bustFactors: ["high"],
        hasPhotos: true,
        needsWork: false,
        favorites: false,
      },
      DOWNTOWN,
    );
    expect(names(result)).toEqual(["Chinatown 12 Stair"]);
  });
});

describe("countActiveFilters", () => {
  test("counts the sheet filters, not search", () => {
    expect(countActiveFilters(DEFAULT_FILTERS)).toBe(0);
    expect(countActiveFilters({ ...DEFAULT_FILTERS, query: "x" })).toBe(0);
    expect(
      countActiveFilters({
        query: "",
        maxDistanceKm: 5,
        types: ["ledge"],
        bustFactors: ["low"],
        hasPhotos: true,
        needsWork: true,
        favorites: true,
      }),
    ).toBe(6);
  });
});

describe("hasActiveFilters", () => {
  test("counts search as well as the chips", () => {
    expect(hasActiveFilters(DEFAULT_FILTERS)).toBe(false);
    expect(hasActiveFilters({ ...DEFAULT_FILTERS, query: "  " })).toBe(false);
    expect(hasActiveFilters({ ...DEFAULT_FILTERS, query: "bmo" })).toBe(true);
    expect(hasActiveFilters({ ...DEFAULT_FILTERS, types: ["curb"] })).toBe(true);
  });
});

describe("rankSuggestions", () => {
  test("orders by distance when the user's location is known", () => {
    expect(names(rankSuggestions([...SPOTS], DOWNTOWN))).toEqual([
      "Harmony Park",
      "Chinatown 12 Stair",
      "Bowness Curbs",
    ]);
  });

  test("orders alphabetically otherwise and respects the limit", () => {
    expect(names(rankSuggestions([...SPOTS], null, 2))).toEqual([
      "Bowness Curbs",
      "Chinatown 12 Stair",
    ]);
  });
});

describe("fitKeyFor", () => {
  const active = { ...DEFAULT_FILTERS, query: "bmo" };

  test("is null when nothing narrows the map or nothing matches", () => {
    expect(fitKeyFor(DEFAULT_FILTERS, DOWNTOWN, 5)).toBeNull();
    expect(fitKeyFor(active, DOWNTOWN, 0)).toBeNull();
  });

  test("is stable for the same state and changes when location becomes known", () => {
    expect(fitKeyFor(active, null, 3)).toBe(fitKeyFor({ ...active }, null, 3));
    expect(fitKeyFor(active, null, 3)).not.toBe(fitKeyFor(active, DOWNTOWN, 3));
  });

  test("clears between results disappearing and reappearing", () => {
    const before = fitKeyFor(active, DOWNTOWN, 2);
    expect(fitKeyFor(active, DOWNTOWN, 0)).toBeNull();
    // A new fit is warranted after the gap even though the key matches.
    expect(fitKeyFor(active, DOWNTOWN, 2)).toBe(before);
  });
});
