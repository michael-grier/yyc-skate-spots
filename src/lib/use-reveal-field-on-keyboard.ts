import { useCallback, useEffect, useRef } from "react";
import { Keyboard, type LayoutChangeEvent, type ScrollView } from "react-native";

// Leaves the field's section label visible above it.
const TOP_MARGIN = 12;
// Single-field forms never report focus, so their one field is the default.
const DEFAULT_FIELD = "field";

/**
 * Scrolls the focused text field to the top of its ScrollView once the keyboard is up. iOS
 * keeps the caret visible only at focus, so a multiline field that grows would otherwise type
 * under the keyboard. Attach `onFieldLayout(name)` to the field's direct child of the
 * ScrollView's content. A form with several fields names each one and passes
 * `onFieldFocus(name)` to its input, so focus moves the scroll even while the keyboard is open.
 * A field nested in another laid-out view passes that view's name as `within`.
 */
export function useRevealFieldOnKeyboard() {
  const scrollRef = useRef<ScrollView>(null);
  const fieldYs = useRef(new Map<string, { y: number; within?: string }>());
  const focusedField = useRef(DEFAULT_FIELD);
  const keyboardVisible = useRef(false);

  const reveal = useCallback(() => {
    const field = fieldYs.current.get(focusedField.current);
    if (field !== undefined) {
      // Summed here, since a parent and child report their layouts in no set order.
      const y = field.y + (field.within ? (fieldYs.current.get(field.within)?.y ?? 0) : 0);
      scrollRef.current?.scrollTo({ y: Math.max(0, y - TOP_MARGIN), animated: true });
    }
  }, []);

  useEffect(() => {
    const shown = Keyboard.addListener("keyboardDidShow", () => {
      keyboardVisible.current = true;
      reveal();
    });
    const hidden = Keyboard.addListener("keyboardDidHide", () => {
      keyboardVisible.current = false;
    });
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, [reveal]);

  const onFieldLayout = useCallback(
    (name = DEFAULT_FIELD, within?: string) =>
      (event: LayoutChangeEvent) => {
        fieldYs.current.set(name, { y: event.nativeEvent.layout.y, within });
        // A field focused on mount can report focus before its layout.
        if (keyboardVisible.current && focusedField.current === name) {
          reveal();
        }
      },
    [reveal],
  );

  const onFieldFocus = useCallback(
    (name: string) => () => {
      focusedField.current = name;
      if (keyboardVisible.current) {
        reveal();
      }
    },
    [reveal],
  );

  return { scrollRef, onFieldLayout, onFieldFocus };
}
