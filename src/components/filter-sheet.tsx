import { BottomSheetModal, BottomSheetView } from "@gorhom/bottom-sheet";
import type { Ref } from "react";
import { Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { ChipGrid } from "@/components/ui/chip-grid";
import { renderSheetBackdrop } from "@/components/ui/sheet-backdrop";
import {
  DISTANCE_PRESETS_KM,
  type SpotFilters,
  countActiveFilters,
  DEFAULT_FILTERS,
} from "@/lib/spot-filters";
import {
  BUST_FACTOR_COLORS,
  BUST_FACTOR_LABELS,
  BUST_FACTORS,
  SPOT_TYPE_LABELS,
  SPOT_TYPES,
} from "@/lib/spot-labels";
import { toggle } from "@/lib/toggle";
import { colors } from "@/theme/colors";

// null is Any distance.
const DISTANCE_OPTIONS = [null, ...DISTANCE_PRESETS_KM] as const;

type FilterSheetProps = {
  ref: Ref<BottomSheetModal>;
  filters: SpotFilters;
  /** Applied live, so the map underneath updates as options are tapped. */
  onChange: (filters: SpotFilters) => void;
  resultCount: number;
  hasLocation: boolean;
  /** Favourites belong to an account, so signed-out users aren't offered the filter. */
  signedIn: boolean;
  onRequestLocation: () => void;
  onDone: () => void;
};

function SectionLabel({ children }: { children: string }) {
  return <Text className="mt-6 font-sans-medium text-[11px] text-mute">{children}</Text>;
}

/** Every filter in one sheet, opened from the map's Filters button. */
export function FilterSheet({
  ref,
  filters,
  onChange,
  resultCount,
  hasLocation,
  signedIn,
  onRequestLocation,
  onDone,
}: FilterSheetProps) {
  const insets = useSafeAreaInsets();
  const activeCount = countActiveFilters(filters);

  return (
    <BottomSheetModal
      ref={ref}
      enableDynamicSizing
      backdropComponent={renderSheetBackdrop}
      backgroundStyle={{
        backgroundColor: colors.base,
        borderRadius: 28,
        borderWidth: 1,
        borderColor: "rgba(255,255,255,0.10)",
      }}
      handleIndicatorStyle={{ backgroundColor: "rgba(255,255,255,0.18)", width: 40 }}
    >
      <BottomSheetView style={{ paddingHorizontal: 20, paddingBottom: insets.bottom + 16 }}>
        <View className="flex-row items-center justify-between">
          <Text className="font-sans-semibold text-[18px] text-ink">Filters</Text>
          {activeCount > 0 ? (
            <Pressable
              accessibilityRole="button"
              hitSlop={8}
              onPress={() => onChange({ ...DEFAULT_FILTERS, query: filters.query })}
            >
              <Text className="font-sans text-[13px] text-mute">Reset</Text>
            </Pressable>
          ) : null}
        </View>

        <SectionLabel>DISTANCE</SectionLabel>
        <View className="mt-2">
          <ChipGrid
            items={DISTANCE_OPTIONS}
            columns={DISTANCE_OPTIONS.length}
            keyOf={(km) => String(km)}
            renderItem={(km) => (
              <Chip
                label={km === null ? "Any" : `${km} km`}
                selected={filters.maxDistanceKm === km}
                onPress={() => {
                  onChange({ ...filters, maxDistanceKm: km });
                  // A radius is meaningless without a position, so ask for one.
                  if (km !== null && !hasLocation) {
                    onRequestLocation();
                  }
                }}
                className="w-full"
              />
            )}
          />
        </View>
        {!hasLocation ? (
          <Pressable accessibilityRole="button" onPress={onRequestLocation} className="mt-2">
            <Text className="font-sans text-[12px] text-mute">
              Distance needs your location — <Text className="text-silver">turn it on</Text>
            </Text>
          </Pressable>
        ) : null}

        <SectionLabel>TYPES</SectionLabel>
        {/* Three columns line up with the bust factor row and fit the longest label. */}
        <View className="mt-2">
          <ChipGrid
            items={SPOT_TYPES}
            columns={3}
            keyOf={(type) => type}
            renderItem={(type) => (
              <Chip
                label={SPOT_TYPE_LABELS[type]}
                selected={filters.types.includes(type)}
                onPress={() => onChange({ ...filters, types: toggle(filters.types, type) })}
                className="w-full"
              />
            )}
          />
        </View>

        <SectionLabel>BUST FACTOR</SectionLabel>
        <View className="mt-2 flex-row gap-2">
          {BUST_FACTORS.map((bust) => (
            <Chip
              key={bust}
              label={BUST_FACTOR_LABELS[bust]}
              dotColor={BUST_FACTOR_COLORS[bust]}
              selected={filters.bustFactors.includes(bust)}
              onPress={() =>
                onChange({ ...filters, bustFactors: toggle(filters.bustFactors, bust) })
              }
              className="flex-1"
            />
          ))}
        </View>

        <SectionLabel>SHOW ONLY</SectionLabel>
        <View className="mt-2 flex-row flex-wrap gap-2">
          <Chip
            label="Has photos"
            selected={filters.hasPhotos}
            onPress={() => onChange({ ...filters, hasPhotos: !filters.hasPhotos })}
          />
          <Chip
            label="Needs work"
            selected={filters.needsWork}
            onPress={() => onChange({ ...filters, needsWork: !filters.needsWork })}
          />
          {signedIn ? (
            <Chip
              label="Favourites"
              selected={filters.favorites}
              onPress={() => onChange({ ...filters, favorites: !filters.favorites })}
            />
          ) : null}
        </View>

        <Button
          label={`Show ${resultCount} ${resultCount === 1 ? "spot" : "spots"}`}
          onPress={onDone}
          className="mt-7"
        />
      </BottomSheetView>
    </BottomSheetModal>
  );
}
