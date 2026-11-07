// Shared chart styling. One look for every dashboard (rule: identical experience).
// Categorical colours come from a validated colour-blind-safe palette and are
// assigned in fixed order by entity (categoryOrder / seriesOrder), never by rank.

export const SERIES_COLORS = ["#2a78d6", "#eb6834", "#1baf7a", "#eda100", "#e87ba4", "#008300"];
export const SINGLE_SERIES_COLOR = SERIES_COLORS[0];

export const INK = {
  primary: "#1f2328",
  secondary: "#57606a",
  muted: "#8c959f",
  axis: "#d0d7de",
  grid: "#eef1f4",
  surface: "#ffffff",
};

export const DIMMED_OPACITY = 0.28;
