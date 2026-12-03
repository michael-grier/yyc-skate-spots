import { api } from "@convex/_generated/api";
import { useMutation, useQuery } from "convex/react";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Alert, Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { describesWork } from "@convex/needsWork";
import type { SpotEditChange } from "@convex/spotEditChanges";

import {
  ChangeMark,
  describeEditChanges,
  EditVersionSwitch,
  PinMoveMap,
} from "@/components/admin-edit-review";
import { EvidencePhotos } from "@/components/evidence-photos";
import { BackIcon, HammerIcon } from "@/components/icons";
import { PhotoCarousel } from "@/components/photo-carousel";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { formatMonthYear } from "@/lib/dates";
import { BUST_FACTOR_LABELS, SURFACE_LABELS, formatSpotTypes } from "@/lib/spot-labels";
import { reportReasonLabel } from "@/lib/spot-standards";
import { colors } from "@/theme/colors";

/** Admin-only review detail with private reports and explicit moderation decisions. */
export default function AdminSpotReviewScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const viewer = useQuery(api.moderation.viewer);
  const isAdmin = viewer?.isAdmin === true;
  const spot = useQuery(api.moderation.getSpot, isAdmin ? { id } : "skip");
  const markMeetsStandards = useMutation(api.moderation.markMeetsStandards);
  const approveEdit = useMutation(api.moderation.approveEdit);
  const acceptFix = useMutation(api.spotWork.accept);
  const rejectFix = useMutation(api.spotWork.reject);
  const removeApprovedFix = useMutation(api.spotWork.removeApproved);
  const banContributor = useMutation(api.moderation.banContributor);
  const unbanContributor = useMutation(api.moderation.unbanContributor);
  const [working, setWorking] = useState(false);
  // Opens on the proposed edit, which is what needs the decision. Keyed to the submission the
  // admin flipped away from, so a revision brings the screen back to the proposal.
  const [liveFor, setLiveFor] = useState<number | null>(null);

  const backButton = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Back"
      onPress={() => router.back()}
      className="absolute left-4 h-9 w-9 items-center justify-center rounded-full border border-white/10 active:opacity-80"
      style={{ top: insets.top + 8, backgroundColor: "rgba(30,32,36,0.82)" }}
    >
      <BackIcon size={18} color={colors.ink} />
    </Pressable>
  );

  function confirmFixDecision(approve: boolean) {
    if (!spot?.workSubmission) return;
    const workId = spot.workSubmission._id;
    const by = spot.workSubmission.submitterName;
    Alert.alert(
      approve ? "Approve this fix?" : "Reject this fix?",
      approve
        ? `The Needs work tag comes off for good, and the photos are added to the spot credited to ${by}.`
        : "The photos are deleted, and someone else can send a fix.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: approve ? "Approve" : "Reject",
          style: approve ? "default" : "destructive",
          onPress: async () => {
            setWorking(true);
            try {
              await (approve ? acceptFix : rejectFix)({ workId });
            } catch {
              // Production hides the server's reason, and another admin may have decided first.
              Alert.alert(
                "Couldn't save the decision",
                "Another admin may have reviewed this fix already, or the connection dropped.",
              );
            } finally {
              setWorking(false);
            }
          },
        },
      ],
    );
  }

  function confirmRemoveFix() {
    if (!spot?.approvedFix) return;
    const workId = spot.approvedFix._id;
    Alert.alert(
      "Remove the fix photos?",
      `The photos and ${spot.approvedFix.submitterName}'s credit are deleted. The spot stays fixed.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Remove",
          style: "destructive",
          onPress: async () => {
            setWorking(true);
            try {
              await removeApprovedFix({ workId });
            } catch {
              Alert.alert(
                "Couldn't remove the photos",
                "Another admin may have removed them already, or the connection dropped.",
              );
            } finally {
              setWorking(false);
            }
          },
        },
      ],
    );
  }

  function confirmApproval() {
    if (!spot) return;
    const reportText =
      spot.reports.length === 0
        ? ""
        : ` and clear ${spot.reports.length} report${spot.reports.length === 1 ? "" : "s"}`;
    const publishing = !spot.isLive;
    const editWaiting = spot.pendingEdit?.status === "pending";
    // Reports are about what's public now, so show that while the admin decides.
    if (editWaiting) setLiveFor(spot.pendingEdit?.submittedAt ?? null);
    Alert.alert(
      publishing ? "Publish this spot?" : "Mark as meeting standards?",
      publishing
        ? `It goes on the map for everyone${reportText}.`
        : editWaiting
          ? `This clears ${spot.reports.length} report${spot.reports.length === 1 ? "" : "s"}. The live version stays as it is, and the edit keeps waiting for review.`
          : `This will finish the review${reportText}.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Confirm",
          onPress: async () => {
            setWorking(true);
            try {
              await markMeetsStandards({
                spotId: spot._id,
                expectedReviewVersion: spot.review.reviewVersion,
              });
              router.back();
            } catch {
              // Production hides the server's reason, which may be a stale-screen refusal.
              Alert.alert(
                "Couldn't finish review",
                "The spot may have changed while you were looking at it. Check it again, then retry.",
              );
              setWorking(false);
            }
          },
        },
      ],
    );
  }

  function confirmApproveEdit() {
    if (!spot) return;
    const edit = spot.pendingEdit;
    // The server refuses this too, but production hides its reason.
    if (spot.needsWork && edit && !describesWork(edit.notes, edit.photoUrls.length)) {
      Alert.alert(
        "This edit can't go live",
        "The spot is tagged as needing work, and this edit drops the notes and photos that show it. Send it back instead.",
      );
      return;
    }
    Alert.alert(
      "Put this edit live?",
      "Everyone sees the changes, and the contributor gets an update. Open reports stay open.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Approve",
          onPress: async () => {
            setWorking(true);
            try {
              await approveEdit({
                spotId: spot._id,
                expectedReviewVersion: spot.review.reviewVersion,
              });
              router.back();
            } catch {
              // Production hides the server's reason, which may be a stale-screen refusal.
              Alert.alert(
                "Couldn't approve the edit",
                "The contributor may have changed it while you were looking. Check it again, then retry.",
              );
              setWorking(false);
            }
          },
        },
      ],
    );
  }

  function confirmContributorAccess() {
    const moderationUserId = spot?.creator.moderationId;
    if (!moderationUserId) return;
    const restoring = spot.creator.isBanned;
    Alert.alert(
      restoring ? "Restore contribution access?" : "Ban this contributor?",
      restoring
        ? "They will be able to add and edit spots again. Their removal count will not change."
        : "They will still be able to sign in, browse, and delete their spots.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: restoring ? "Restore" : "Ban",
          style: restoring ? "default" : "destructive",
          onPress: async () => {
            setWorking(true);
            try {
              const args = { moderationUserId };
              if (restoring) {
                await unbanContributor(args);
              } else {
                await banContributor(args);
              }
            } catch {
              Alert.alert("Couldn't update access", "Check your connection and try again.");
            } finally {
              setWorking(false);
            }
          },
        },
      ],
    );
  }

  if (viewer === undefined || (isAdmin && spot === undefined)) {
    return (
      <View className="flex-1 items-center justify-center bg-base">
        <Stack.Screen options={{ headerShown: false }} />
        <ActivityIndicator color={colors.mute} />
        {backButton}
      </View>
    );
  }

  if (!isAdmin) {
    return (
      <View className="flex-1 items-center justify-center bg-base px-8">
        <Stack.Screen options={{ headerShown: false }} />
        <Text className="font-sans-semibold text-[17px] text-ink">Administrator access only</Text>
        {backButton}
      </View>
    );
  }

  if (spot === undefined) {
    return (
      <View className="flex-1 items-center justify-center bg-base">
        <Stack.Screen options={{ headerShown: false }} />
        <ActivityIndicator color={colors.mute} />
        {backButton}
      </View>
    );
  }

  if (spot === null) {
    return (
      <View className="flex-1 items-center justify-center bg-base px-8">
        <Stack.Screen options={{ headerShown: false }} />
        <Text className="font-sans-semibold text-[17px] text-ink">This spot is gone</Text>
        <Text className="mt-2 text-center font-sans text-[14px] text-mute">
          It may already have been removed or deleted.
        </Text>
        {backButton}
      </View>
    );
  }

  const waitingOnContributor = spot.publicationStatus === "needs_changes";
  // Only a spot that isn't live can go back to its owner; a live one is removed or kept.
  const canRequestChanges = !spot.isLive && !waitingOnContributor;
  const requested = spot.review.requestedChanges;
  const edit = spot.pendingEdit;
  const reviewingEdit = edit?.status === "pending";
  const showLive = liveFor !== null && liveFor === edit?.submittedAt;
  // What the screen shows: the proposed edit, unless the admin flipped to the live spot.
  const proposed = reviewingEdit && !showLive ? edit : null;
  const shown = proposed ?? spot;
  const changed = (...fields: SpotEditChange[]) =>
    proposed !== null && fields.some((field) => proposed.changes.includes(field));
  const versionRoute = { id: spot._id, version: String(spot.review.reviewVersion) };

  return (
    <View className="flex-1 bg-base">
      <Stack.Screen options={{ headerShown: false }} />
      {/* Keep the first photo clear of system status-bar content, as the public screen does. */}
      <ScrollView
        contentContainerStyle={{ paddingTop: insets.top, paddingBottom: insets.bottom + 32 }}
      >
        <PhotoCarousel urls={shown.photoUrls} spotName={shown.name} />
        <View className="px-5">
          {reviewingEdit ? (
            <View className="mb-5">
              <EditVersionSwitch
                showLive={showLive}
                onChange={(live) => setLiveFor(live ? (edit?.submittedAt ?? null) : null)}
              />
              <Text className="mt-2.5 px-1 font-sans text-[12px] leading-relaxed text-mute">
                {proposed
                  ? describeEditChanges(
                      proposed.changes,
                      { from: spot, to: proposed },
                      { added: proposed.addedPhotoCount, removed: proposed.removedPhotoCount },
                    )
                  : "What everyone sees on the map right now."}
              </Text>
            </View>
          ) : null}
          <View className="flex-row items-center gap-2">
            <View
              className="h-2 w-2 rounded-full"
              style={{
                backgroundColor: waitingOnContributor
                  ? colors.mute
                  : spot.reports.length > 0
                    ? colors.bust.high
                    : spot.review.needsReview || spot.workSubmission
                      ? colors.bust.medium
                      : edit?.status === "sent_back"
                        ? colors.mute
                        : colors.bust.low,
              }}
            />
            <Text className="font-sans-semibold text-[11px] text-mute">
              {waitingOnContributor
                ? "WAITING ON CONTRIBUTOR"
                : spot.reports.length > 0
                  ? `${spot.reports.length} OPEN REPORT${spot.reports.length === 1 ? "" : "S"}`
                  : reviewingEdit
                    ? "EDIT · NEEDS REVIEW"
                    : spot.review.needsReview
                      ? spot.review.attentionReason === "resubmitted"
                        ? "RESUBMITTED · NEEDS REVIEW"
                        : spot.review.attentionReason === "edited"
                          ? "EDITED · NEEDS REVIEW"
                          : "NEW · NEEDS REVIEW"
                      : spot.workSubmission
                        ? "WORK SUBMITTED"
                        : edit?.status === "sent_back"
                          ? "EDIT SENT BACK · WAITING ON CONTRIBUTOR"
                          : "REVIEWED"}
            </Text>
          </View>
          <ChangeMark changed={changed("name")} className="mt-2">
            <Text className="font-sans-semibold text-[26px] tracking-tight text-ink">
              {shown.name}
            </Text>
          </ChangeMark>
          <ChangeMark changed={changed("types", "bustFactor", "surface")} className="mt-1">
            <Text className="font-sans text-[13px] text-mute">
              {formatSpotTypes(shown.types)} · {BUST_FACTOR_LABELS[shown.bustFactor]} bust
              {shown.surface ? ` · ${SURFACE_LABELS[shown.surface]} surface` : ""}
            </Text>
          </ChangeMark>
          <ChangeMark changed={changed("location")} className="mt-1">
            <Text className="font-sans text-[12px] text-mute">
              {shown.latitude.toFixed(5)}, {shown.longitude.toFixed(5)} · Added{" "}
              {formatMonthYear(spot._creationTime)}
            </Text>
          </ChangeMark>
          {/* The standards remove unskateable spots, so a consented fixer-upper must be visible here. */}
          {spot.needsWork ? (
            <View className="mt-2 flex-row items-center gap-1.5">
              <HammerIcon size={12} color={colors.ink} />
              <Text className="font-sans-medium text-[12px] text-ink">
                Contributor tagged it as needing work
              </Text>
            </View>
          ) : null}
          {shown.notes ? (
            <ChangeMark changed={changed("notes")} className="mt-4">
              <Text className="font-sans text-[14px] leading-relaxed text-ink/90">
                {shown.notes}
              </Text>
            </ChangeMark>
          ) : changed("notes") ? (
            <ChangeMark changed className="mt-4">
              <Text className="font-sans text-[14px] text-mute">Notes removed</Text>
            </ChangeMark>
          ) : null}
          {proposed && changed("location") ? (
            <ChangeMark changed className="mt-4">
              <PinMoveMap from={spot} to={proposed} />
            </ChangeMark>
          ) : null}
          {reviewingEdit && (edit.ownerNote || edit.feedback) ? (
            <>
              <Text className="mt-7 mb-2 px-1 font-sans-medium text-[11px] text-mute">
                {edit.feedback ? "EDIT REVISED" : "CONTRIBUTOR’S NOTE"}
              </Text>
              <Card className="border-bust-medium/30 p-4">
                {edit.feedback ? (
                  <>
                    <Text className="font-sans-medium text-[11px] text-mute">
                      YOU ASKED · {formatMonthYear(edit.feedback.at)}
                    </Text>
                    <View className="mt-1.5 mb-4 border-l-2 border-white/20 pl-3">
                      <Text className="font-sans text-[14px] leading-relaxed text-ink">
                        {edit.feedback.message}
                      </Text>
                    </View>
                    <Text className="font-sans-medium text-[11px] text-mute">
                      CONTRIBUTOR’S NOTE
                    </Text>
                  </>
                ) : null}
                <Text
                  className={
                    edit.ownerNote
                      ? "mt-1.5 font-sans text-[14px] leading-relaxed text-ink"
                      : "mt-1.5 font-sans text-[13px] text-mute"
                  }
                >
                  {edit.ownerNote ?? "They revised it without a note."}
                </Text>
              </Card>
            </>
          ) : null}
          {edit?.status === "sent_back" && edit.feedback ? (
            <>
              <Text className="mt-7 mb-2 px-1 font-sans-medium text-[11px] text-mute">
                EDIT SENT BACK
              </Text>
              <Card className="p-4">
                <Text className="font-sans-medium text-[11px] text-mute">
                  YOU ASKED · {formatMonthYear(edit.feedback.at)}
                </Text>
                <View className="mt-1.5 border-l-2 border-white/20 pl-3">
                  <Text className="font-sans text-[14px] leading-relaxed text-ink">
                    {edit.feedback.message}
                  </Text>
                </View>
                <Text className="mt-3 font-sans text-[12px] leading-relaxed text-mute">
                  Waiting for the contributor to revise or discard it. The live version stays up.
                </Text>
              </Card>
            </>
          ) : null}

          {requested ? (
            <>
              <Text className="mt-7 mb-2 px-1 font-sans-medium text-[11px] text-mute">
                CHANGES REQUESTED
              </Text>
              <Card className="border-bust-medium/30 p-4">
                <Text className="font-sans-medium text-[11px] text-mute">
                  YOU ASKED · {formatMonthYear(requested.at)}
                </Text>
                <View className="mt-1.5 border-l-2 border-white/20 pl-3">
                  <Text className="font-sans text-[14px] leading-relaxed text-ink">
                    {requested.message}
                  </Text>
                </View>
                {waitingOnContributor ? (
                  <Text className="mt-3 font-sans text-[12px] leading-relaxed text-mute">
                    Waiting for the contributor to edit and resubmit.
                  </Text>
                ) : (
                  <>
                    <Text className="mt-4 font-sans-medium text-[11px] text-mute">
                      CONTRIBUTOR’S NOTE
                    </Text>
                    <Text
                      className={
                        spot.review.ownerNote
                          ? "mt-1.5 font-sans text-[14px] leading-relaxed text-ink"
                          : "mt-1.5 font-sans text-[13px] text-mute"
                      }
                    >
                      {spot.review.ownerNote ?? "They resubmitted without a note."}
                    </Text>
                  </>
                )}
              </Card>
            </>
          ) : null}
          {spot.canAddAdminPhotos ? (
            <Card className="mt-5 p-4">
              <Text className="font-sans-medium text-[13px] text-bust-low">
                Contributor permission granted
              </Text>
              <Text className="mt-2 font-sans text-[13px] text-mute">
                You can add photos. Spot details and review decisions stay unchanged.
              </Text>
              <Button
                label="Add spot photos"
                className="mt-4"
                onPress={() =>
                  router.push({ pathname: "/admin/spot/photos/[id]", params: { id: spot._id } })
                }
              />
            </Card>
          ) : null}
          {spot.workSubmission ? (
            <>
              <Text className="mt-7 mb-2 px-1 font-sans-medium text-[11px] text-mute">
                WORK SUBMITTED
              </Text>
              <Card className="border-bust-medium/30 p-4">
                <Text className="font-sans-semibold text-[14px] text-ink">
                  Sent by {spot.workSubmission.submitterName} ·{" "}
                  {formatMonthYear(spot.workSubmission._creationTime)}
                </Text>
                {spot.workSubmission.details ? (
                  <Text className="mt-1 font-sans text-[13px] leading-relaxed text-mute">
                    {spot.workSubmission.details}
                  </Text>
                ) : null}
                <View className="mt-3">
                  <EvidencePhotos urls={spot.workSubmission.photoUrls} />
                </View>
                <Text className="mt-3 font-sans text-[12px] leading-relaxed text-mute">
                  Approving removes the Needs work tag for good and adds these photos to the spot,
                  credited to {spot.workSubmission.submitterName}. Rejecting deletes them. Neither
                  changes the spot’s own review.
                </Text>
                <Button
                  label={working ? "Working…" : "Approve fix"}
                  disabled={working}
                  onPress={() => confirmFixDecision(true)}
                  className="mt-3"
                />
                <Button
                  label="Reject"
                  variant="danger"
                  disabled={working}
                  onPress={() => confirmFixDecision(false)}
                  className="mt-2"
                />
              </Card>
            </>
          ) : null}
          {spot.approvedFix ? (
            <>
              <Text className="mt-7 mb-2 px-1 font-sans-medium text-[11px] text-mute">
                FIXED UP
              </Text>
              <Card className="p-4">
                <Text className="font-sans-semibold text-[14px] text-ink">
                  Fixed up by {spot.approvedFix.submitterName} ·{" "}
                  {formatMonthYear(spot.approvedFix.acceptedAt)}
                </Text>
                <View className="mt-3">
                  <EvidencePhotos urls={spot.approvedFix.photoUrls} />
                </View>
                <Text className="mt-3 font-sans text-[12px] leading-relaxed text-mute">
                  These photos are public on the spot. Removing them deletes the photos and the
                  credit, and the spot stays fixed. Nobody gets a strike. Meets standards closes
                  every open report, so check any others before using it to close one about these.
                </Text>
                <Button
                  label={working ? "Working…" : "Remove fix photos"}
                  variant="danger"
                  disabled={working}
                  onPress={confirmRemoveFix}
                  className="mt-3"
                />
              </Card>
            </>
          ) : null}
          <Text className="mt-7 mb-2 px-1 font-sans-medium text-[11px] text-mute">
            REPORTS ({spot.reports.length})
          </Text>
          {spot.reports.length > 0 ? (
            <View className="gap-2">
              {spot.reports.map((report) => (
                <Card key={report._id} className="border-bust-high/30 p-4">
                  <Text className="font-sans-semibold text-[14px] text-ink">
                    {reportReasonLabel(report.reason)}
                  </Text>
                  {report.details ? (
                    <Text className="mt-1 font-sans text-[13px] leading-relaxed text-mute">
                      {report.details}
                    </Text>
                  ) : null}
                  {report.photoUrls.length > 0 ? (
                    <View className="mt-3">
                      <EvidencePhotos urls={report.photoUrls} />
                    </View>
                  ) : null}
                  <Text className="mt-2 font-sans text-[11px] text-mute">
                    Reported {formatMonthYear(report._creationTime)}
                  </Text>
                </Card>
              ))}
            </View>
          ) : (
            <Card className="p-4">
              <Text className="font-sans-semibold text-[14px] text-ink">No user reports</Text>
              <Text className="mt-1 font-sans text-[12px] leading-relaxed text-mute">
                {reviewingEdit
                  ? "It’s in the queue because its contributor proposed an edit."
                  : spot.review.needsReview
                    ? "This spot is in the proactive queue because it is new or was edited."
                    : "This version already passed review."}
              </Text>
            </Card>
          )}

          <Text className="mt-7 mb-2 px-1 font-sans-medium text-[11px] text-mute">CONTRIBUTOR</Text>
          <Card className="p-4">
            <View className="flex-row items-start gap-3">
              <View className="flex-1">
                <Text className="font-sans-semibold text-[15px] text-ink">{spot.creator.name}</Text>
                <Text className="mt-1 font-sans text-[12px] text-mute">
                  {spot.creator.confirmedRemovalCount} confirmed removal
                  {spot.creator.confirmedRemovalCount === 1 ? "" : "s"}
                  {spot.creator.isBanned ? " · contribution access removed" : ""}
                </Text>
              </View>
              {spot.creator.moderationId &&
              (spot.creator.isBanned || spot.creator.confirmedRemovalCount >= 3) ? (
                <Pressable
                  accessibilityRole="button"
                  disabled={working}
                  onPress={confirmContributorAccess}
                  className="rounded-full border border-white/15 px-3 py-2 active:opacity-80 disabled:opacity-40"
                >
                  <Text className="font-sans-semibold text-[12px] text-silver">
                    {spot.creator.isBanned ? "Restore" : "Ban"}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          </Card>

          <Text className="mt-7 mb-2 px-1 font-sans-medium text-[11px] text-mute">DECISION</Text>
          {/* A reviewed spot, such as one just fixed up, has nothing left to approve, but an
              admin can still remove it. Reports put a spot back in review. */}
          {reviewingEdit ? (
            <Card className="p-4">
              <Text className="font-sans-semibold text-[15px] text-ink">Review this edit</Text>
              <Text className="mt-1 font-sans text-[12px] leading-relaxed text-mute">
                Approving puts the changes live. Sending it back keeps the current version live,
                with your message and no strike.
                {spot.reports.length > 0
                  ? " Meets standards clears the reports and leaves the edit waiting."
                  : ""}{" "}
                Removal deletes the spot.
              </Text>
              <Button
                label={working ? "Working…" : "Approve edit"}
                onPress={confirmApproveEdit}
                disabled={working}
                className="mt-4"
              />
              <Button
                label="Send edit back"
                disabled={working}
                onPress={() =>
                  router.push({
                    pathname: "/admin/spot/request-changes/[id]",
                    params: { ...versionRoute, edit: "1" },
                  })
                }
                className="mt-2"
              />
              {/* Hidden when it would do nothing: a live spot with no reports. */}
              {spot.reports.length > 0 ? (
                <Button
                  label="Meets standards"
                  onPress={confirmApproval}
                  disabled={working}
                  className="mt-2"
                />
              ) : null}
              <Button
                label="Remove spot"
                variant="danger"
                disabled={working}
                onPress={() =>
                  router.push({ pathname: "/admin/spot/remove/[id]", params: versionRoute })
                }
                className="mt-2"
              />
            </Card>
          ) : (
            <Card className="p-4">
              <Text className="font-sans-semibold text-[15px] text-ink">
                {waitingOnContributor
                  ? "Waiting on the contributor"
                  : spot.review.needsReview
                    ? "Finish this review"
                    : "Already reviewed"}
              </Text>
              <Text className="mt-1 font-sans text-[12px] leading-relaxed text-mute">
                {waitingOnContributor
                  ? "It stays hidden until they resubmit, and no strike was added. Removal deletes the spot."
                  : spot.review.needsReview
                    ? canRequestChanges
                      ? "Publish puts it on the map. Request changes sends it back with your message and no strike. Removal deletes the spot."
                      : "Approving keeps the current version live and clears its reports. Removal deletes the spot."
                    : "This version passed review. Removal deletes the spot."}{" "}
                Dead-spot removal does not add a contributor strike.
              </Text>
              {spot.review.needsReview && !waitingOnContributor ? (
                <Button
                  label={working ? "Working…" : spot.isLive ? "Meets standards" : "Publish"}
                  onPress={confirmApproval}
                  disabled={working}
                  className="mt-4"
                />
              ) : null}
              {canRequestChanges ? (
                <Button
                  label="Request changes"
                  disabled={working}
                  onPress={() =>
                    router.push({
                      pathname: "/admin/spot/request-changes/[id]",
                      params: versionRoute,
                    })
                  }
                  className="mt-2"
                />
              ) : null}
              <Button
                label="Remove spot"
                variant="danger"
                disabled={working}
                onPress={() =>
                  router.push({
                    pathname: "/admin/spot/remove/[id]",
                    params: versionRoute,
                  })
                }
                className={spot.review.needsReview && !waitingOnContributor ? "mt-2" : "mt-4"}
              />
            </Card>
          )}

          <Pressable
            accessibilityRole="link"
            onPress={() => router.push("/standards")}
            className="mt-4 py-2 active:opacity-80"
          >
            <Text className="text-center font-sans-medium text-[13px] text-silver">
              Read the spot standards
            </Text>
          </Pressable>
        </View>
      </ScrollView>
      {backButton}
    </View>
  );
}
