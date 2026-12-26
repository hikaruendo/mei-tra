/**
 * What scripts/home-cushion/build.mjs measured in the pictures it renders, in
 * widths of the cloth from its left corner to its right one.
 */
export const CUSHION = {
  image: require('../../../assets/images/home-cushion.webp'),
  /** In the same frame. It goes behind the start tassel, which the cushion goes in front of. */
  shadow: require('../../../assets/images/home-cushion-shadow.webp'),
  width: 1.2132,
  height: 1.0346,
  /** From the picture's top to the cloth's lower corner, where the start tassel hangs. */
  corner: 0.9372,
};

export const TASSEL = {
  image: require('../../../assets/images/home-tassel.webp'),
  width: 0.2268,
  height: 0.8428,
  /** The spare cord above the lower corner, and what shows below it at rest. */
  above: 0.4393,
  below: 0.3008,
};
