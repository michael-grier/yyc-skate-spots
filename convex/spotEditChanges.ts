// Shared by the server and the review screen, so "what changed" means the same in both.

export type SpotContent<PhotoId> = {
  name: string;
  types: readonly string[];
  bustFactor: string;
  surface?: string;
  notes?: string;
  latitude: number;
  longitude: number;
  photoIds: readonly PhotoId[];
};

export type SpotEditChange =
  | "name"
  | "types"
  | "bustFactor"
  | "surface"
  | "notes"
  | "location"
  | "photos";

const sameList = <T>(a: readonly T[], b: readonly T[]) =>
  a.length === b.length && a.every((item, i) => item === b[i]);

/** The content fields `edit` changes on `live`, in the order the review screen shows them. */
export function spotEditChanges<PhotoId>(
  live: SpotContent<PhotoId>,
  edit: SpotContent<PhotoId>,
): SpotEditChange[] {
  const changes: SpotEditChange[] = [];
  if (live.name.trim() !== edit.name.trim()) changes.push("name");
  if (!sameList(live.types, edit.types)) changes.push("types");
  if (live.bustFactor !== edit.bustFactor) changes.push("bustFactor");
  if ((live.surface ?? null) !== (edit.surface ?? null)) changes.push("surface");
  // Forms omit empty notes, so blank and absent are the same.
  if ((live.notes?.trim() ?? "") !== (edit.notes?.trim() ?? "")) changes.push("notes");
  if (live.latitude !== edit.latitude || live.longitude !== edit.longitude) {
    changes.push("location");
  }
  if (!sameList(live.photoIds, edit.photoIds)) changes.push("photos");
  return changes;
}
