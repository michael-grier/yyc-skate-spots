import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { describesWork } from "@convex/needsWork";
import type { FunctionReturnType } from "convex/server";
import { useMutation, useQuery } from "convex/react";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Alert, Text, View } from "react-native";

import { SpotEditForm, type SpotFormReview } from "@/components/spot-edit-form";
import { Button } from "@/components/ui/button";
import { spotToFormValues } from "@/lib/spot-form";
import { usePrivateSpotQuota } from "@/lib/use-private-spot-quota";
import { colors } from "@/theme/colors";

/** Owner-only edit screen; api.spots.update enforces ownership server-side. */
export default function EditSpotScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const spot = useQuery(api.spots.get, { id });
  const moderation = useQuery(api.moderation.viewer);
  // get() tolerates any string; update() wants a real id, which a non-null
  // owner result guarantees this is.
  const privateQuota = usePrivateSpotQuota(id);

  if (spot === undefined || moderation === undefined) {
    return (
      <View className="flex-1 items-center justify-center bg-base">
        <Stack.Screen options={{ headerShown: false }} />
        <ActivityIndicator color={colors.mute} />
      </View>
    );
  }

  if (moderation.isBanned) {
    return (
      <View className="flex-1 items-center justify-center bg-base px-8">
        <Stack.Screen options={{ headerShown: false }} />
        <Text className="font-sans-semibold text-[17px] text-ink">Editing is unavailable</Text>
        <Text className="mt-2 text-center font-sans text-[14px] leading-relaxed text-mute">
          Your contribution access has been removed. You can still delete spots you added.
        </Text>
        <Button label="Back" onPress={() => router.back()} className="mt-6 self-stretch" />
      </View>
    );
  }

  // photoIds is only returned to the owner, so its absence doubles as the guard.
  if (spot === null || spot.status !== "active" || !spot.isOwner || spot.photoIds === null) {
    return (
      <View className="flex-1 items-center justify-center bg-base px-8">
        <Stack.Screen options={{ headerShown: false }} />
        <Text className="font-sans-semibold text-[17px] text-ink">Nothing to edit here</Text>
        <Text className="mt-2 text-center font-sans text-[14px] text-mute">
          Only the person who added a spot can change it.
        </Text>
        <Button label="Back" onPress={() => router.back()} className="mt-6 self-stretch" />
      </View>
    );
  }

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <LoadedEditor
        spot={{ ...spot, photoIds: spot.photoIds }}
        isAdmin={moderation.isAdmin}
        hasAcknowledgedStandards={moderation.hasAcknowledgedStandards}
        privateQuota={privateQuota}
      />
    </>
  );
}

type OwnedSpot = Extract<
  NonNullable<FunctionReturnType<typeof api.spots.get>>,
  { status: "active" }
>;

/** The form once the spot has loaded, so the note can start from the owner's last one. */
function LoadedEditor({
  spot,
  isAdmin,
  hasAcknowledgedStandards,
  privateQuota,
}: {
  spot: OwnedSpot & { photoIds: Id<"_storage">[] };
  isAdmin: boolean;
  hasAcknowledgedStandards: boolean;
  privateQuota: ReturnType<typeof usePrivateSpotQuota>;
}) {
  const router = useRouter();
  const spotId = spot._id;
  const updateSpot = useMutation(api.spots.update);
  const discardEdit = useMutation(api.spots.discardEdit);
  const acknowledgeStandards = useMutation(api.moderation.acknowledgeStandards);
  const edit = spot.pendingEdit;
  const [ownerNote, setOwnerNote] = useState(edit?.ownerNote ?? "");
  // A live spot's content waits for review as an edit, unless an admin is editing their own.
  const stagesEdit = !isAdmin && !spot.isPrivate && !spot.isPendingReview && !spot.changesRequested;

  function confirmWithdraw() {
    Alert.alert(
      edit?.status === "sent_back" ? "Discard your edit?" : "Withdraw your edit?",
      "Your spot stays as it is now, and your changes are deleted.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: edit?.status === "sent_back" ? "Discard" : "Withdraw",
          style: "destructive",
          onPress: async () => {
            try {
              await discardEdit({ spotId });
              router.back();
            } catch {
              Alert.alert("Couldn't withdraw the edit", "Check your connection and try again.");
            }
          },
        },
      ],
    );
  }

  const review: SpotFormReview | undefined = spot.changesRequested
    ? {
        heading: "CHANGES REQUESTED",
        message: spot.changesRequested.message,
        note: ownerNote,
        onNoteChange: setOwnerNote,
        submitLabel: "Resubmit for review",
      }
    : stagesEdit
      ? {
          heading: edit?.status === "sent_back" ? "EDIT SENT BACK" : "EDITING A LIVE SPOT",
          message: edit?.status === "sent_back" ? edit.feedback?.message : undefined,
          context:
            edit?.status === "sent_back"
              ? undefined
              : "Your changes go to review first. Everyone sees the current version until they’re approved.",
          note: ownerNote,
          onNoteChange: setOwnerNote,
          submitLabel: "Send edit for review",
          liveContent: spot,
          withdraw: edit
            ? {
                label: edit.status === "sent_back" ? "Discard edit" : "Withdraw edit",
                onPress: confirmWithdraw,
              }
            : undefined,
        }
      : undefined;

  return (
    <SpotEditForm
      spotId={spotId}
      // An open edit is what the owner was last working on, so the form starts from it.
      initialValues={spotToFormValues(
        // Spelled out because the query omits fields the draft cleared, which would let the
        // live values show through.
        edit
          ? { ...spot, ...edit, notes: edit.notes, surface: edit.surface, isPrivate: false }
          : { ...spot, photoIds: spot.photoIds },
      )}
      onCancel={() => router.back()}
      onSave={async (payload, photoIds, expectedAdminPhotosAddedAt) => {
        // The server refuses this too, but production hides its reason; the form shows this one.
        if (
          spot.needsWork &&
          payload.visibility === "public" &&
          !describesWork(payload.notes, photoIds.length)
        ) {
          throw new Error(
            "This spot is tagged as needing work, so keep notes or photos that show the fix.",
          );
        }
        if (spot.pendingFix !== null && payload.visibility === "private") {
          throw new Error(
            "Someone sent photos of a fix for this spot. It can be made private once an admin has reviewed them.",
          );
        }
        await updateSpot({
          id: spotId,
          ...payload,
          photoIds,
          expectedAdminPhotosAddedAt,
          ...(review ? { ownerNote } : {}),
        });
        router.back();
      }}
      privateQuota={privateQuota}
      skipPhotoPermission={isAdmin}
      review={review}
      onAcknowledgeStandards={
        hasAcknowledgedStandards
          ? undefined
          : async () => {
              await acknowledgeStandards({});
            }
      }
    />
  );
}
