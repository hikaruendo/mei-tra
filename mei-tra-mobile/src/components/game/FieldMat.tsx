import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';

// 原画はWebのtable-artを正本とし、assets:tableで同期する。
const ZABUTON = require('../../../assets/table/zabuton-nishijin.webp');

/** 親の正方形へ収める装飾。大きさと札の配置はGameBoardの表示用計算で決まる。 */
export function FieldMat() {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={styles.mat}
    >
      <Image contentFit="contain" source={ZABUTON} style={StyleSheet.absoluteFill} />
    </View>
  );
}

const styles = StyleSheet.create({
  mat: StyleSheet.absoluteFillObject,
});
