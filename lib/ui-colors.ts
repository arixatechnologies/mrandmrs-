/** Shared UI/chart colours. Financial and report calculations do not use them. */
export const uiPalette = {
  navy: "#1B274A", sandal: "#E7D7BA", orange: "#F58C2B",
  orangeHover: "#E47B1B", accentInk: "#98430F", canvas: "#F6F3ED",
  muted: "#626B7C", success: "#21674D", danger: "#B42336", controlBorder: "#958977",
};
export const uiChartColors = [uiPalette.navy, uiPalette.orange, "#82715A", "#387F80", "#B35D40", "#5D708F"];

export function colorContrast(first: string, second: string) {
  const luminance = (hex: string) => {
    const rgb = [1, 3, 5].map(offset => parseInt(hex.slice(offset, offset + 2), 16) / 255)
      .map(value => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4);
    return rgb[0] * .2126 + rgb[1] * .7152 + rgb[2] * .0722;
  };
  const a = luminance(first), b = luminance(second);
  return (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
}

export function readableChartText(background: string) {
  return colorContrast(background, uiPalette.navy) >= 4.5 ? uiPalette.navy : "#FFFFFF";
}
