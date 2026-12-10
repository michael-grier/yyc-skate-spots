/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import schema from "./schema";
import { reviewedMove, spotEditChanges } from "./spotEditChanges";

const modules = import.meta.glob("./**/*.ts");

type Harness = ReturnType<typeof convexTest>;
type Identity = ReturnType<Harness["withIdentity"]>;

const SPOT = {
  name: "Ledge spot",
  types: ["ledge" as const],
  bustFactor: "low" as const,
  latitude: 51.0447,
  longitude: -114.0719,
  photoIds: [] as Id<"_storage">[],
};
const PAGE = { paginationOpts: { numItems: 10, cursor: null } };
const MESSAGE = "The new photo is too dark to see the manny pad.";

function setup() {
  const t = convexTest(schema, modules);
  return {
    t,
    asAlice: t.withIdentity({ subject: "alice", tokenIdentifier: "clerk|alice" }),
    asBob: t.withIdentity({ subject: "bob", tokenIdentifier: "clerk|bob" }),
    asAdmin: t.withIdentity({ subject: "admin", role: "admin", tokenIdentifier: "clerk|admin" }),
  };
}

async function upload(t: Harness, as: Identity, bytes: string) {
  const storageId = await t.run(async (ctx) => await ctx.storage.store(new Blob([bytes])));
  await as.mutation(internal.spots.recordUpload, { storageId });
  return storageId;
}

const stored = (t: Harness, id: Id<"_storage">) =>
  t.run(async (ctx) => (await ctx.storage.getUrl(id)) !== null);

/** Alice's spot, live with one photo. */
async function liveSpot({ t, asAlice, asAdmin }: ReturnType<typeof setup>) {
  await asAlice.mutation(api.moderation.acknowledgeStandards, {});
  const photo = await upload(t, asAlice, "live");
  const id = await asAlice.mutation(api.spots.create, { ...SPOT, photoIds: [photo] });
  await asAdmin.mutation(api.moderation.markMeetsStandards, { spotId: id });
  return { id, photo };
}

describe("spotEditChanges", () => {
  test("lists only reviewed changes, treating blank and absent notes alike", () => {
    const live = { name: "Ledge spot", notes: "  ", photoIds: ["a"] };
    expect(spotEditChanges(live, { ...live, notes: undefined, name: " Ledge spot " })).toEqual([]);
    expect(
      spotEditChanges(live, {
        name: "Bow ledges",
        photoIds: ["a", "b"],
        location: { latitude: 51.05, longitude: -114.07 },
      }),
    ).toEqual(["name", "photos", "location"]);
  });

  test("a pin move needs review only past the limit", () => {
    const from = { latitude: SPOT.latitude, longitude: SPOT.longitude };
    // About 33 m and 67 m north.
    expect(reviewedMove(from, { ...from, latitude: from.latitude + 0.0003 })).toBeUndefined();
    expect(reviewedMove(from, { ...from, latitude: from.latitude + 0.0006 })).toBeDefined();
  });
});

describe("staged edits", () => {
  test("an owner's edit waits for review while everyone keeps seeing the live spot", async () => {
    const harness = setup();
    const { t, asAlice, asAdmin } = harness;
    const { id, photo } = await liveSpot(harness);
    const added = await upload(t, asAlice, "new");

    await asAlice.mutation(api.spots.update, {
      ...SPOT,
      id,
      name: "Bow ledges",
      photoIds: [added],
      ownerNote: "Better photo",
    });

    expect(await t.query(api.spots.get, { id })).toMatchObject({ name: "Ledge spot" });
    expect(await asAlice.query(api.spots.get, { id })).toMatchObject({
      name: "Ledge spot",
      isPendingReview: false,
      pendingEdit: {
        status: "pending",
        changes: ["name", "photos"],
        name: "Bow ledges",
        photoIds: [added],
      },
    });
    expect(await asAlice.query(api.spots.mine, {})).toMatchObject([
      { status: "active", editStatus: "pending" },
    ]);
    expect(await asAdmin.query(api.moderation.reviewCount, {})).toBe(1);
    expect((await asAdmin.query(api.moderation.getSpot, { id }))?.pendingEdit).toMatchObject({
      changes: ["name", "photos"],
      ownerNote: "Better photo",
      addedPhotoUrls: [expect.any(String)],
      removedPhotoUrls: [expect.any(String)],
    });
    // The live photo stays until the edit that drops it is approved.
    expect(await stored(t, photo)).toBe(true);

    await asAdmin.mutation(api.moderation.approveEdit, { spotId: id });
    expect(await t.query(api.spots.get, { id })).toMatchObject({ name: "Bow ledges" });
    expect(await stored(t, photo)).toBe(false);
    expect(await stored(t, added)).toBe(true);
    expect(await asAdmin.query(api.moderation.reviewCount, {})).toBe(0);
    expect((await asAlice.query(api.notices.list, PAGE)).page).toMatchObject([
      { kind: "edit_published", spotName: "Bow ledges" },
      { kind: "spot_published" },
    ]);
  });

  test("approving an edit that clears fields and the last photo clears them live", async () => {
    const harness = setup();
    const { t, asAlice, asAdmin } = harness;
    await asAlice.mutation(api.moderation.acknowledgeStandards, {});
    const photo = await upload(t, asAlice, "live");
    const id = await asAlice.mutation(api.spots.create, {
      ...SPOT,
      notes: "Waxed",
      surface: "smooth",
      photoIds: [photo],
    });
    await asAdmin.mutation(api.moderation.markMeetsStandards, { spotId: id });

    await asAlice.mutation(api.spots.update, { ...SPOT, id, allowAdminPhotos: true });
    await asAdmin.mutation(api.moderation.approveEdit, { spotId: id });

    const live = await asAlice.query(api.spots.get, { id });
    expect(live).toMatchObject({ allowAdminPhotos: true, photoIds: [] });
    expect(live?.status === "active" && [live.notes, live.surface]).toEqual([undefined, undefined]);
  });

  test("facts and small pin nudges go live at once, measured from the last reviewed pin", async () => {
    const harness = setup();
    const { t, asAlice, asAdmin } = harness;
    const { id, photo } = await liveSpot(harness);
    const base = {
      ...SPOT,
      id,
      photoIds: [photo],
      bustFactor: "high" as const,
      surface: "rough" as const,
    };
    const edits = () => t.run((ctx) => ctx.db.query("spotEdits").take(2));
    const reviewVersion = async () =>
      (await asAdmin.query(api.moderation.getSpot, { id }))?.review.reviewVersion ?? 0;
    const before = await reviewVersion();

    await asAlice.mutation(api.spots.update, { ...base, latitude: SPOT.latitude + 0.0003 });
    expect(await t.query(api.spots.get, { id })).toMatchObject({
      bustFactor: "high",
      surface: "rough",
      latitude: SPOT.latitude + 0.0003,
    });
    expect(await edits()).toEqual([]);
    // An admin's open decision screen no longer shows the live spot.
    expect(await reviewVersion()).toBeGreaterThan(before);

    // Another 33 m on is 67 m from the reviewed pin, so it waits.
    await asAlice.mutation(api.spots.update, { ...base, latitude: SPOT.latitude + 0.0006 });
    expect(await t.query(api.spots.get, { id })).toMatchObject({
      latitude: SPOT.latitude + 0.0003,
    });
    const [waiting] = await edits();
    expect(waiting).toMatchObject({
      location: { latitude: SPOT.latitude + 0.0006, longitude: SPOT.longitude },
    });

    // A fact changed alongside the unchanged waiting edit leaves its place in the queue.
    const staged = await reviewVersion();
    await asAlice.mutation(api.spots.update, {
      ...base,
      bustFactor: "medium",
      latitude: SPOT.latitude + 0.0006,
    });
    expect(await t.query(api.spots.get, { id })).toMatchObject({ bustFactor: "medium" });
    expect(await edits()).toEqual([waiting]);
    expect(await reviewVersion()).toBeGreaterThan(staged);

    await asAdmin.mutation(api.moderation.approveEdit, { spotId: id });
    expect(await t.query(api.spots.get, { id })).toMatchObject({
      latitude: SPOT.latitude + 0.0006,
      bustFactor: "medium",
    });
    expect(await asAlice.query(api.spots.get, { id })).toMatchObject({
      reviewedLocation: { latitude: SPOT.latitude + 0.0006, longitude: SPOT.longitude },
    });
  });

  test("changing only a setting saves straight to the live spot", async () => {
    const harness = setup();
    const { t, asAlice, asAdmin } = harness;
    await asAlice.mutation(api.moderation.acknowledgeStandards, {});
    const id = await asAlice.mutation(api.spots.create, SPOT);
    await asAdmin.mutation(api.moderation.markMeetsStandards, { spotId: id });

    await asAlice.mutation(api.spots.update, { ...SPOT, id, allowAdminPhotos: true });
    expect(await asAlice.query(api.spots.get, { id })).toMatchObject({
      allowAdminPhotos: true,
      pendingEdit: null,
    });
    expect(await t.run((ctx) => ctx.db.query("spotEdits").take(1))).toEqual([]);
    expect(await asAdmin.query(api.moderation.reviewCount, {})).toBe(0);
  });

  test("a sent-back edit can be revised, keeping the admin's message, or discarded", async () => {
    const harness = setup();
    const { t, asAlice, asAdmin } = harness;
    const { id, photo } = await liveSpot(harness);
    const draft = await upload(t, asAlice, "draft");
    await asAlice.mutation(api.spots.update, { ...SPOT, id, photoIds: [photo, draft] });

    await expect(
      asAdmin.mutation(api.moderation.sendEditBack, { spotId: id, message: "too dark" }),
    ).rejects.toThrow(/characters/);
    await asAdmin.mutation(api.moderation.sendEditBack, { spotId: id, message: MESSAGE });
    expect(await asAdmin.query(api.moderation.reviewCount, {})).toBe(0);
    expect(await asAlice.query(api.spots.get, { id })).toMatchObject({
      pendingEdit: { status: "sent_back", feedback: { message: MESSAGE } },
    });
    expect((await asAlice.query(api.notices.list, PAGE)).page[0]).toMatchObject({
      kind: "edit_sent_back",
      message: MESSAGE,
    });
    await expect(asAdmin.mutation(api.moderation.approveEdit, { spotId: id })).rejects.toThrow(
      /no edit waiting/,
    );

    // Revising swaps the draft photo, so the dropped one is released right away.
    const retake = await upload(t, asAlice, "retake");
    await asAlice.mutation(api.spots.update, { ...SPOT, id, photoIds: [photo, retake] });
    expect(await stored(t, draft)).toBe(false);
    expect((await asAdmin.query(api.moderation.getSpot, { id }))?.pendingEdit).toMatchObject({
      status: "pending",
      feedback: { message: MESSAGE },
    });

    await asAlice.mutation(api.spots.discardEdit, { spotId: id });
    expect(await stored(t, retake)).toBe(false);
    expect(await stored(t, photo)).toBe(true);
    expect(await asAlice.query(api.spots.get, { id })).toMatchObject({ pendingEdit: null });
    expect(await asAdmin.query(api.moderation.reviewCount, {})).toBe(0);
  });

  test("going private settles the edit and keeps only the photos saved with it", async () => {
    const harness = setup();
    const { t, asAlice } = harness;
    const { id, photo } = await liveSpot(harness);
    const draft = await upload(t, asAlice, "draft");
    await asAlice.mutation(api.spots.update, { ...SPOT, id, photoIds: [draft] });

    await asAlice.mutation(api.spots.update, {
      ...SPOT,
      id,
      photoIds: [draft],
      visibility: "private",
    });
    expect(await asAlice.query(api.spots.get, { id })).toMatchObject({
      isPrivate: true,
      pendingEdit: null,
    });
    expect(await stored(t, photo)).toBe(false);
    expect(await stored(t, draft)).toBe(true);
  });

  test("removing a spot deletes its draft photos too", async () => {
    const harness = setup();
    const { t, asAlice, asAdmin } = harness;
    const { id, photo } = await liveSpot(harness);
    const draft = await upload(t, asAlice, "draft");
    await asAlice.mutation(api.spots.update, { ...SPOT, id, photoIds: [photo, draft] });

    await asAdmin.mutation(api.moderation.removeSpot, { spotId: id, reason: "spam_or_abuse" });
    expect(await stored(t, photo)).toBe(false);
    expect(await stored(t, draft)).toBe(false);
    expect(await t.run((ctx) => ctx.db.query("spotEdits").take(1))).toEqual([]);
  });

  test("reports and the edit are separate decisions, and a stale approval is refused", async () => {
    const harness = setup();
    const { asAlice, asBob, asAdmin } = harness;
    const { id } = await liveSpot(harness);
    await asAlice.mutation(api.spots.update, { ...SPOT, id, notes: "First draft" });
    const seen = (await asAdmin.query(api.moderation.getSpot, { id }))?.review.reviewVersion;

    // The owner revises while the admin's screen still shows the first draft.
    await asAlice.mutation(api.spots.update, { ...SPOT, id, notes: "Second draft" });
    await expect(
      asAdmin.mutation(api.moderation.approveEdit, { spotId: id, expectedReviewVersion: seen }),
    ).rejects.toThrow(/changed while you were reviewing/);

    await asBob.mutation(api.reports.create, { spotId: id, reason: "not_a_spot" });
    await asAdmin.mutation(api.moderation.approveEdit, { spotId: id });
    expect((await asAdmin.query(api.moderation.getSpot, { id }))?.review).toMatchObject({
      needsReview: true,
      openReportCount: 1,
    });
    // Clearing the reports leaves a newer edit waiting.
    await asAlice.mutation(api.spots.update, { ...SPOT, id, notes: "Third draft" });
    await asAdmin.mutation(api.moderation.markMeetsStandards, { spotId: id });
    expect(await asAdmin.query(api.moderation.getSpot, { id })).toMatchObject({
      review: { needsReview: true, openReportCount: 0 },
      pendingEdit: { status: "pending", notes: "Third draft" },
    });
  });

  test("admins can't add photos while an edit is open", async () => {
    const harness = setup();
    const { t, asAlice, asAdmin } = harness;
    await asAlice.mutation(api.moderation.acknowledgeStandards, {});
    const id = await asAlice.mutation(api.spots.create, { ...SPOT, allowAdminPhotos: true });
    await asAdmin.mutation(api.moderation.markMeetsStandards, { spotId: id });
    await asAlice.mutation(api.spots.update, {
      ...SPOT,
      id,
      notes: "Edited",
      allowAdminPhotos: true,
    });
    expect((await asAdmin.query(api.moderation.getSpot, { id }))?.canAddAdminPhotos).toBe(false);

    await asAdmin.mutation(api.moderation.acknowledgeStandards, {});
    const adminPhoto = await upload(t, asAdmin, "admin");
    await expect(
      asAdmin.mutation(api.spots.addAdminPhotos, { id, photoIds: [adminPhoto] }),
    ).rejects.toThrow(/edit open/);
  });
});
