// Shared by the server and the app, so "what goes to review" means the same in both.

export type LatLng = { latitude: number; longitude: number };

/** The reviewed content of a spot, or of an edit to it, with an edit's optional pin move. */
export type ReviewedContent<PhotoId> = {
  name: string;
  notes?: string;
  photoIds: readonly PhotoId[];
  location?: LatLng;
};

export type SpotEditChange = "name" | "notes" | "location" | "photos";

// An owner may nudge a pin this far from where it was last reviewed without review. Further
// moves are reviewed, since the pin could be moved somewhere private.
export const UNREVIEWED_MOVE_LIMIT_M = 50;

const METRES_PER_DEGREE = 111_320;

/** Distance in metres, flat-earth: exact enough over the few hundred metres an edit moves a pin. */
export function metresBetween(a: LatLng, b: LatLng) {
  const east =
    (b.longitude - a.longitude) * Math.cos((a.latitude * Math.PI) / 180) * METRES_PER_DEGREE;
  const north = (b.latitude - a.latitude) * METRES_PER_DEGREE;
  return Math.hypot(east, north);
}

/** The proposed pin when moving it from where it was last reviewed needs review, else undefined. */
export function reviewedMove(reviewed: LatLng, to: LatLng) {
  return metresBetween(reviewed, to) > UNREVIEWED_MOVE_LIMIT_M
    ? { latitude: to.latitude, longitude: to.longitude }
    : undefined;
}

const sameList = <T>(a: readonly T[], b: readonly T[]) =>
  a.length === b.length && a.every((item, i) => item === b[i]);

/** The reviewed fields `edit` changes on `live`, in the order the review screen shows them. */
export function spotEditChanges<PhotoId>(
  live: ReviewedContent<PhotoId>,
  edit: ReviewedContent<PhotoId>,
): SpotEditChange[] {
  const changes: SpotEditChange[] = [];
  if (live.name.trim() !== edit.name.trim()) changes.push("name");
  // Forms omit empty notes, so blank and absent are the same.
  if ((live.notes?.trim() ?? "") !== (edit.notes?.trim() ?? "")) changes.push("notes");
  if (!sameList(live.photoIds, edit.photoIds)) changes.push("photos");
  if (edit.location) changes.push("location");
  return changes;
}
