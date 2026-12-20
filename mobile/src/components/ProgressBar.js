import { useEffect, useRef } from "react";
import { Animated, StyleSheet, View } from "react-native";
import { colors } from "../theme";

/** Thin teal bar across the top while a page is loading (like a mobile browser). */
export default function ProgressBar({ progress, visible }) {
  const width = useRef(new Animated.Value(0)).current;
  const opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(width, {
      toValue: Math.max(0.08, Math.min(progress || 0, 1)),
      duration: 200,
      useNativeDriver: false,
    }).start();
  }, [progress, width]);

  useEffect(() => {
    Animated.timing(opacity, {
      toValue: visible ? 1 : 0,
      duration: visible ? 80 : 350,
      useNativeDriver: false,
    }).start(({ finished }) => {
      if (finished && !visible) width.setValue(0);
    });
  }, [visible, opacity, width]);

  return (
    <View pointerEvents="none" style={styles.track}>
      <Animated.View
        style={[
          styles.bar,
          {
            opacity,
            width: width.interpolate({ inputRange: [0, 1], outputRange: ["0%", "100%"] }),
          },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  track: { position: "absolute", top: 0, left: 0, right: 0, height: 2, zIndex: 10 },
  bar: { height: 2, backgroundColor: colors.gold },
});
