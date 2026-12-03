import { api } from "@convex/_generated/api";
import type { FunctionReturnType } from "convex/server";
import { useMutation, useQuery } from "convex/react";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { BackIcon } from "@/components/icons";
import { ModerationReasonPicker } from "@/components/moderation-reason-picker";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { ReportReason } from "@/lib/spot-standards";
import { useRevealFieldOnKeyboard } from "@/lib/use-reveal-field-on-keyboard";
import { colors } from "@/theme/colors";

const MAX_TEXT_LENGTH = 500;
type RemovalResult = FunctionReturnType<typeof api.moderation.removeSpot>;

/** Final admin removal form, separated from review so deletion requires an explicit reason. */
export default function AdminRemoveSpotScreen() {
  // The version the review screen showed. The form's own query updates live, so deciding on it
  // could land on an edit the admin never looked at.
  const { id, version } = useLocalSearchParams<{ id: string; version?: string }>();
  const reviewedVersion = version === undefined ? undefined : Number(version);
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const viewer = useQuery(api.moderation.viewer);
  const isAdmin = viewer?.isAdmin === true;
  const spot = useQuery(api.moderation.getSpot, isAdmin ? { id } : "skip");
  const removeSpot = useMutation(api.moderation.removeSpot);
  const banContributor = useMutation(api.moderation.banContributor);
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [ownerMessage, setOwnerMessage] = useState("");
  const [details, setDetails] = useState("");
  const [showDetails, setShowDetails] = useState(false);
  const { scrollRef, onFieldLayout, onFieldFocus } = useRevealFieldOnKeyboard();
  const [working, setWorking] = useState(false);
  const [result, setResult] = useState<RemovalResult | null>(null);
  const [banApplied, setBanApplied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const header = (
    <View
      className="flex-row items-center gap-3 border-b border-white/10 px-5 pb-4"
      style={{ paddingTop: insets.top + 12 }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Back"
        hitSlop={8}
        onPress={() => router.back()}
        className="h-9 w-9 items-center justify-center rounded-full border border-white/10 active:opacity-80"
      >
        <BackIcon size={18} color={colors.ink} />
      </Pressable>
      <Text className="font-sans-semibold text-[20px] tracking-tight text-ink">Remove spot</Text>
    </View>
  );

  function confirmRemoval() {
    if (!reason || !spot) {
      setError("Choose the reason for removal.");
      return;
    }
    Alert.alert(
      `Remove ${spot.name}?`,
      spot.creator.isSeeded
        ? "The spot and its photos will be deleted."
        : `The spot and its photos will be deleted. The contributor will receive a private removal notice. ${
            reason === "gone_or_unusable"
              ? "No strike is added for a dead spot."
              : "This adds a strike to their record."
          }`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Remove",
          style: "destructive",
          onPress: async () => {
            setWorking(true);
            setError(null);
            try {
              setResult(
                await removeSpot({
                  spotId: spot._id,
                  expectedReviewVersion: reviewedVersion,
                  reason,
                  ...(ownerMessage.trim() ? { ownerMessage: ownerMessage.trim() } : {}),
                  ...(details.trim() ? { details: details.trim() } : {}),
                }),
              );
            } catch {
              // Production hides the server's reason, which may be a stale-screen refusal, and
              // retrying here would resend the same version.
              setError(
                "Couldn't remove the spot. It may have changed while you were deciding; go back and check it.",
              );
            } finally {
              setWorking(false);
            }
          },
        },
      ],
    );
  }

  function confirmBan() {
    if (!result?.contributorModerationId) return;
    const moderationUserId = result.contributorModerationId;
    Alert.alert(
      "Ban this contributor?",
      "They will still be able to sign in, browse, and delete their remaining spots.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Ban",
          style: "destructive",
          onPress: async () => {
            setWorking(true);
            try {
              await banContributor({ moderationUserId });
              setBanApplied(true);
            } catch {
              Alert.alert("Couldn't ban contributor", "Check your connection and try again.");
            } finally {
              setWorking(false);
            }
          },
        },
      ],
    );
  }

  if (viewer === undefined || (isAdmin && spot === undefined && result === null)) {
    return (
      <View className="flex-1 bg-base">
        <Stack.Screen options={{ headerShown: false }} />
        {header}
        <ActivityIndicator color={colors.mute} className="mt-12" />
      </View>
    );
  }

  if (!isAdmin) {
    return (
      <View className="flex-1 bg-base">
        <Stack.Screen options={{ headerShown: false }} />
        {header}
        <View className="flex-1 items-center justify-center px-8">
          <Text className="font-sans-semibold text-[17px] text-ink">Administrator access only</Text>
        </View>
      </View>
    );
  }

  if (result) {
    return (
      <View className="flex-1 bg-base">
        <Stack.Screen options={{ headerShown: false }} />
        {header}
        <ScrollView
          contentContainerStyle={{
            flexGrow: 1,
            justifyContent: "center",
            paddingHorizontal: 20,
            paddingVertical: 24,
          }}
        >
          <Card className="p-5">
            <Text className="font-sans-medium text-[11px] text-mute">SPOT REMOVED</Text>
            <Text className="mt-2 font-sans-semibold text-[22px] tracking-tight text-ink">
              Review complete
            </Text>
            <Text className="mt-3 font-sans text-[14px] leading-relaxed text-mute">
              {result.strikeCount > 0
                ? `The spot is no longer public. This is confirmed removal ${result.strikeCount} for the contributor.`
                : "The spot is no longer public. No contributor strike was added."}
            </Text>
          </Card>

          {result.eligibleForBan && result.contributorModerationId ? (
            <Card className="mt-3 border-bust-high/30 p-5">
              <Text className="font-sans-semibold text-[16px] text-ink">
                {banApplied ? "Contribution access removed" : "Contributor is eligible for a ban"}
              </Text>
              <Text className="mt-1 font-sans text-[13px] leading-relaxed text-mute">
                {banApplied
                  ? "They can still sign in, browse, and delete their remaining spots."
                  : "The threshold is three confirmed removals. The ban remains a separate manual decision."}
              </Text>
              {!banApplied ? (
                <Button
                  label={working ? "Banning…" : "Ban contributor"}
                  variant="danger"
                  disabled={working}
                  onPress={confirmBan}
                  className="mt-4"
                />
              ) : null}
            </Card>
          ) : null}

          <Button
            label="Back to review queue"
            onPress={() => router.dismissTo("/admin")}
            className="mt-4"
          />
        </ScrollView>
      </View>
    );
  }

  if (spot === undefined) {
    return (
      <View className="flex-1 bg-base">
        <Stack.Screen options={{ headerShown: false }} />
        {header}
        <ActivityIndicator color={colors.mute} className="mt-12" />
      </View>
    );
  }

  if (spot === null) {
    return (
      <View className="flex-1 bg-base">
        <Stack.Screen options={{ headerShown: false }} />
        {header}
        <View className="flex-1 items-center justify-center px-8">
          <Text className="font-sans-semibold text-[17px] text-ink">This spot is gone</Text>
        </View>
      </View>
    );
  }

  return (
    <View className="flex-1 bg-base">
      <Stack.Screen options={{ headerShown: false }} />
      {header}
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        className="flex-1"
      >
        <ScrollView
          ref={scrollRef}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          automaticallyAdjustKeyboardInsets
          contentContainerStyle={{
            paddingHorizontal: 20,
            paddingTop: 20,
            paddingBottom: insets.bottom + 32,
          }}
        >
          <Card className="border-bust-high/30 p-4">
            <Text className="font-sans-medium text-[11px] text-bust-high">REMOVING</Text>
            <Text className="mt-1 font-sans-semibold text-[18px] text-ink">{spot.name}</Text>
            <Text className="mt-2 font-sans text-[13px] leading-relaxed text-mute">
              Choose why this spot is being removed. The reason and your message appear in the
              contributor’s private removal notice. Dead-spot removal does not add a strike.
            </Text>
          </Card>

          <Text className="mt-5 mb-2 px-1 font-sans-medium text-[11px] text-mute">
            REMOVAL REASON
          </Text>
          <ModerationReasonPicker
            value={reason}
            onChange={(selectedReason) => {
              setReason(selectedReason);
              setError(null);
            }}
          />

          {reason === "gone_or_unusable" ? (
            <Text className="mt-3 font-sans text-[13px] text-bust-low">
              No contributor strike will be added for a dead spot.
            </Text>
          ) : null}
          <View onLayout={onFieldLayout("message")}>
            <Text className="mt-5 mb-2 px-1 font-sans-medium text-[11px] text-mute">
              MESSAGE TO CONTRIBUTOR (OPTIONAL)
            </Text>
            <Card className="px-4 py-3">
              <TextInput
                value={ownerMessage}
                onChangeText={setOwnerMessage}
                onFocus={onFieldFocus("message")}
                maxLength={MAX_TEXT_LENGTH}
                placeholder="What was wrong with this spot?"
                placeholderTextColor={colors.mute}
                multiline
                textAlignVertical="top"
                accessibilityLabel="Message to contributor"
                accessibilityHint="The contributor sees this word for word"
                className="min-h-[96px] max-h-[160px] font-sans text-[14px] leading-relaxed text-ink"
                style={{ paddingVertical: 0 }}
              />
            </Card>
            <View className="mt-1.5 flex-row justify-between px-1">
              <Text className="font-sans text-[11px] text-mute">
                They’ll see this word for word.
              </Text>
              <Text className="font-sans text-[11px] text-mute">
                {ownerMessage.length}/{MAX_TEXT_LENGTH}
              </Text>
            </View>
          </View>

          {showDetails ? (
            <View onLayout={onFieldLayout("note")}>
              <Text className="mt-5 mb-2 px-1 font-sans-medium text-[11px] text-mute">
                INTERNAL NOTE (OPTIONAL)
              </Text>
              <Card className="px-4 py-3">
                <TextInput
                  value={details}
                  onChangeText={setDetails}
                  onFocus={onFieldFocus("note")}
                  autoFocus
                  maxLength={MAX_TEXT_LENGTH}
                  placeholder="Only administrators see this"
                  placeholderTextColor={colors.mute}
                  multiline
                  textAlignVertical="top"
                  accessibilityLabel="Internal note"
                  className="min-h-[96px] max-h-[160px] font-sans text-[14px] leading-relaxed text-ink"
                  style={{ paddingVertical: 0 }}
                />
              </Card>
              <Text className="mt-1.5 px-1 text-right font-sans text-[11px] text-mute">
                {details.length}/{MAX_TEXT_LENGTH}
              </Text>
            </View>
          ) : (
            <Pressable
              accessibilityRole="button"
              hitSlop={8}
              onPress={() => setShowDetails(true)}
              className="mt-4 self-start px-1 active:opacity-80"
            >
              <Text className="font-sans-medium text-[13px] text-mute">+ Add internal note</Text>
            </Pressable>
          )}

          {error ? (
            <Text className="mt-3 font-sans text-[13px] text-bust-high">{error}</Text>
          ) : null}
          <Button
            label={working ? "Removing…" : "Remove spot"}
            variant="danger"
            disabled={working}
            onPress={confirmRemoval}
            className="mt-4"
          />
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}
