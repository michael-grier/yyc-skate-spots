import { useClerk, useUser } from "@clerk/expo";
import { api } from "@convex/_generated/api";
import { publicDisplayName } from "@convex/displayNames";
import { PRIVATE_SPOTS_PER_PUBLISHED } from "@convex/privateSpots";
import type { FunctionReturnType } from "convex/server";
import { useAction, useQuery } from "convex/react";
import * as AppleAuthentication from "expo-apple-authentication";
import { useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Alert, FlatList, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { DisplayNameSheet } from "@/components/display-name-sheet";
import { BellIcon, ChevronRightIcon, LockIcon } from "@/components/icons";
import { PublicSiteLinks } from "@/components/public-site-links";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/cn";
import { appIdentity } from "@/lib/env";
import { privateSpotQuota } from "@/lib/private-spot-quota";
import { BUST_FACTOR_COLORS, BUST_FACTOR_LABELS, formatSpotTypes } from "@/lib/spot-labels";
import { reportReasonLabel } from "@/lib/spot-standards";
import { colors } from "@/theme/colors";

function initialsOf(name: string | null | undefined, email: string | undefined) {
  const source = name?.trim() || email || "";
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

type ProfileList = "favorites" | "mine";
type ProfileSpot = FunctionReturnType<typeof api.spots.mine>[number];

function isAppleCancellation(error: unknown) {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "ERR_REQUEST_CANCELED"
  );
}

type ProfileSegmentProps = {
  label: string;
  count: number | undefined;
  selected: boolean;
  onPress: () => void;
};

/** One half of the profile's Favourites / Your spots switcher. */
function ProfileSegment({ label, count, selected, onPress }: ProfileSegmentProps) {
  const countLabel = count === undefined ? "loading" : `${count} ${count === 1 ? "spot" : "spots"}`;

  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityLabel={`${label}, ${countLabel}`}
      accessibilityState={{ selected }}
      onPress={onPress}
      className={cn("flex-1 rounded-xl px-3 py-2.5", selected && "bg-white/10")}
    >
      <Text
        className={cn(
          "text-center text-[13px]",
          selected ? "font-sans-semibold text-ink" : "font-sans-medium text-mute",
        )}
      >
        {label} <Text className="text-mute">{count ?? "…"}</Text>
      </Text>
    </Pressable>
  );
}

/** Signed-in Account tab with saved and submitted spot lists. */
export function ProfileView() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user } = useUser();
  const profile = useQuery(api.profiles.me);
  const displayName =
    profile === undefined ? publicDisplayName(user?.fullName) : profile?.displayName;
  const [editingName, setEditingName] = useState(false);
  const { setActive, signOut } = useClerk();
  const deleteAccount = useAction(api.accountDeletion.deleteAccount);
  const favorites = useQuery(api.favorites.list);
  const mySpots = useQuery(api.spots.mine);
  const [activeList, setActiveList] = useState<ProfileList>("favorites");
  const [isDeleting, setIsDeleting] = useState(false);
  const moderation = useQuery(api.moderation.viewer);
  const reviewCount = useQuery(api.moderation.reviewCount, moderation?.isAdmin ? {} : "skip");
  const unreadUpdates = useQuery(api.notices.unreadCount);
  // The server stops counting at ten, so ten means "more than nine".
  const unreadLabel = unreadUpdates ? (unreadUpdates > 9 ? "9+" : String(unreadUpdates)) : null;
  const email = user?.primaryEmailAddress?.emailAddress;
  const activeSpots: ProfileSpot[] | undefined =
    activeList === "favorites"
      ? favorites?.map((spot) => ({
          status: "active" as const,
          ...spot,
          adminPhotosUnseen: false,
          // Favourites can be anyone's, and an edit is its owner's business.
          editStatus: null,
        }))
      : mySpots;
  const privateQuota = mySpots ? privateSpotQuota(mySpots) : null;
  const emptyMessage =
    activeList === "favorites"
      ? "No favourites yet. Tap the heart on a spot to save it here."
      : "Nothing yet. Spots you add from the Add tab show up here.";

  const performAccountDeletion = async () => {
    setIsDeleting(true);
    try {
      let result = await deleteAccount({});
      if (result.status === "appleAuthorizationRequired") {
        const credential = await AppleAuthentication.refreshAsync({
          user: result.appleUserId,
        });
        if (!credential.authorizationCode) {
          throw new Error("Apple did not return an authorization code.");
        }
        result = await deleteAccount({
          appleAuthorizationCode: credential.authorizationCode,
          appleClientId: appIdentity.bundleId,
        });
      }
      if (result.status !== "complete") {
        throw new Error("Account deletion did not complete.");
      }

      // Clerk may report the now-deleted remote session as missing. Explicitly
      // clear the active local session in that case. Session cleanup cannot
      // change the result after the server has permanently deleted the account.
      try {
        await signOut();
      } catch {
        await setActive({ session: null }).catch(() => undefined);
      }
      Alert.alert(
        "Account deleted",
        "Your account and all associated data have been permanently deleted.",
      );
    } catch (error) {
      if (!isAppleCancellation(error)) {
        Alert.alert(
          "Couldn’t delete account",
          "We couldn’t confirm completion. Please try again—the process will safely resume where it stopped.",
        );
      }
    } finally {
      setIsDeleting(false);
    }
  };

  const confirmAccountDeletion = () => {
    Alert.alert(
      "Delete account?",
      "This permanently deletes your account, submitted spots, photos, favourites, reports, and moderation history. This can’t be undone.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete account",
          style: "destructive",
          onPress: performAccountDeletion,
        },
      ],
    );
  };

  return (
    <>
      <FlatList
        className="flex-1 bg-base"
        contentContainerStyle={{
          paddingTop: insets.top + 24,
          paddingHorizontal: 20,
          paddingBottom: insets.bottom + 24,
        }}
        data={activeSpots ?? []}
        keyExtractor={(spot) => spot._id}
        extraData={activeList}
        ListHeaderComponent={
          <>
            <View className="flex-row items-center justify-between">
              <Text className="font-sans-semibold text-[26px] tracking-tight text-ink">
                Profile
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={unreadLabel ? `Updates, ${unreadLabel} new` : "Updates"}
                hitSlop={8}
                onPress={() => router.push("/updates")}
                className="h-11 w-11 items-center justify-center rounded-full border border-white/10 bg-card active:opacity-80"
              >
                <BellIcon size={22} color={colors.ink} />
                {unreadLabel ? (
                  <View className="absolute -right-1.5 -top-1.5 min-w-[18px] items-center rounded-full border-2 border-base bg-bust-low px-1">
                    <Text className="font-sans-semibold text-[11px]" style={{ color: colors.base }}>
                      {unreadLabel}
                    </Text>
                  </View>
                ) : null}
              </Pressable>
            </View>
            <Card className="mt-6 flex-row items-center gap-3 px-4 py-3">
              <View className="h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-white/5">
                <Text className="font-sans-semibold text-[13px] text-silver">
                  {initialsOf(displayName, email)}
                </Text>
              </View>
              <View className="flex-1">
                {displayName ? (
                  <Text numberOfLines={1} className="font-sans-semibold text-[16px] text-ink">
                    {displayName}
                  </Text>
                ) : null}
                {email ? (
                  <Text numberOfLines={1} className="font-sans text-[13px] text-mute">
                    {email}
                  </Text>
                ) : null}
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Edit display name"
                disabled={profile === undefined || isDeleting}
                onPress={() => setEditingName(true)}
                hitSlop={8}
                className="px-2 py-3 active:opacity-80"
              >
                <Text className="font-sans-semibold text-[13px] text-silver">Edit</Text>
              </Pressable>
            </Card>

            {moderation?.isAdmin ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => router.push("/admin")}
                className="mt-3 active:opacity-90"
              >
                <Card className="flex-row items-center gap-3 p-4">
                  <View className="flex-1">
                    <Text className="font-sans-semibold text-[15px] text-ink">Review spots</Text>
                    {reviewCount ? (
                      <Text className="mt-1 font-sans-medium text-[12px] text-bust-low">
                        {reviewCount} {reviewCount === 1 ? "spot needs" : "spots need"} review
                      </Text>
                    ) : (
                      <Text className="mt-1 font-sans text-[12px] text-mute">
                        Check recent submissions, reports, and ban eligibility.
                      </Text>
                    )}
                  </View>
                  {reviewCount ? (
                    <View className="min-w-6 items-center rounded-full bg-bust-low px-2 py-0.5">
                      <Text
                        className="font-sans-semibold text-[12px]"
                        style={{ color: colors.base }}
                      >
                        {reviewCount}
                      </Text>
                    </View>
                  ) : null}
                  <ChevronRightIcon size={18} color={colors.mute} />
                </Card>
              </Pressable>
            ) : null}

            {moderation?.isBanned ? (
              <Card className="mt-3 p-4">
                <Text className="font-sans-semibold text-[15px] text-ink">
                  Contribution access removed
                </Text>
                <Text className="mt-1 font-sans text-[13px] leading-relaxed text-mute">
                  You can browse and delete your existing spots, but you cannot add, edit, upload,
                  or report.
                </Text>
                <Pressable
                  accessibilityRole="link"
                  onPress={() => router.push("/standards")}
                  className="mt-2 self-start py-1 active:opacity-80"
                >
                  <Text className="font-sans-semibold text-[13px] text-silver">
                    Read the spot standards
                  </Text>
                </Pressable>
              </Card>
            ) : null}

            {privateQuota ? (
              <Card className="mt-3 flex-row items-center gap-3 p-4">
                <LockIcon size={16} color={colors.silver} />
                <View className="flex-1">
                  <Text className="font-sans-semibold text-[15px] text-ink">Private spots</Text>
                  <Text className="mt-1 font-sans text-[12px] text-mute">
                    Each spot you publish adds {PRIVATE_SPOTS_PER_PUBLISHED} more.
                  </Text>
                </View>
                <Text
                  accessibilityLabel={`${privateQuota.used} of ${privateQuota.allowed} private spots used`}
                  className="font-sans-semibold text-[15px] text-ink"
                >
                  {privateQuota.used} <Text className="text-mute">of {privateQuota.allowed}</Text>
                </Text>
              </Card>
            ) : null}

            <View className="mt-7 flex-row rounded-2xl border border-white/10 bg-card p-1">
              <ProfileSegment
                label="Favourites"
                count={favorites?.length}
                selected={activeList === "favorites"}
                onPress={() => setActiveList("favorites")}
              />
              <ProfileSegment
                label="Your spots"
                count={mySpots?.length}
                selected={activeList === "mine"}
                onPress={() => setActiveList("mine")}
              />
            </View>

            {activeSpots === undefined ? (
              <ActivityIndicator
                accessibilityLabel={`Loading ${activeList === "favorites" ? "favourites" : "your spots"}`}
                color={colors.mute}
                className="mt-4 self-start px-1"
              />
            ) : null}
            {activeSpots?.length === 0 ? (
              <Text className="mt-4 px-1 font-sans text-[14px] text-mute">{emptyMessage}</Text>
            ) : null}
            {activeSpots && activeSpots.length > 0 ? <View className="h-4" /> : null}
          </>
        }
        renderItem={({ item }) => (
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push({ pathname: "/spot/[id]", params: { id: item._id } })}
            className="active:opacity-90"
          >
            <Card className="mb-2 flex-row items-center gap-3 px-4 py-3">
              <View className="flex-1">
                <Text numberOfLines={1} className="font-sans-semibold text-[15px] text-ink">
                  {item.name}
                </Text>
                {"adminPhotosUnseen" in item && item.adminPhotosUnseen ? (
                  <Text className="mt-2 font-sans-medium text-[12px] text-bust-low">
                    New photos from admin
                  </Text>
                ) : null}
                {item.status === "removed" ? (
                  <View className="mt-1">
                    <Text className="font-sans text-[12px]" style={{ color: colors.bust.high }}>
                      Removed · {reportReasonLabel(item.reason)}
                    </Text>
                    <Text className="mt-0.5 font-sans text-[11px] text-mute">
                      {item.strikeNumber === 0
                        ? "No strike added"
                        : `Confirmed removal ${item.strikeNumber} · ban threshold 3`}
                    </Text>
                  </View>
                ) : item.status === "needs_changes" ? (
                  <View className="mt-1">
                    <Text className="font-sans-medium text-[12px] text-bust-medium">
                      Needs changes
                    </Text>
                    <Text className="mt-0.5 font-sans text-[11px] text-mute">
                      Tap to see what to fix
                    </Text>
                  </View>
                ) : item.status === "pending" ? (
                  <View className="mt-1">
                    <Text className="font-sans-medium text-[12px] text-bust-medium">
                      Waiting for review
                    </Text>
                    <Text className="mt-0.5 font-sans text-[11px] text-mute">
                      Visible only to you and administrators
                    </Text>
                  </View>
                ) : "editStatus" in item && item.editStatus ? (
                  // The spot is still live, so this reads as a note on it, not a status change.
                  <View className="mt-1">
                    <Text className="font-sans-medium text-[12px] text-bust-medium">
                      {item.editStatus === "pending" ? "Edit waiting for review" : "Edit sent back"}
                    </Text>
                    <Text className="mt-0.5 font-sans text-[11px] text-mute">
                      {item.editStatus === "pending"
                        ? "Live as before until it’s approved"
                        : "Still live. Tap to see why"}
                    </Text>
                  </View>
                ) : item.status === "private" ? (
                  <View className="mt-1 flex-row items-center gap-1.5">
                    <LockIcon size={12} color={colors.mute} />
                    <Text numberOfLines={1} className="font-sans text-[12px] text-mute">
                      Private · {formatSpotTypes(item.types)}
                    </Text>
                  </View>
                ) : (
                  <View className="mt-1 flex-row items-center gap-1.5">
                    <View
                      className="h-1.5 w-1.5 rounded-full"
                      style={{ backgroundColor: BUST_FACTOR_COLORS[item.bustFactor] }}
                    />
                    <Text numberOfLines={1} className="font-sans text-[12px] text-mute">
                      {formatSpotTypes(item.types)} · {BUST_FACTOR_LABELS[item.bustFactor]} bust
                    </Text>
                  </View>
                )}
              </View>
              <ChevronRightIcon size={18} color={colors.mute} />
            </Card>
          </Pressable>
        )}
        ListFooterComponent={
          <View className="mt-6">
            <Button label="Sign out" onPress={() => void signOut()} disabled={isDeleting} />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Delete account"
              disabled={isDeleting}
              onPress={confirmAccountDeletion}
              className="mt-3 min-h-11 flex-row items-center justify-center gap-2 self-center px-4 active:opacity-70 disabled:opacity-40"
            >
              {isDeleting ? <ActivityIndicator size="small" color={colors.bust.high} /> : null}
              <Text className="font-sans-semibold text-[14px]" style={{ color: colors.bust.high }}>
                {isDeleting ? "Deleting account…" : "Delete account"}
              </Text>
            </Pressable>
            <PublicSiteLinks className="mt-5" onOpenStandards={() => router.push("/standards")} />
          </View>
        }
      />
      {profile && editingName ? (
        <DisplayNameSheet
          initialName={profile.displayName}
          anonymousName={profile.anonymousName}
          onClose={() => setEditingName(false)}
        />
      ) : null}
    </>
  );
}
