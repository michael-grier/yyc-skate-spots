import type { Doc } from "@convex/_generated/dataModel";
import type { SpotEditChange } from "@convex/spotEditChanges";

import { colors } from "@/theme/colors";

export type SpotType = Doc<"spots">["types"][number];
export type BustFactor = Doc<"spots">["bustFactor"];
export type Surface = NonNullable<Doc<"spots">["surface"]>;

export const SPOT_TYPE_LABELS: Record<SpotType, string> = {
  ledge: "Ledge",
  handrail: "Handrail",
  flatbar: "Flatbar",
  stairs: "Stairs",
  manny_pad: "Manny pad",
  gap: "Gap",
  curb: "Curb",
  bank: "Bank",
  bump: "Bump",
  hubba: "Hubba",
  drop: "Drop",
  skate_park: "Skate park",
  diy: "DIY",
  wallride: "Wallride",
  flatground: "Flatground",
  transition: "Transition",
  other: "Other",
};

/**
 * Every spot type, in the order the add form and filter sheet list them: alphabetical so the list
 * is easy to scan, with Other last as the fallback when nothing else fits.
 */
export const SPOT_TYPES = (Object.keys(SPOT_TYPE_LABELS) as SpotType[]).sort((a, b) =>
  a === "other" ? 1 : b === "other" ? -1 : SPOT_TYPE_LABELS[a].localeCompare(SPOT_TYPE_LABELS[b]),
);

export const BUST_FACTORS = ["low", "medium", "high"] as const satisfies readonly BustFactor[];

export const BUST_FACTOR_LABELS: Record<BustFactor, string> = {
  low: "Low",
  medium: "Medium",
  high: "High",
};

export const BUST_FACTOR_COLORS: Record<BustFactor, string> = colors.bust;

export const SURFACES = ["smooth", "rough"] as const satisfies readonly Surface[];

export const SURFACE_LABELS: Record<Surface, string> = {
  smooth: "Smooth",
  rough: "Rough",
};

/** "Ledge · Stairs" for subtitles and preview cards. */
export function formatSpotTypes(types: SpotType[]) {
  return types.map((type) => SPOT_TYPE_LABELS[type]).join(" · ");
}

/** A field an edit to a live spot changes, whether it waits for review or goes live at once. */
export type EditedField = SpotEditChange | "types" | "bustFactor" | "surface";

const EDITED_FIELD_LABELS: Record<EditedField, string> = {
  name: "name",
  notes: "notes",
  photos: "photos",
  location: "pin",
  types: "type",
  bustFactor: "bust factor",
  surface: "surface",
};

/** Names edited fields in a sentence, such as "name, notes and pin". */
export function describeEditedFields(fields: readonly EditedField[]) {
  const words = fields.map((field) => EDITED_FIELD_LABELS[field]);
  const last = words.pop();
  return words.length > 0 ? `${words.join(", ")} and ${last}` : (last ?? "");
}
