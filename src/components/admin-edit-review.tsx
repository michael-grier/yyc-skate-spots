import type { SpotEditChange } from "@convex/spotEditChanges";
import { Image } from "expo-image";
import { Pressable, Text, View } from "react-native";
import MapView, { Marker, PROVIDER_GOOGLE } from "react-native-maps";

import { Card } from "@/components/ui/card";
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

type EditVersion = LatLng & { name: string; notes?: string };

/** One row per field the edit changes, the live value struck through above the proposed one. */
export function EditChangesTable({
  changes,
  live,
  proposed,
}: {
  changes: SpotEditChange[];
  live: EditVersion;
  proposed: EditVersion & {
    photoUrls: string[];
    addedPhotoUrls: string[];
    removedPhotoUrls: string[];
  };
}) {
  const content = (change: SpotEditChange) => {
    switch (change) {
      case "name":
        return (
          <>
            <Was>{live.name}</Was>
            <Text className="mt-0.5 font-sans-medium text-[14px] leading-normal text-ink">
              {proposed.name}
            </Text>
          </>
        );
      case "notes":
        return (
          <>
            {live.notes ? <Was clamp>{live.notes}</Was> : null}
            {proposed.notes ? (
              <Text className="mt-1 font-sans text-[14px] leading-relaxed text-ink">
                {proposed.notes}
              </Text>
            ) : (
              <Text className="mt-1 font-sans text-[14px] text-mute">Notes removed</Text>
            )}
          </>
        );
      case "photos": {
        const kept = proposed.photoUrls.length - proposed.addedPhotoUrls.length;
        return (
          <>
            <View className="flex-row flex-wrap gap-1.5">
              {proposed.addedPhotoUrls.map((url) => (
                <PhotoTile key={url} url={url} added />
              ))}
              {proposed.removedPhotoUrls.map((url) => (
                <PhotoTile key={url} url={url} added={false} />
              ))}
            </View>
            <Text className="mt-1.5 font-sans text-[12px] text-mute">
              {[
                proposed.addedPhotoUrls.length > 0 && `${proposed.addedPhotoUrls.length} added`,
                proposed.removedPhotoUrls.length > 0 &&
                  `${proposed.removedPhotoUrls.length} removed`,
                kept > 0 && `${kept} unchanged`,
              ]
                .filter(Boolean)
                .join(" · ")}
              {proposed.addedPhotoUrls.length + proposed.removedPhotoUrls.length === 0
                ? " · new order"
                : ""}
            </Text>
          </>
        );
      }
      case "location":
        return (
          <>
            <Text className="mb-2 font-sans-medium text-[14px] text-ink">
              Moved {formatDistance(distanceKm(live, proposed))}
            </Text>
            <PinMoveMap from={live} to={proposed} />
          </>
        );
    }
  };
  return (
    <Card className="px-4 py-1">
      {changes.map((change, i) => (
        <View
          key={change}
          className={cn("flex-row gap-3 py-3", i > 0 && "border-t border-white/10")}
        >
          <Text className="w-16 pt-0.5 font-sans-medium text-[11px] text-mute">
            {ROW_LABELS[change]}
          </Text>
          <View className="min-w-0 flex-1">{content(change)}</View>
        </View>
      ))}
    </Card>
  );
}

const ROW_LABELS: Record<SpotEditChange, string> = {
  name: "NAME",
  notes: "NOTES",
  photos: "PHOTOS",
  location: "PIN",
};

/** The live value an edit replaces. Long notes are cut short: the full new text sits below. */
function Was({ clamp, children }: { clamp?: boolean; children: string }) {
  return (
    <Text
      accessibilityLabel={`Was: ${children}`}
      numberOfLines={clamp ? 2 : undefined}
      className="font-sans text-[13px] leading-normal text-mute line-through"
    >
      {children}
    </Text>
  );
}

function PhotoTile({ url, added }: { url: string; added: boolean }) {
  return (
    <View
      accessible
      accessibilityLabel={added ? "Added photo" : "Removed photo"}
      className={cn(
        "h-[52px] w-[52px] overflow-hidden rounded-lg",
        added && "border-2 border-bust-low/75",
      )}
    >
      <Image
        source={{ uri: url }}
        contentFit="cover"
        style={{ flex: 1, opacity: added ? 1 : 0.4 }}
      />
      {added ? null : (
        <View className="absolute inset-0 items-center justify-center">
          <Text className="font-sans-semibold text-[18px] text-bust-high">−</Text>
        </View>
      )}
    </View>
  );
}

const PIN_MAP_PADDING = 2.6;
// Keeps two nearby pins from filling the frame at street-corner zoom.
const MIN_PIN_MAP_DELTA = 0.003;

/** A still map with the live pin hollow and the proposed one solid. */
function PinMoveMap({ from, to }: { from: LatLng; to: LatLng }) {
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
