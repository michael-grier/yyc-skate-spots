import { MAX_OWNER_NOTE_LENGTH } from "@convex/constants";
import {
  type LatLng,
  type ReviewedContent,
  reviewedMove,
  spotEditChanges,
} from "@convex/spotEditChanges";
import type { BottomSheetModal } from "@gorhom/bottom-sheet";
import { useRouter } from "expo-router";
import { type ReactNode, useRef, useState } from "react";
import {
  Alert,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { CheckIcon, ClockIcon } from "@/components/icons";
import { LocationPicker } from "@/components/location-picker";
import { PhotoPermissionSheet } from "@/components/photo-permission-sheet";
import { StandardsAcceptanceSheet } from "@/components/standards-acceptance-sheet";
import {
  BustFactorField,
  Field,
  NameInput,
  PhotoStrip,
  SurfaceField,
  TypeCarousel,
  VisibilityField,
} from "@/components/spot-fields";
import { StandardsLine, StandardsSheet } from "@/components/standards-sheet";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { PrivateSpotQuota } from "@/lib/private-spot-quota";
import { MAX_NOTES_LENGTH, MAX_PHOTOS, type SpotFormValues } from "@/lib/spot-form";
import { describeEditedFields, type EditedField } from "@/lib/spot-labels";
import { useDuplicateCheck } from "@/lib/use-duplicate-check";
import { useKeyboardVisible } from "@/lib/use-keyboard-visible";
import { useRevealFieldOnKeyboard } from "@/lib/use-reveal-field-on-keyboard";
import { type SpotFormSave, type StandardsAcknowledge, useSpotForm } from "@/lib/use-spot-form";
import { colors } from "@/theme/colors";

type SpotEditFormProps = {
  spotId: string;
  initialValues: SpotFormValues;
  onCancel: () => void;
  onSave: SpotFormSave;
  onAcknowledgeStandards?: StandardsAcknowledge;
  privateQuota: PrivateSpotQuota | undefined;
  skipPhotoPermission?: boolean;
  /** Set when saving puts the spot or an edit of it in front of a reviewer. */
  review?: SpotFormReview;
};

/** How a save reaches a reviewer, and the owner's note to them. */
export type SpotFormReview = {
  /** The top card's heading, such as CHANGES REQUESTED. */
  heading: string;
  /** The admin's words, quoted, when they sent the spot or edit back. */
  message?: string;
  /** Plain context instead, for a first edit to a live spot. */
  context?: string;
  note: string;
  onNoteChange: (note: string) => void;
  submitLabel: string;
  /**
   * A live spot's edit goes to review only when the name, notes, photos or (measured from
   * reviewedLocation) the pin change enough; everything else saves at once.
   */
  liveContent?: LiveContent;
  /** The note saved with an edit already waiting, which saving updates once something changes. */
  waitingEditNote?: string;
  /** Takes back an edit already waiting. */
  withdraw?: { label: string; onPress: () => void };
};

type LiveContent = ReviewedContent<string> & LatLng & { reviewedLocation: LatLng };

// A newly picked photo has no storage id yet, so its key never matches a saved one.
const photoIds = (values: SpotFormValues) =>
  values.photos.map((photo) => photo.storageId ?? photo.key);

function reviewedContent(
  values: SpotFormValues,
  reviewedLocation: LatLng,
): ReviewedContent<string> {
  return {
    name: values.name,
    notes: values.notes,
    photoIds: photoIds(values),
    location:
      values.latitude === null || values.longitude === null
        ? undefined
        : reviewedMove(reviewedLocation, {
            latitude: values.latitude,
            longitude: values.longitude,
          }),
  };
}

/** Splits an edit of a live spot into the changes that wait for review and those saved at once. */
function editSplit(values: SpotFormValues, initial: SpotFormValues, live: LiveContent) {
  const reviewed = reviewedContent(values, live.reviewedLocation);
  const direct: EditedField[] = [];
  // Order counts: the spot shows its types in the order they were picked.
  if (values.types.join() !== initial.types.join()) direct.push("types");
  if (values.bustFactor !== initial.bustFactor) direct.push("bustFactor");
  if (values.surface !== initial.surface) direct.push("surface");
  // A move too small for review shifts the live pin.
  if (
    !reviewed.location &&
    values.latitude !== null &&
    values.longitude !== null &&
    (values.latitude !== live.latitude || values.longitude !== live.longitude)
  ) {
    direct.push("location");
  }
  return { review: spotEditChanges(live, reviewed), live: direct };
}

function SplitLine({
  icon,
  label,
  fields,
}: {
  icon: ReactNode;
  label: string;
  fields: EditedField[];
}) {
  return (
    <View className="flex-row items-start gap-2 py-0.5">
      <View className="mt-[3px]">{icon}</View>
      <Text className="flex-1 font-sans text-[13px] leading-[18px] text-mute">
        <Text className="font-sans-medium text-ink">{label}</Text> {describeEditedFields(fields)}
      </Text>
    </View>
  );
}

/** Whether the owner changed anything since the form opened. */
function formChanged(values: SpotFormValues, initial: SpotFormValues) {
  const comparable = (form: SpotFormValues) => {
    const { photos: _photos, adminPhotosAddedAt: _addedAt, ...fields } = form;
    return JSON.stringify({ ...fields, photoIds: photoIds(form) });
  };
  return comparable(values) !== comparable(initial);
}

/** Other people's favourites of the spot vanish with it, so that is said before it happens. */
function confirmGoingPrivate() {
  return new Promise<boolean>((resolve) => {
    Alert.alert(
      "Make this spot private?",
      "It comes off the map for everyone else, and anyone who favourited it loses it.",
      [
        { text: "Cancel", style: "cancel", onPress: () => resolve(false) },
        { text: "Make private", onPress: () => resolve(true) },
      ],
    );
  });
}

/**
 * Notes lifted out of the form and sized to the space above the keyboard, so
 * what you type is never behind it. Editing is live — closing just puts the
 * sheet away.
 */
function NotesFocusEditor({
  visible,
  value,
  onChange,
  onClose,
}: {
  visible: boolean;
  value: string;
  onChange: (value: string) => void;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const inputRef = useRef<TextInput>(null);

  return (
    <Modal
      // Driven by the prop rather than unmounted, or there is nothing left for
      // the fade-out to animate. No statusBarTranslucent: it sets
      // FLAG_LAYOUT_NO_LIMITS on Android, which disables the window resize that
      // KeyboardAvoidingView relies on there, leaving the keyboard over the text.
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      onShow={() => inputRef.current?.focus()}
    >
      <View
        accessibilityViewIsModal
        className="flex-1 bg-black/70"
        style={{ paddingTop: insets.top }}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          className="flex-1"
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close notes"
            onPress={onClose}
            className="h-12"
          />
          <View className="mx-4 mb-3 flex-1 rounded-3xl border border-white/20 bg-card p-4">
            <View className="flex-row items-center justify-between">
              <Text className="font-sans-semibold text-[15px] text-ink">Notes</Text>
              <Pressable accessibilityRole="button" hitSlop={8} onPress={onClose}>
                <Text className="font-sans-semibold text-[14px] text-silver">Done</Text>
              </Pressable>
            </View>
            <TextInput
              ref={inputRef}
              value={value}
              onChangeText={onChange}
              placeholder="Run-up, ground, when security does laps…"
              placeholderTextColor={colors.mute}
              multiline
              textAlignVertical="top"
              // The counter below advertises this cap, so hold the input to it
              // instead of letting a save fail validation after the fact.
              maxLength={MAX_NOTES_LENGTH}
              accessibilityLabel="Notes"
              className="mt-3 flex-1 font-sans text-[15px] leading-relaxed text-ink"
              style={{ paddingVertical: 0 }}
            />
            <Text className="mt-2 text-right font-sans text-[12px] text-mute">
              {value.length} / {MAX_NOTES_LENGTH}
            </Text>
          </View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

/**
 * Editing an existing spot: everything describing the spot lives in one card so
 * a single change is a scroll-free tap, rather than a walk down six sections of
 * pills.
 */
export function SpotEditForm({
  spotId,
  initialValues,
  onCancel,
  onSave,
  onAcknowledgeStandards,
  privateQuota,
  skipPhotoPermission,
  review,
}: SpotEditFormProps) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const standardsRef = useRef<BottomSheetModal>(null);
  const keyboardVisible = useKeyboardVisible();
  const { scrollRef, onFieldLayout, onFieldFocus } = useRevealFieldOnKeyboard();
  const [notesOpen, setNotesOpen] = useState(false);
  const {
    values,
    errors,
    saving,
    photoPermissionOpen,
    choosePhotoPermission,
    resumeAfterPhotoPermission,
    closePhotoPermission,
    standardsOpen,
    acknowledgingStandards,
    location,
    setField,
    setValues,
    addPhotos,
    removePhoto,
    save,
    closeStandards,
    acknowledgeStandardsAndSave,
  } = useSpotForm(initialValues, onSave, onAcknowledgeStandards, skipPhotoPermission);
  const { confirmNotDuplicate, duplicateSheet } = useDuplicateCheck(spotId);
  // A private spot is never reviewed, so there is no reviewer to read a note.
  const split =
    review?.liveContent && values.visibility === "public"
      ? editSplit(values, initialValues, review.liveContent)
      : undefined;
  const goesToReview =
    review !== undefined &&
    values.visibility === "public" &&
    (review.liveContent === undefined || (split !== undefined && split.review.length > 0));
  // Saving a waiting edit unchanged would only resubmit it, so the button waits for a change.
  const updatesEdit = review?.waitingEditNote !== undefined;
  const unchangedEdit =
    updatesEdit && review.note === review.waitingEditNote && !formChanged(values, initialValues);

  async function saveChanges() {
    const moved =
      location !== null &&
      (location.latitude !== initialValues.latitude ||
        location.longitude !== initialValues.longitude);
    if (moved && !(await confirmNotDuplicate(location))) {
      return;
    }
    const goingPrivate = initialValues.visibility === "public" && values.visibility === "private";
    if (goingPrivate && !(await confirmGoingPrivate())) {
      return;
    }
    await save();
  }

  return (
    <View className="flex-1 bg-base">
      <View
        className="flex-row items-center justify-between px-5 pb-3"
        style={{ paddingTop: insets.top + 8 }}
      >
        <Pressable accessibilityRole="button" hitSlop={8} onPress={onCancel} disabled={saving}>
          <Text className="font-sans text-[15px] text-mute">Cancel</Text>
        </Pressable>
        <Text className="font-sans-semibold text-[17px] text-ink">Edit spot</Text>
        {/* Balances the row so the title stays centred. */}
        <View style={{ width: 52 }} />
      </View>

      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        className="flex-1"
      >
        <ScrollView
          ref={scrollRef}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 32 }}
        >
          {/* Without an admin's message, the card only explains review, which a private spot skips. */}
          {review && (review.message || values.visibility === "public") ? (
            <Card
              onLayout={onFieldLayout("reviewCard")}
              className={review.message ? "mt-4 border-bust-medium/30 p-4" : "mt-4 p-4"}
            >
              <Text
                className={
                  review.message
                    ? "font-sans-medium text-[11px] text-bust-medium"
                    : "font-sans-medium text-[11px] text-mute"
                }
              >
                {review.heading}
              </Text>
              {review.message ? (
                <View className="mt-2 border-l-2 border-white/20 pl-3">
                  <Text className="font-sans text-[14px] leading-relaxed text-ink">
                    {review.message}
                  </Text>
                </View>
              ) : null}
              {review.context ? (
                <Text className="mt-1.5 font-sans text-[13px] leading-relaxed text-mute">
                  {review.context}
                </Text>
              ) : null}
              {goesToReview ? (
                // Measured on its own, since a long admin message can push it below the keyboard.
                <View onLayout={onFieldLayout("note", "reviewCard")}>
                  <Text className="mt-4 mb-2 font-sans-medium text-[11px] text-mute">
                    NOTE FOR THE REVIEWER (OPTIONAL)
                  </Text>
                  <TextInput
                    value={review.note}
                    onChangeText={review.onNoteChange}
                    onFocus={onFieldFocus("note")}
                    maxLength={MAX_OWNER_NOTE_LENGTH}
                    placeholder="What you changed"
                    placeholderTextColor={colors.mute}
                    multiline
                    textAlignVertical="top"
                    accessibilityLabel="Note for the reviewer"
                    className="min-h-[64px] rounded-xl border border-white/10 bg-white/5 px-3 py-2.5 font-sans text-[14px] leading-relaxed text-ink"
                  />
                  <Text className="mt-1.5 text-right font-sans text-[11px] text-mute">
                    {review.note.length}/{MAX_OWNER_NOTE_LENGTH}
                  </Text>
                </View>
              ) : null}
            </Card>
          ) : null}
          <Card onLayout={onFieldLayout("name")} className="mt-4">
            <Field label="NAME" error={errors.name} className="px-4 py-3.5">
              <NameInput
                value={values.name}
                onChange={(name) => setField("name", name)}
                onFocus={onFieldFocus("name")}
              />
            </Field>
            <Field
              label="TYPE"
              hint={`${values.types.length} selected`}
              error={errors.types}
              className="border-t border-white/10 py-3.5 pl-4"
            >
              <TypeCarousel value={values.types} onChange={(types) => setField("types", types)} />
            </Field>
            <Field
              label="BUST FACTOR"
              error={errors.bustFactor}
              className="border-t border-white/10 px-4 py-3.5"
            >
              <BustFactorField
                value={values.bustFactor}
                onChange={(bustFactor) => setField("bustFactor", bustFactor)}
              />
            </Field>
            <Field label="SURFACE" hint="optional" className="border-t border-white/10 px-4 py-3.5">
              <SurfaceField
                value={values.surface}
                onChange={(surface) => setField("surface", surface)}
              />
            </Field>
            <VisibilityField
              value={values.visibility}
              onChange={(visibility) => setField("visibility", visibility)}
              quota={privateQuota}
              className="border-t border-white/10 px-4 py-3.5"
            />
          </Card>

          <Field
            label="PHOTOS"
            hint={`${values.photos.length} of ${MAX_PHOTOS}`}
            error={errors.photos}
          >
            <PhotoStrip
              photos={values.photos}
              onAdd={() => void addPhotos()}
              onRemove={removePhoto}
            />
          </Field>

          <Field label="LOCATION" error={errors.location}>
            <LocationPicker
              variant="compact"
              value={location}
              onChange={({ latitude, longitude }) =>
                setValues((current) => ({ ...current, latitude, longitude }))
              }
            />
          </Field>

          <Field label="NOTES" error={errors.notes}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Edit notes"
              onPress={() => setNotesOpen(true)}
              className="active:opacity-80"
            >
              <Card className="min-h-[88px] px-4 py-3">
                <Text
                  numberOfLines={4}
                  className={
                    values.notes
                      ? "font-sans text-[15px] leading-relaxed text-ink"
                      : "font-sans text-[15px] leading-relaxed text-mute"
                  }
                >
                  {values.notes || "Run-up, ground, when security does laps…"}
                </Text>
              </Card>
            </Pressable>
          </Field>
        </ScrollView>

        {/* The footer yields to the keyboard so the field being typed into keeps the room. */}
        {keyboardVisible ? (
          <View className="flex-row justify-end border-t border-white/10 bg-card px-5 py-2.5">
            <Pressable accessibilityRole="button" hitSlop={8} onPress={() => Keyboard.dismiss()}>
              <Text className="font-sans-semibold text-[14px] text-silver">Done</Text>
            </Pressable>
          </View>
        ) : (
          <View
            className="border-t border-white/10 px-5 pt-3"
            style={{ paddingBottom: insets.bottom + 12 }}
          >
            <View className="mb-2.5">
              <StandardsLine onPress={() => standardsRef.current?.present()} />
            </View>
            {/* Only some fields are reviewed, so say which changes wait and which go live. */}
            {split && (split.review.length > 0 || split.live.length > 0) ? (
              <Card className="mb-2.5 px-3 py-2">
                {split.review.length > 0 ? (
                  <SplitLine
                    icon={<ClockIcon size={13} color={colors.bust.medium} />}
                    label={updatesEdit ? "Waiting for review:" : "Goes to review:"}
                    fields={split.review}
                  />
                ) : null}
                {split.live.length > 0 ? (
                  <SplitLine
                    icon={<CheckIcon size={13} color={colors.bust.low} />}
                    label="Live when you save:"
                    fields={split.live}
                  />
                ) : null}
              </Card>
            ) : null}
            <Button
              // A waiting edit put back in step with the live spot is dropped on save.
              label={
                saving
                  ? "Saving…"
                  : updatesEdit
                    ? goesToReview
                      ? "Update edit"
                      : "Save and withdraw edit"
                    : goesToReview
                      ? review.submitLabel
                      : "Save changes"
              }
              variant="light"
              disabled={saving || unchangedEdit}
              onPress={() => void saveChanges()}
            />
            {review?.withdraw ? (
              <Pressable
                accessibilityRole="button"
                disabled={saving}
                onPress={review.withdraw.onPress}
                className="mt-1 py-2.5 active:opacity-80"
              >
                <Text className="text-center font-sans-semibold text-[14px] text-bust-high">
                  {review.withdraw.label}
                </Text>
              </Pressable>
            ) : null}
          </View>
        )}
      </KeyboardAvoidingView>

      <NotesFocusEditor
        visible={notesOpen}
        value={values.notes}
        onChange={(notes) => setField("notes", notes)}
        onClose={() => setNotesOpen(false)}
      />

      <StandardsSheet
        ref={standardsRef}
        onReadFullStandards={() => {
          standardsRef.current?.dismiss();
          router.push("/standards");
        }}
      />
      {duplicateSheet}
      <PhotoPermissionSheet
        visible={photoPermissionOpen}
        onChoose={choosePhotoPermission}
        onClose={closePhotoPermission}
        onDismiss={resumeAfterPhotoPermission}
      />
      <StandardsAcceptanceSheet
        visible={standardsOpen}
        submitting={acknowledgingStandards || saving}
        onClose={closeStandards}
        onAgree={() => void acknowledgeStandardsAndSave()}
        onReadFullStandards={() => {
          closeStandards();
          router.push("/standards");
        }}
      />
    </View>
  );
}
