// The two adjacent byte limits isolate the final punctuation of a sentence.
const all = ['visible', 'visible', 'visible'];
const neither = ['source-missing', 'clipped', 'visible'];
const onlyPage = ['visible', 'clipped', 'visible'];
const onlyText = ['source-missing', 'visible', 'visible'];

export const plans = [
  ['original', 'before', 1, 256, all],
  ['revised', 'after', 1, 256, neither],
  ['more-hits', 'after', 2, 256, onlyPage],
  ['more-bytes', 'after', 1, 512, onlyText],
  ['both', 'after', 2, 512, all],
  ['below-both', 'after', 1, 411, neither],
  ['short', 'after', 2, 411, onlyPage],
  ['narrow', 'after', 1, 412, onlyText],
  ['tuned', 'after', 2, 412, all]
];
