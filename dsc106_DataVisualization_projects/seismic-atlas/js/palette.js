// Canvas renderers need resolved colors rather than CSS variable expressions.
export function readPalette() {
  const style = getComputedStyle(document.documentElement);
  const names = "text muted line series area fault arrow land border selected grid bin0 bin1 bin2 bin3 bin4".split(" ");
  return Object.fromEntries(names.map(name => [name, style.getPropertyValue("--" + name).trim()]));
}
