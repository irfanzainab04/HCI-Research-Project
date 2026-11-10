// Questionnaire definitions. Forms are generated from these, so wording changes happen here only.
// SUS (Brooke, 1996), SEQ and NASA-TLX use their standard wording.
// TEAM INPUT NEEDED: background items, guidance/autonomy items, difficulty item, modality preference
// options, reflection questions, awareness statements and comment prompt are drafts.
import type { Condition } from "../types/log";

export type Item =
  | { id: string; kind: "scale"; text: string; min: number; max: number; lowLabel: string; highLabel: string }
  | { id: string; kind: "slider"; text: string; lowLabel: string; highLabel: string }
  | { id: string; kind: "choice"; text: string; options: string[] }
  | { id: string; kind: "text"; text: string; optional: true };

export interface Instrument {
  id: string;
  title: string;
  intro?: string;
  items: Item[];
}

export type Responses = Record<string, number | string>;

const NOVICE_EXPERT = { min: 1, max: 5, lowLabel: "Novice", highLabel: "Expert" };
const NEVER_OFTEN = { min: 1, max: 5, lowLabel: "Never", highLabel: "Very often" };

/** Prior experience, as asked before the tasks in the original study. No names or contact details. */
export const BACKGROUND: Instrument = {
  id: "background",
  title: "About you",
  intro: "These questions help us understand your experience. You can choose not to say.",
  items: [
    { id: "age_group", kind: "choice", text: "Your age group", options: ["18-24", "25-34", "35-44", "45-54", "55 or over", "Prefer not to say"] },
    { id: "gender", kind: "choice", text: "Your gender", options: ["Female", "Male", "Non-binary", "Another gender", "Prefer not to say"] },
    { id: "vis_experience", kind: "scale", text: "Your experience reading charts and data visualizations", ...NOVICE_EXPERT },
    { id: "dashboard_experience", kind: "scale", text: "Your experience using dashboards (such as Power BI or Tableau)", ...NOVICE_EXPERT },
    { id: "onboarding_experience", kind: "choice", text: "How have you most often learned to use a new dashboard or data tool?", options: ["Video tutorials", "Written documentation", "Online meetings", "In-person sessions", "Step-by-step tutorials in the tool", "Figuring it out myself", "I have not had to"] },
    { id: "ai_chat_use", kind: "scale", text: "How often do you use AI assistants by typing (such as ChatGPT or Copilot)?", ...NEVER_OFTEN },
    { id: "ai_voice_use", kind: "scale", text: "How often do you use voice assistants or talk to an AI?", ...NEVER_OFTEN },
  ],
};

const AGREE_7 = { min: 1, max: 7, lowLabel: "Strongly disagree", highLabel: "Strongly agree" };

export const SEQ: Instrument = {
  id: "SEQ",
  title: "About that task",
  items: [
    { id: "seq", kind: "scale", text: "Overall, how difficult or easy was this task?", min: 1, max: 7, lowLabel: "Very difficult", highLabel: "Very easy" },
    { id: "guidance", kind: "scale", text: "I had as much guidance as I needed for this task.", ...AGREE_7 },
    { id: "autonomy", kind: "scale", text: "I felt in control of how I solved this task.", ...AGREE_7 },
  ],
};

const SUS_ITEMS = [
  "I think that I would like to use this system frequently.",
  "I found the system unnecessarily complex.",
  "I thought the system was easy to use.",
  "I think that I would need the support of a technical person to be able to use this system.",
  "I found the various functions in this system were well integrated.",
  "I thought there was too much inconsistency in this system.",
  "I would imagine that most people would learn to use this system very quickly.",
  "I found the system very cumbersome to use.",
  "I felt very confident using the system.",
  "I needed to learn a lot of things before I could get going with this system.",
];

export const SUS: Instrument = {
  id: "SUS",
  title: "Using this dashboard",
  intro: "Think about the dashboard you just used.",
  items: SUS_ITEMS.map((text, i) => ({ id: `sus${i + 1}`, kind: "scale", text, min: 1, max: 5, lowLabel: "Strongly disagree", highLabel: "Strongly agree" })),
};

export const DIFFICULTY: Instrument = {
  id: "difficulty",
  title: "Difficulty",
  items: [{ id: "difficulty", kind: "scale", text: "How difficult was this dashboard to understand and use?", min: 1, max: 7, lowLabel: "Very easy", highLabel: "Very difficult" }],
};

const TLX_LOW_HIGH = { lowLabel: "Very low", highLabel: "Very high" };
export const TLX: Instrument = {
  id: "NASA-TLX",
  title: "Workload",
  intro: "Move every slider to show your answer for the tasks on this dashboard.",
  items: [
    { id: "tlx_mental", kind: "slider", text: "Mental demand: How mentally demanding was the task?", ...TLX_LOW_HIGH },
    { id: "tlx_physical", kind: "slider", text: "Physical demand: How physically demanding was the task?", ...TLX_LOW_HIGH },
    { id: "tlx_temporal", kind: "slider", text: "Temporal demand: How hurried or rushed was the pace of the task?", ...TLX_LOW_HIGH },
    { id: "tlx_performance", kind: "slider", text: "Performance: How successful were you in accomplishing what you were asked to do?", lowLabel: "Perfect", highLabel: "Failure" },
    { id: "tlx_effort", kind: "slider", text: "Effort: How hard did you have to work to accomplish your level of performance?", ...TLX_LOW_HIGH },
    { id: "tlx_frustration", kind: "slider", text: "Frustration: How insecure, discouraged, irritated, stressed, and annoyed were you?", ...TLX_LOW_HIGH },
  ],
};

const AGREE = { min: 1, max: 7, lowLabel: "Strongly disagree", highLabel: "Strongly agree" };
export const HELP: Instrument = {
  id: "help",
  title: "The help you had",
  items: [
    { id: "help_access", kind: "scale", text: "The help was easy to access", ...AGREE },
    { id: "help_needed", kind: "scale", text: "The help told me what I needed", ...AGREE },
    { id: "help_trust", kind: "scale", text: "I trusted the help", ...AGREE },
  ],
};

export const POST_DASHBOARD = [SUS, DIFFICULTY, TLX, HELP];

// One statement per kind of hidden interaction (ids match the analysis), plus two that are
// false on every dashboard. Asked only after all dashboards, so the question cannot teach
// a feature the participant has yet to discover.
const AWARENESS_STATEMENTS = [
  { id: "tooltip", text: "Point at a bar, point or slice to see its exact value" },
  { id: "double_click", text: "Double-click a chart to open it full screen" },
  { id: "cross_filter", text: "Click a bar, point or slice to filter the other charts" },
  { id: "extra_tooltip", text: "Point at a bar, point or slice to see details that are not drawn on the chart" },
  { id: "right_click", text: "Right-click a bar, point or slice to copy its value" },
  { id: "drilldown", text: "Click a bar to open a more detailed level of that chart" },
];

export function awarenessInstrument(dashboardTitle: string): Instrument {
  return {
    id: "awareness",
    title: `Thinking back: ${dashboardTitle}`,
    intro: "Could you do each of these on this dashboard? Answer from memory.",
    items: AWARENESS_STATEMENTS.map((s) => ({ ...s, kind: "choice", options: ["Yes", "No", "Not sure"] })),
  };
}

const MODALITY: Instrument = {
  id: "modality_preference",
  title: "Ways of asking the assistant",
  items: [{ id: "modality", kind: "choice", text: "Which way of asking the assistant did you prefer?", options: ["Typing in chat", "Speaking (voice)", "Selecting an area (lasso) and typing", "Selecting an area (lasso) and speaking", "No preference"] }],
};

const COMMENTS: Instrument = {
  id: "comments",
  title: "Any comments?",
  items: [{ id: "comment", kind: "text", text: "Is there anything you would like to tell us about the session? (optional)", optional: true }],
};

const USUAL_ONBOARDING = { id: "vs_usual", kind: "text", text: "How did this help compare with the way you usually learn a new dashboard? (optional)", optional: true } as const;

function reflection(condition: Condition): Instrument {
  const switching = { id: "switch_reason", kind: "text", text: "If you switched between typing, speaking and selecting an area, what made you switch? (optional)", optional: true } as const;
  return { id: "reflection", title: "Looking back", items: condition === "assistant" ? [USUAL_ONBOARDING, switching] : [USUAL_ONBOARDING] };
}

export function finalInstruments(condition: Condition): Instrument[] {
  return condition === "assistant" ? [MODALITY, reflection(condition), COMMENTS] : [reflection(condition), COMMENTS];
}

/** Standard SUS score (0-100) from the ten 1-5 item responses. */
export function susScore(responses: Responses): number {
  let sum = 0;
  for (let i = 1; i <= 10; i++) {
    const value = Number(responses[`sus${i}`]);
    sum += i % 2 === 1 ? value - 1 : 5 - value;
  }
  return sum * 2.5;
}
