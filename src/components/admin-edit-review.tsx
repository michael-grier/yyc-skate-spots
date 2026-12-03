import type { SpotEditChange } from "@convex/spotEditChanges";
import type { ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import MapView, { Marker, PROVIDER_GOOGLE } from "react-native-maps";

import { cn } from "@/lib/cn";
import { distanceKm, formatDistance, type LatLng } from "@/lib/geo";
import { darkMapStyle } from "@/theme/map-style";

/** Flips the review screen between an edit and the live spot it would replace. */
export function EditVersionSwitch({
  showLive,
  onChange,
}: {
  showLive: boolean;
  onChange: (showLive: boolean) => void;
}) {
  const option = (label: string, live: boolean) => {
    const selected = showLive === live;
    return (
      <Pressable
        accessibilityRole="tab"
        accessibilityState={{ selected }}
        onPress={() => onChange(live)}
        className={cn("flex-1 items-center rounded-full py-2", selected && "bg-pinSelected")}
      >
        <Text
          className={cn(
            "text-[13px]",
            selected ? "font-sans-semibold text-pinSelectedInk" : "font-sans-medium text-mute",
          )}
        >
          {label}
        </Text>
      </Pressable>
    );
  };
  return (
    <View
      accessibilityRole="tablist"
      className="flex-row gap-1 rounded-full border border-white/10 bg-card p-[3px]"
    >
      {option("Proposed edit", false)}
      {option("Live now", true)}
    </View>
  );
}

/** An amber dot beside content the edit changes. */
export function ChangeMark({
  changed,
  className,
  children,
}: {
  changed: boolean;
  className?: string;
  children: ReactNode;
}) {
  if (!changed) return <View className={className}>{children}</View>;
  return (
    <View className={cn("flex-row gap-2", className)}>
      <View
        accessible
        accessibilityLabel="Changed"
        className="mt-[7px] h-1.5 w-1.5 rounded-full bg-bust-medium"
      />
      <View className="flex-1">{children}</View>
    </View>
  );
}

/** One line naming everything the edit changes, so small changes aren't missed. */
export function describeEditChanges(
  changes: SpotEditChange[],
  moved: { from: LatLng; to: LatLng },
  photos: { added: number; removed: number },
) {
  const parts = changes.map((change) => {
    switch (change) {
      case "name":
        return "name";
      case "types":
        return "type";
      case "bustFactor":
        return "bust factor";
      case "surface":
        return "surface";
      case "notes":
        return "notes";
      case "location":
        return `pin (moved ${formatDistance(distanceKm(moved.from, moved.to))})`;
      case "photos":
        return `photos (+${photos.added}, −${photos.removed})`;
    }
  });
  return `Amber dots mark what changed: ${parts.join(", ")}.`;
}

const PIN_MAP_PADDING = 2.6;
// Keeps two nearby pins from filling the frame at street-corner zoom.
const MIN_PIN_MAP_DELTA = 0.003;

/** A still map with the live pin hollow and the proposed one solid. */
export function PinMoveMap({ from, to }: { from: LatLng; to: LatLng }) {
  return (
    <View
      accessible
      accessibilityLabel={`Pin moved ${formatDistance(distanceKm(from, to))}`}
      className="h-[120px] overflow-hidden rounded-xl border border-white/10"
    >
      <MapView
        provider={PROVIDER_GOOGLE}
        customMapStyle={darkMapStyle}
        style={{ flex: 1 }}
        region={{
          latitude: (from.latitude + to.latitude) / 2,
          longitude: (from.longitude + to.longitude) / 2,
          latitudeDelta: Math.max(
            Math.abs(from.latitude - to.latitude) * PIN_MAP_PADDING,
            MIN_PIN_MAP_DELTA,
          ),
          longitudeDelta: Math.max(
            Math.abs(from.longitude - to.longitude) * PIN_MAP_PADDING,
            MIN_PIN_MAP_DELTA,
          ),
        }}
        scrollEnabled={false}
        zoomEnabled={false}
        rotateEnabled={false}
        pitchEnabled={false}
        toolbarEnabled={false}
        // Android renders a static bitmap in lite mode, which is all this needs.
        liteMode
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <Marker coordinate={from} anchor={{ x: 0.5, y: 0.5 }} tracksViewChanges={false}>
          <View className="h-3.5 w-3.5 rounded-full border-2 border-mute bg-base" />
        </Marker>
        <Marker coordinate={to} anchor={{ x: 0.5, y: 0.5 }} tracksViewChanges={false}>
          <View className="h-4 w-4 rounded-full border-2 border-pinSelectedInk bg-pinSelected" />
        </Marker>
      </MapView>
    </View>
  );
}
