// Small inline icons for the assistant's tool buttons. Decorative: the button text carries the meaning.

const common = {
  width: 22,
  height: 22,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
};

/** A lasso loop with its trailing rope. */
export function LassoIcon() {
  return (
    <svg {...common}>
      <ellipse cx="12" cy="9" rx="8" ry="5" strokeDasharray="3 2.2" />
      <path d="M7.5 13c-1 1.6-.6 3.4 1 4.2 1.3.6 1.5 2 .7 3.3" />
      <circle cx="7.8" cy="13.2" r="1.2" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** A microphone on a stand. */
export function MicIcon() {
  return (
    <svg {...common}>
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5.5 11a6.5 6.5 0 0 0 13 0" />
      <path d="M12 17.5V21M8.5 21h7" />
    </svg>
  );
}
