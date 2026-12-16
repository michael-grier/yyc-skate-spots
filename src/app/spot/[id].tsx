import { useAuth } from "@clerk/expo";
import { api } from "@convex/_generated/api";
import { useMutation, useQuery } from "convex/react";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { type ReactNode, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  ScrollView,
  Share,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  BackIcon,
  ClockIcon,
  HammerIcon,
  LockIcon,
  MoreIcon,
  NavigateIcon,
  ShareIcon,
} from "@/components/icons";
import { FavoriteButton } from "@/components/favorite-button";
import { PhotoCarousel } from "@/components/photo-carousel";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Hairline } from "@/components/ui/hairline";
import { cn } from "@/lib/cn";
import { formatMonthYear } from "@/lib/dates";
import { distanceKm, formatDistance } from "@/lib/geo";
import { openDirections } from "@/lib/open-directions";
import { mapPinUrl, spotShareUrl } from "@/lib/share-spot";
import {
  BUST_FACTOR_COLORS,
  BUST_FACTOR_LABELS,
  SURFACE_LABELS,
  describeEditedFields,
  formatSpotTypes,
} from "@/lib/spot-labels";
import { reportReasonLabel } from "@/lib/spot-standards";
import { describesWork } from "@convex/needsWork";
import { useContributionGate } from "@/lib/use-contribution-gate";
import { useSpotAddress } from "@/lib/use-spot-address";
import { useUserLocation } from "@/lib/use-user-location";
import { colors } from "@/theme/colors";
import { TOOLBAR_HEIGHT } from "@/theme/layout";

type FactProps = { label: string; value: string; dotColor?: string; column: 0 | 1 };

/** One cell of the 2×2 hairline facts grid. */
function Fact({ label, value, dotColor, column }: FactProps) {
  return (
    <View
      className={`w-1/2 border-t border-white/10 py-3 ${column === 1 ? "border-l pl-4" : "pr-4"}`}
    >
      <Text className="font-sans text-[11px] text-mute">{label}</Text>
      <View className="mt-0.5 flex-row items-center gap-1.5">
        {dotColor ? (
          <View className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: dotColor }} />
        ) : null}
        <Text
          className="font-sans-medium text-[14px] text-ink"
          style={dotColor ? { color: dotColor } : undefined}
        >
          {value}
        </Text>
      </View>
    </View>
  );
}

type SpotRow = {
  title: string;
  body: string;
  icon?: ReactNode;
  /** The visible label is one word, so screen readers get the full action instead. */
  action?: { label: string; accessibilityLabel: string; onPress: () => void };
};

/** Condensed rows with small actions: the owner's settings, or a visitor's options. */
function RowCard({ label, rows }: { label: string; rows: (SpotRow | false)[] }) {
  const visible = rows.filter((row) => row !== false);
  if (visible.length === 0) return null;
  return (
    <Card className="mt-5 px-4 pb-1 pt-4">
      <Text className="font-sans-medium text-[11px] text-mute">{label}</Text>
      {visible.map((row, index) => (
        <View
          key={row.title}
          className={cn(
            "flex-row items-center gap-3 py-3",
            index > 0 && "border-t border-white/10",
          )}
        >
          <View className="flex-1">
            <View className="flex-row items-center gap-1.5">
              {row.icon}
              {/* shrink lets a long "Fixed up by" name wrap inside the card. */}
              <Text className="shrink font-sans-semibold text-[14px] text-ink">{row.title}</Text>
            </View>
            <Text className="mt-0.5 font-sans text-[12px] leading-[17px] text-mute">
              {row.body}
            </Text>
          </View>
          {row.action ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={row.action.accessibilityLabel}
              hitSlop={8}
              onPress={row.action.onPress}
              className="rounded-full border border-white/15 px-3 py-2 active:opacity-80"
            >
              <Text className="font-sans-semibold text-[12px] text-silver">{row.action.label}</Text>
            </Pressable>
          ) : null}
        </View>
      ))}
    </Card>
  );
}

export default function SpotDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { isLoaded: authLoaded, isSignedIn } = useAuth();
  const spot = useQuery(api.spots.get, { id });
  const markAdminPhotosSeen = useMutation(api.spots.markAdminPhotosSeen);
  const setAdminPhotoPermission = useMutation(api.spots.setAdminPhotoPermission);
  const makePublic = useMutation(api.spots.makePublic);
  const setNeedsWork = useMutation(api.spots.setNeedsWork);
  const discardEdit = useMutation(api.spots.discardEdit);
  const { runGated, standardsSheet, ready: gateReady, isBanned } = useContributionGate();
  const [publishing, setPublishing] = useState(false);
  const unreadPhotoSpotId =
    spot?.status === "active" && spot.isOwner && spot.adminPhotosUnseen ? spot._id : undefined;
  const unreadPhotoAddedAt = spot?.status === "active" ? spot.adminPhotosAddedAt : undefined;
  useEffect(() => {
    if (unreadPhotoSpotId === undefined || unreadPhotoAddedAt === undefined) return;
    void markAdminPhotosSeen({ id: unreadPhotoSpotId, addedAt: unreadPhotoAddedAt }).catch(() => {
      // Leave the badge unread if offline; opening the spot again retries it.
    });
  }, [unreadPhotoSpotId, unreadPhotoAddedAt, markAdminPhotosSeen]);
  const removeSpot = useMutation(api.spots.remove);
  const toggleFavorite = useMutation(api.favorites.toggle);
  const [favoritePending, setFavoritePending] = useState(false);
  const { coords, granted } = useUserLocation();
  const activeSpot = spot?.status === "active" ? spot : null;
  const detailHeaderHeight = insets.top + TOOLBAR_HEIGHT;
  // Android's geocoder needs location permission; iOS's does not.
  const address = useSpotAddress(
    activeSpot?.latitude,
    activeSpot?.longitude,
    Platform.OS === "ios" || granted,
  );

  const backButton = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Back"
      onPress={() => router.back()}
      className="absolute left-4 h-9 w-9 items-center justify-center rounded-full border border-white/10 active:opacity-80"
      style={{ top: insets.top + 8, backgroundColor: "rgba(30,32,36,0.72)" }}
    >
      <BackIcon size={18} color={colors.ink} />
    </Pressable>
  );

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
          It may have been removed by the person who added it.
        </Text>
        {backButton}
      </View>
    );
  }

  if (spot.status === "removed") {
    return (
      <View className="flex-1 bg-base">
        <Stack.Screen options={{ headerShown: false }} />
        <ScrollView
          contentContainerStyle={{
            paddingTop: insets.top + 72,
            paddingHorizontal: 20,
            paddingBottom: insets.bottom + 24,
          }}
        >
          <Card className="p-5">
            <Text className="font-sans-medium text-[11px] text-mute">SPOT REMOVED</Text>
            <Text className="mt-2 font-sans-semibold text-[22px] tracking-tight text-ink">
              {spot.name}
            </Text>
            <Text className="mt-3 font-sans text-[15px] leading-relaxed text-mute">
              {spot.reason === "gone_or_unusable" && spot.strikeNumber === 0
                ? "This spot was removed because it is no longer skateable. This notice is visible only to you."
                : "This spot was removed because it did not meet YYC Skate Spots standards. Other users can no longer see it; this notice is visible only to you."}
            </Text>
          </Card>
          <Card className="mt-3 p-5">
            <Text className="font-sans-medium text-[11px] text-mute">REMOVAL REASON</Text>
            <Text className="mt-2 font-sans-semibold text-[16px] text-ink">
              {reportReasonLabel(spot.reason)}
            </Text>
            {spot.ownerMessage ? (
              <View className="mt-3 border-l-2 border-white/20 pl-3">
                <Text className="font-sans-medium text-[11px] text-mute">FROM YYC SKATE SPOTS</Text>
                <Text className="mt-1 font-sans text-[14px] leading-relaxed text-ink">
                  {spot.ownerMessage}
                </Text>
              </View>
            ) : null}
            <Text className="mt-2 font-sans text-[13px] leading-relaxed text-mute">
              {spot.strikeNumber === 0
                ? "No strike was added to your contribution record."
                : `This was confirmed removal ${spot.strikeNumber}. At three, an administrator may block an account from adding or editing spots.`}
            </Text>
          </Card>
          <Button
            label="Read the spot standards"
            onPress={() => router.push("/standards")}
            className="mt-4"
          />
        </ScrollView>
        {backButton}
      </View>
    );
  }

  // Captured here because TS narrowing of `spot` doesn't reach the closures below.
  const spotId = spot._id;
  const spotName = spot.name;
  const spotNotes = spot.notes;
  const spotPhotoCount = spot.photoUrls.length;
  const isPrivate = spot.isPrivate;
  const destination = { name: spotName, latitude: spot.latitude, longitude: spot.longitude };

  async function handleDirections() {
    try {
      await openDirections(destination);
    } catch {
      // openURL rejects when nothing handles the URL or the user cancels.
      Alert.alert("Couldn't open a maps app", "Install Google Maps or Apple Maps and try again.");
    }
  }

  async function handleShare() {
    try {
      // A private listing is served only to its owner, so the link would be
      // empty for the recipient; a pin gets a filmer or a visiting crew there.
      const url = isPrivate ? mapPinUrl(destination) : spotShareUrl(spotId);
      const message = isPrivate
        ? `Meet at ${spotName}.`
        : `Check out ${spotName} on YYC Skate Spots.`;
      await Share.share(
        Platform.OS === "ios"
          ? { message, url }
          : { message: `${message}\n${url}`, title: spotName },
      );
    } catch {
      Alert.alert("Couldn't share this spot", "Check your connection and try again.");
    }
  }

  async function handleToggleFavorite() {
    if (!isSignedIn) {
      Alert.alert("Sign in to save spots", "Keep a favourites list across all your devices.", [
        { text: "Cancel", style: "cancel" },
        { text: "Sign in", onPress: () => router.push("/account") },
      ]);
      return;
    }

    setFavoritePending(true);
    try {
      await toggleFavorite({ spotId });
    } catch {
      Alert.alert("Couldn't update favourites", "Check your connection and try again.");
    } finally {
      setFavoritePending(false);
    }
  }

  function confirmDelete() {
    Alert.alert("Delete this spot?", "Its photos are removed too. This can't be undone.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          try {
            await removeSpot({ id: spotId });
            router.back();
          } catch {
            Alert.alert("Couldn't delete", "Check your connection and try again.");
          }
        },
      },
    ]);
  }

  async function updateNeedsWork(needsWork: boolean) {
    try {
      await setNeedsWork({ id: spotId, needsWork });
    } catch {
      Alert.alert("Couldn't update the tag", "Try again.");
    }
  }

  function confirmNeedsWork() {
    if (!describesWork(spotNotes, spotPhotoCount)) {
      Alert.alert(
        "Show what needs doing first",
        "Add notes or photos that show what needs fixing, then tag the spot.",
        [
          { text: "Cancel", style: "cancel" },
          {
            text: "Edit spot",
            onPress: () => router.push({ pathname: "/spot/edit/[id]", params: { id: spotId } }),
          },
        ],
      );
      return;
    }
    Alert.alert(
      "Tag as needing work?",
      "It tells local skaters you're open to them fixing it up.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Tag it", onPress: () => runGated(() => updateNeedsWork(true)) },
      ],
    );
  }

  function confirmDiscardEdit(verb: "Discard" | "Withdraw") {
    Alert.alert(
      `${verb} your edit?`,
      "Your spot stays as it is now, and your changes are deleted.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: verb,
          style: "destructive",
          onPress: () => {
            void discardEdit({ spotId }).catch(() =>
              Alert.alert("Couldn't discard the edit", "Check your connection and try again."),
            );
          },
        },
      ],
    );
  }

  async function publish() {
    setPublishing(true);
    try {
      await makePublic({ id: spotId });
    } catch {
      Alert.alert("Couldn't make it public", "Check your connection and try again.");
    } finally {
      setPublishing(false);
    }
  }

  const needsWorkIcon = <HammerIcon size={13} color={colors.ink} />;
  const fix = spot.fix;
  // Kept after the tag comes off, as the record of who did the work.
  const fixedRow = fix !== null && {
    icon: needsWorkIcon,
    title: `Fixed up by ${fix.by}`,
    // With no photos of its own, the gallery is only the fix, so "the last" would mislead.
    body: `${formatMonthYear(fix.at)}. ${spot.photoUrls.length === 0 ? "The" : "The last"} ${
      fix.photoUrls.length === 1 ? "photo shows" : `${fix.photoUrls.length} photos show`
    } the fix.`,
  };
  const added = `Added ${formatMonthYear(spot._creationTime)}`;
  const byline = `${added} by ${spot.isOwner ? "you" : spot.createdByName}`;

  return (
    <View className="flex-1 bg-base">
      <Stack.Screen options={{ headerShown: false }} />
      <ScrollView
        contentContainerStyle={{
          paddingTop: detailHeaderHeight,
          paddingBottom: insets.bottom + 104,
        }}
      >
        <PhotoCarousel
          urls={fix ? [...spot.photoUrls, ...fix.photoUrls] : spot.photoUrls}
          spotName={spot.name}
          variant="gallery"
          credit={
            fix
              ? {
                  fromIndex: spot.photoUrls.length,
                  label: `Fixed up by ${fix.by}`,
                  date: formatMonthYear(fix.at),
                }
              : undefined
          }
        />

        <View className="px-5">
          <Text className="font-sans-semibold text-[26px] tracking-tight text-ink">
            {spot.name}
          </Text>
          {address ? <Text className="mt-1 font-sans text-[14px] text-mute">{address}</Text> : null}
          {spot.needsWork ? (
            <View className="mt-2.5 flex-row items-center gap-1.5 self-start rounded-full border border-white/20 bg-white/10 px-3 py-1.5">
              <HammerIcon size={12} color={colors.ink} />
              <Text className="font-sans-semibold text-[12px] text-ink">Needs work</Text>
            </View>
          ) : null}

          {spot.isPendingReview ? (
            <Card className="mt-4 border-bust-medium/30 p-4">
              <Text className="font-sans-semibold text-[15px] text-ink">Waiting for review</Text>
              <Text className="mt-1 font-sans text-[13px] leading-relaxed text-mute">
                This version is awaiting admin approval. Until then, it is visible only to you and
                administrators.
              </Text>
            </Card>
          ) : null}
          {spot.changesRequested ? (
            <Card className="mt-4 border-bust-medium/30 p-4">
              <Text className="font-sans-medium text-[11px] text-bust-medium">
                CHANGES REQUESTED
              </Text>
              <Text className="mt-1.5 font-sans text-[13px] leading-relaxed text-mute">
                Before this goes on the map, YYC Skate Spots asked:
              </Text>
              <View className="mt-2 border-l-2 border-white/20 pl-3">
                <Text className="font-sans text-[15px] leading-relaxed text-ink">
                  {spot.changesRequested.message}
                </Text>
              </View>
              <Text className="mt-3 font-sans text-[12px] leading-relaxed text-mute">
                No strike was added. Until you resubmit, only you and administrators can see it.
              </Text>
              <Button
                label="Edit and resubmit"
                className="mt-4"
                onPress={() => router.push({ pathname: "/spot/edit/[id]", params: { id: spotId } })}
              />
            </Card>
          ) : null}
          {spot.pendingEdit?.status === "sent_back" && spot.pendingEdit.feedback ? (
            <Card className="mt-4 border-bust-medium/30 p-4">
              <Text className="font-sans-medium text-[11px] text-bust-medium">EDIT SENT BACK</Text>
              <Text className="mt-1.5 font-sans text-[13px] leading-relaxed text-mute">
                Your edit wasn’t approved yet. Your spot is still live as before. YYC Skate Spots
                said:
              </Text>
              <View className="mt-2 border-l-2 border-white/20 pl-3">
                <Text className="font-sans text-[15px] leading-relaxed text-ink">
                  {spot.pendingEdit.feedback.message}
                </Text>
              </View>
              <Text className="mt-3 font-sans text-[12px] leading-relaxed text-mute">
                No strike was added.
              </Text>
              <Button
                label="Revise edit"
                className="mt-4"
                onPress={() => router.push({ pathname: "/spot/edit/[id]", params: { id: spotId } })}
              />
              <Pressable
                accessibilityRole="button"
                onPress={() => confirmDiscardEdit("Discard")}
                className="mt-1 py-2.5 active:opacity-80"
              >
                <Text className="text-center font-sans-semibold text-[14px] text-bust-high">
                  Discard edit
                </Text>
              </Pressable>
            </Card>
          ) : null}
          {spot.isPrivate ? (
            <Card className="mt-4 p-4">
              <View className="flex-row items-center gap-2">
                <LockIcon size={14} color={colors.ink} />
                <Text className="font-sans-semibold text-[15px] text-ink">Private spot</Text>
              </View>
              <Text className="mt-1 font-sans text-[13px] leading-relaxed text-mute">
                Only you can see it. Sharing sends a map pin rather than this page. Making it public
                sends it for a quick review, then onto the map for everyone.
              </Text>
              <Button
                label={publishing ? "Making public…" : "Make public"}
                disabled={publishing || !gateReady}
                className="mt-4"
                onPress={() =>
                  Alert.alert(
                    "Make this spot public?",
                    "It goes to an admin for review, then onto the map for everyone.",
                    [
                      { text: "Cancel", style: "cancel" },
                      { text: "Make public", onPress: () => runGated(publish) },
                    ],
                  )
                }
              />
            </Card>
          ) : null}

          <View className="mt-4 flex-row flex-wrap">
            <Fact label="Type" value={formatSpotTypes(spot.types)} column={0} />
            <Fact
              label="Distance"
              value={coords ? formatDistance(distanceKm(coords, spot)) : "—"}
              column={1}
            />
            <Fact
              label="Bust factor"
              value={BUST_FACTOR_LABELS[spot.bustFactor]}
              dotColor={BUST_FACTOR_COLORS[spot.bustFactor]}
              column={0}
            />
            <Fact
              label="Surface"
              value={spot.surface ? SURFACE_LABELS[spot.surface] : "—"}
              column={1}
            />
          </View>
          <Hairline />

          {spot.notes ? (
            <Text className="mt-4 font-sans text-[15px] leading-relaxed text-ink/90">
              {spot.notes}
            </Text>
          ) : null}
          <Text className="mt-4 font-sans text-[12px] text-mute">{byline}</Text>

          {spot.isOwner ? (
            <RowCard
              label="YOUR SPOT"
              rows={[
                // Nothing to do while it waits, so it stays a quiet row; a sent-back edit gets
                // the card above instead.
                spot.pendingEdit?.status === "pending" && {
                  icon: <ClockIcon size={13} color={colors.bust.medium} />,
                  title: "Edit waiting for review",
                  body: `Waiting: ${describeEditedFields(spot.pendingEdit.changes)}. Everyone sees the current version until it’s approved.`,
                  // A banned owner can't open the editor, but can still take their edit back.
                  action: isBanned
                    ? {
                        label: "Withdraw",
                        accessibilityLabel: "Withdraw your edit",
                        onPress: () => confirmDiscardEdit("Withdraw"),
                      }
                    : {
                        label: "View",
                        accessibilityLabel: "View your edit",
                        onPress: () =>
                          router.push({ pathname: "/spot/edit/[id]", params: { id: spotId } }),
                      },
                },
                fixedRow,
                spot.needsWork &&
                  (spot.pendingFix
                    ? {
                        // Someone has done the work, so the tag stays until an admin decides.
                        icon: needsWorkIcon,
                        title: "Needs work",
                        body: "Someone sent photos of a fix. An admin is checking them.",
                      }
                    : {
                        icon: needsWorkIcon,
                        title: "Needs work",
                        body: "Local skaters know they can fix it up. Say what needs doing in the notes.",
                        action: {
                          label: "Remove",
                          accessibilityLabel: "Remove needs work tag",
                          onPress: () => void updateNeedsWork(false),
                        },
                      }),
                spot.allowAdminPhotos === true && {
                  title: "Admin photos allowed",
                  body: "YYC Skate Spots can add photos if they are able to.",
                  action: {
                    label: "Withdraw",
                    accessibilityLabel: "Withdraw photo permission",
                    onPress: () => {
                      void setAdminPhotoPermission({ id: spotId, allowed: false }).catch(() =>
                        Alert.alert("Couldn't update permission", "Try again."),
                      );
                    },
                  },
                },
              ]}
            />
          ) : (
            <RowCard
              label="THIS SPOT"
              rows={[
                fixedRow,
                spot.needsWork &&
                  (spot.pendingFix
                    ? {
                        icon: needsWorkIcon,
                        title: "Needs work",
                        body:
                          spot.pendingFix === "mine"
                            ? "Your photos of the fix are waiting for an admin to check them."
                            : "Someone sent photos of a fix. It's waiting for review.",
                      }
                    : {
                        icon: needsWorkIcon,
                        title: "Needs work",
                        body: `The person who added it is open to locals fixing it up. ${
                          spot.notes?.trim()
                            ? "Details in the notes."
                            : "Refer to photos for details."
                        }`,
                        action: {
                          label: "I fixed it",
                          accessibilityLabel: "Send photos of your fix",
                          onPress: () =>
                            router.push({ pathname: "/spot/fix/[id]", params: { id: spotId } }),
                        },
                      }),
                spot.myReportReason
                  ? {
                      title: "Report under review",
                      body: `You reported it as “${reportReasonLabel(spot.myReportReason)}”. An admin will review it.`,
                    }
                  : {
                      title: "Spot not right?",
                      body: "Report a dead spot or another problem.",
                      action: {
                        label: "Report",
                        accessibilityLabel: "Report this spot",
                        onPress: () =>
                          router.push({ pathname: "/spot/report/[id]", params: { id: spotId } }),
                      },
                    },
              ]}
            />
          )}
        </View>
      </ScrollView>

      {/* The opaque toolbar keeps the initial photo clear of system status-bar content. */}
      <View
        pointerEvents="none"
        className="absolute inset-x-0 top-0 items-center justify-end bg-base pb-5"
        style={{ height: detailHeaderHeight }}
      >
        <Text className="font-sans-semibold text-[12px] uppercase tracking-widest text-mute">
          Spot details
        </Text>
      </View>
      {backButton}
      <View className="absolute right-4 flex-row gap-2" style={{ top: insets.top + 8 }}>
        {spot.isPendingReview || spot.changesRequested ? null : (
          <>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Share spot"
              onPress={() => void handleShare()}
              className="h-9 w-9 items-center justify-center rounded-full border border-white/10 active:opacity-80"
              style={{ backgroundColor: "rgba(30,32,36,0.72)" }}
            >
              <ShareIcon size={18} color={colors.ink} />
            </Pressable>
            {/* Favourites only hold published spots, and a private one is already the owner's. */}
            {spot.isPrivate ? null : (
              <FavoriteButton
                isFavorite={spot.isFavorite}
                busy={favoritePending}
                disabled={!authLoaded}
                onPress={() => void handleToggleFavorite()}
              />
            )}
          </>
        )}
        {/* Only the owner gets the menu; the server rejects anyone else anyway. */}
        {spot.isOwner ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Spot options"
            onPress={() =>
              Alert.alert(
                spot.name,
                undefined,
                [
                  {
                    text: "Edit spot",
                    onPress: () =>
                      router.push({ pathname: "/spot/edit/[id]", params: { id: spotId } }),
                  },
                  // Nobody else sees a private spot, so there is no one to fix it up, a fixed spot
                  // can't be tagged again, and a banned owner can't tag; the item waits until that
                  // status has loaded. Removing the tag lives on the Your spot card instead.
                  ...(spot.isPrivate || spot.needsWork || spot.isFixed || isBanned || !gateReady
                    ? []
                    : [{ text: "Tag as needs work", onPress: confirmNeedsWork }]),
                  { text: "Delete spot", style: "destructive", onPress: confirmDelete },
                  { text: "Cancel", style: "cancel" },
                ],
                // Android shows at most three buttons, so Cancel can drop off a four-button
                // menu; tapping outside still has to close it.
                { cancelable: true },
              )
            }
            className="h-9 w-9 items-center justify-center rounded-full border border-white/10 active:opacity-80"
            style={{ backgroundColor: "rgba(30,32,36,0.72)" }}
          >
            <MoreIcon size={18} color={colors.ink} />
          </Pressable>
        ) : null}
      </View>

      <View
        className="absolute inset-x-0 bottom-0 border-t border-white/10 bg-base px-5 pt-3"
        style={{ paddingBottom: insets.bottom + 12 }}
      >
        <Button
          label="Take Me There"
          icon={<NavigateIcon size={17} color={colors.ink} />}
          onPress={() => void handleDirections()}
        />
      </View>
      {standardsSheet}
    </View>
  );
}
