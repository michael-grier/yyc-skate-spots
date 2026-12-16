import { Image } from "expo-image";
import type { ReactNode } from "react";
import { useState } from "react";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";

import { CloseIcon, LockIcon } from "@/components/icons";
import { Chip } from "@/components/ui/chip";
import { ChipGrid } from "@/components/ui/chip-grid";
import { Segmented } from "@/components/ui/segmented";
import { PRIVATE_SPOTS_PER_PUBLISHED } from "@convex/privateSpots";
import type { PrivateSpotQuota } from "@/lib/private-spot-quota";
import { type FormPhoto, MAX_PHOTOS, type SpotVisibility } from "@/lib/spot-form";
import { toggle } from "@/lib/toggle";
import {
  BUST_FACTOR_COLORS,
  BUST_FACTOR_LABELS,
  BUST_FACTORS,
  type BustFactor,
  SPOT_TYPE_LABELS,
  SPOT_TYPES,
  type SpotType,
  SURFACE_LABELS,
  SURFACES,
  type Surface,
} from "@/lib/spot-labels";
import { colors } from "@/theme/colors";

// NativeWind uses a 14-point rem on native, so h-20 would render smaller than an 80-point photo.
const PHOTO_TILE_DIMENSIONS = { width: 80, height: 80 };

const BUST_FACTOR_OPTIONS = BUST_FACTORS.map((bust) => ({
  value: bust,
  label: BUST_FACTOR_LABELS[bust],
  dotColor: BUST_FACTOR_COLORS[bust],
}));

const SURFACE_OPTIONS = SURFACES.map((surface) => ({
  value: surface,
  label: SURFACE_LABELS[surface],
}));

export function Field({
  label,
  hint,
  error,
  className,
  children,
}: {
  label: string;
  hint?: string;
  error?: string;
  /** Replaces the standalone-section spacing when the field is a row inside a card. */
  className?: string;
  children: ReactNode;
}) {
  return (
    <View className={className ?? "mt-5"}>
      <View className="mb-2 flex-row items-baseline gap-1.5 px-1">
        <Text className="font-sans-medium text-[11px] text-mute">{label}</Text>
        {hint ? <Text className="font-sans text-[11px] text-mute/60">{hint}</Text> : null}
      </View>
      {children}
      {error ? (
        <Text
          accessibilityRole="alert"
          className="mt-1.5 px-1 font-sans text-[12px] text-bust-high"
        >
          {error}
        </Text>
      ) : null}
    </View>
  );
}

export function NameInput({
  value,
  onChange,
  onFocus,
}: {
  value: string;
  onChange: (value: string) => void;
  onFocus?: () => void;
}) {
  return (
    <TextInput
      value={value}
      onChangeText={onChange}
      onFocus={onFocus}
      placeholder="What do locals call it?"
      placeholderTextColor={colors.mute}
      accessibilityLabel="Spot name"
      className="font-sans text-[15px] text-ink"
      // iOS clips Inter's descenders at the font's line height; the minimum leaves room.
      style={{ paddingVertical: 0, minHeight: 22 }}
    />
  );
}

/** Every type at once, in an even grid. Used where there is room: the add wizard. */
export function TypeGrid({
  value,
  onChange,
}: {
  value: SpotType[];
  onChange: (value: SpotType[]) => void;
}) {
  return (
    <ChipGrid
      items={SPOT_TYPES}
      columns={3}
      keyOf={(type) => type}
      renderItem={(type) => (
        <Chip
          label={SPOT_TYPE_LABELS[type]}
          selected={value.includes(type)}
          onPress={() => onChange(toggle(value, type))}
          className="min-h-12 w-full"
        />
      )}
    />
  );
}

/** One row that scrolls sideways instead of wrapping. Used where height is scarce: editing. */
export function TypeCarousel({
  value,
  onChange,
}: {
  value: SpotType[];
  onChange: (value: SpotType[]) => void;
}) {
  // Types already chosen lead the row so editing never hides one off screen. The
  // order is fixed at mount so chips do not jump around as they are tapped.
  const [order] = useState(() =>
    [...SPOT_TYPES].sort((a, b) => Number(value.includes(b)) - Number(value.includes(a))),
  );

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      // Every nested ScrollView needs this too, or the first chip tap after typing a
      // name only closes the keyboard.
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ gap: 8, paddingRight: 16 }}
    >
      {order.map((type) => (
        <Chip
          key={type}
          label={SPOT_TYPE_LABELS[type]}
          selected={value.includes(type)}
          onPress={() => onChange(toggle(value, type))}
        />
      ))}
    </ScrollView>
  );
}

export function BustFactorField({
  value,
  onChange,
}: {
  value: BustFactor | null;
  onChange: (value: BustFactor) => void;
}) {
  return <Segmented options={BUST_FACTOR_OPTIONS} value={value} onChange={onChange} />;
}

export function SurfaceField({
  value,
  onChange,
}: {
  value: Surface | null;
  onChange: (value: Surface | null) => void;
}) {
  return (
    <Segmented
      options={SURFACE_OPTIONS}
      value={value}
      // Ground is one or the other, so there is no third option to offer. The
      // field is optional though, so tapping the chosen surface clears it.
      onChange={(surface) => onChange(surface === value ? null : surface)}
    />
  );
}

/**
 * Public or private, with the allowance used and the consequence of the current
 * choice beneath. The quota arrives undefined while loading.
 */
export function VisibilityField({
  value,
  onChange,
  quota,
  className,
}: {
  value: SpotVisibility;
  onChange: (value: SpotVisibility) => void;
  quota: PrivateSpotQuota | undefined;
  className?: string;
}) {
  const exhausted = quota !== undefined && quota.used >= quota.allowed;
  const options = [
    { value: "public" as const, label: "Public" },
    // The current choice stays tappable; only moving into a full allowance is blocked.
    { value: "private" as const, label: "Private", disabled: value !== "private" && exhausted },
  ];
  return (
    <Field label="VISIBILITY" className={className}>
      <Segmented options={options} value={value} onChange={onChange} />
      <Text className="mt-2.5 px-1 font-sans text-[12px] leading-[18px] text-mute">
        {value === "private" ? (
          "Only you can see it. Skips review, and shares as a map pin instead of a listing."
        ) : exhausted ? (
          <Text className="text-bust-medium">
            All used. Each spot you publish adds {PRIVATE_SPOTS_PER_PUBLISHED} more.
          </Text>
        ) : (
          "On the map for everyone after a quick review."
        )}
      </Text>
      {quota ? (
        <View className="mt-1 flex-row items-center gap-1.5 px-1">
          <LockIcon size={12} color={colors.mute} />
          <Text className="font-sans-medium text-[12px] text-mute">
            {quota.used} of {quota.allowed} private spots used
          </Text>
        </View>
      ) : null}
    </Field>
  );
}

const NEEDS_WORK_OPTIONS = [
  { value: false, label: "Skateable as is" },
  { value: true, label: "Needs work" },
];

/** Public spots only: the tag is consent for other skaters, and nobody else sees a private one. */
export function NeedsWorkField({
  value,
  onChange,
}: {
  value: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <Field label="NEEDS WORK" hint="optional">
      <Segmented options={NEEDS_WORK_OPTIONS} value={value} onChange={onChange} />
      <Text className="mt-2.5 px-1 font-sans text-[12px] leading-[18px] text-mute">
        {value
          ? "Some work is required to make the spot skateable, and you're happy for locals to fix it up. Describe what needs to be done in the notes or photos."
          : "The spot is currently skateable, no repairs are needed."}
      </Text>
    </Field>
  );
}

export function PhotoStrip({
  photos,
  onAdd,
  onRemove,
  maxPhotos = MAX_PHOTOS,
  disabled = false,
}: {
  photos: FormPhoto[];
  onAdd: () => void;
  onRemove: (photo: FormPhoto) => void;
  maxPhotos?: number;
  disabled?: boolean;
}) {
  return (
    <View className="flex-row flex-wrap gap-2.5">
      {photos.map((photo, index) => (
        <View key={photo.key} style={PHOTO_TILE_DIMENSIONS}>
          <Image
            source={{ uri: photo.uri }}
            contentFit="cover"
            accessible
            accessibilityLabel={`Selected photo ${index + 1}`}
            style={{ ...PHOTO_TILE_DIMENSIONS, borderRadius: 12 }}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Remove photo"
            hitSlop={6}
            onPress={() => onRemove(photo)}
            disabled={disabled}
            className="absolute -right-1.5 -top-1.5 h-6 w-6 items-center justify-center rounded-full border border-white/20"
            style={{ backgroundColor: "rgba(30,32,36,0.95)" }}
          >
            <CloseIcon size={12} color={colors.ink} />
          </Pressable>
        </View>
      ))}
      {photos.length < maxPhotos ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Add photos"
          onPress={onAdd}
          disabled={disabled}
          className="items-center justify-center rounded-xl border border-dashed border-white/20 active:opacity-80"
          style={PHOTO_TILE_DIMENSIONS}
        >
          <Text className="font-sans text-[24px] text-mute">+</Text>
        </Pressable>
      ) : null}
    </View>
  );
}
