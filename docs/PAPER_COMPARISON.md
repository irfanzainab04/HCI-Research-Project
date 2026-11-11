# Comparison with "Hey Dashboard!" (Dhanoa et al., CHI 2026)

How each element of the original experiment appears in our study. "App" means the
software does it; "Protocol" means the experimenter does it, following
[EXPERIMENTER_PROTOCOL.md](EXPERIMENTER_PROTOCOL.md).

## Elements we keep

| Element in the paper | Section | Where it is in our study |
|---|---|---|
| Two conditions: guide only, guide plus assistant | 5 | App: `condition` in `assignment.csv` |
| Informed consent for audio and screen recording | 5.3 | Protocol, confirmed on the first app screen |
| Pre-questionnaire: age, gender, visualization, dashboard, onboarding and AI chat/voice experience | 5.1, 5.3, Fig. 3 | App: `background` questionnaire |
| About 5 minutes of training, trying each modality and combining them | 5.3 | App: training screen on the practice dashboard |
| Guide available throughout | 5.3 | App: User guide button opens it in a new tab |
| Guide contents: purpose, interactions, usage tips, each visual with its name and a figure | 5.3 | App: generated from the config and description files |
| Chat, with a written record of the conversation | 3.3 | App |
| Push-to-talk voice with a spoken reply | 3.2 | App |
| Lasso selection anchoring a question to a region | 3.1 | App |
| Lasso maps to the components it covers, such as a legend or axis | 3.5 | App: a lasso mostly on an axis or legend selects just that part |
| Pop-up information box describing the selected region | 3.4 | App: fixed text from the description file, no AI |
| Pulsing highlights on visualizations, legends and axes | 3.5, Fig. 1 | App |
| Highlights synchronised with speech | 3.5 | App: shown when speech starts |
| Hoverable links in answers that highlight the element | 3.3 | App: element names are hover chips |
| Combining modalities in sequence | 3.6 | App, logged as `modality_sequence` |
| AI sees structure only, never data values | 3.6, 4 | App: non-negotiable rule 2 |
| API keys never reach the browser | 4 | App: non-negotiable rule 1 |
| Structured "not in data" outcome with navigation steps | 4 | App: `NOT_IN_DASHBOARD` |
| KPIs, filters, line and bar charts, cross-highlighting, drill-down, tooltips | 5.2 | App: config-driven |
| Selecting several values with the keyboard and mouse | 6.3.2, 6.4.3 | App: Ctrl+click |
| Task type, cardinality and difficulty | 5.2, Fig. 4 | App: `category`, `views`, `difficulty` on every task (draft coding) |
| Participants may skip a task | 5.3 | App |
| Think-aloud and audio plus screen recording | 5.4 | Protocol |
| Pen and paper available | 6.3.1 | Protocol |
| Task success, help used, modality, switches and features used | 5.4 | App: logs and `tasks.csv` |
| Accuracy kept separate from completeness | 6.4.1 | App: `outcome` is correct, incorrect or not_solved |
| Short feedback on guidance and autonomy | 5.4 | Protocol: asked in the final interview, to keep forms short |
| Interview: experience, comparison with usual onboarding, preferred modalities, reasons for switching | 5.3, 5.4 | App: `modality_preference` and `reflection`, plus Protocol |
| Formative study before the main study | 5, 6.1 | Protocol: the pilot, kept out of the analysis |

## Left out on purpose (team decision)

Radial menu, wake word, AI access to data values, AI controlling the dashboard,
custom or unusual chart types, multiple languages, mobile or touch screens.

We treated the paper's map and funnel charts as "unusual" chart types, so our
dashboards use only bar, stacked bar, line, pie, KPI and table.

## Different by design

| Paper | Our study | Why |
|---|---|---|
| Exploratory look at modalities and onboarding | RQ1 hidden affordance discovery, RQ2 initial learnability | Our research questions |
| One dashboard | Six dashboards with 1, 4 or 6 kinds of hidden interaction | Tests whether the gap grows as more is hidden |
| Discovery seen through observation | Awareness check after all dashboards, on top of logged use | Separates knowing a feature from triggering it by chance |
| Guide readers could skip training | Both conditions do an equal hands-on checklist | Unequal practice would bias learnability |
| 12 participants, qualitative | 48 planned, mixed-effects models | Our research question |
| Time not measured | Time on task logged | Research question 1 |
| Microsoft Power BI | Our own ECharts template | Free, and config-driven dashboards |
| OpenAI Realtime API | Browser speech recognition and synthesis | No paid services |
| Baseline guide printed, Diana guide digital | Same on-screen guide in both conditions | Keeps the conditions identical |
| Guide figures are images of each visual | Layout diagrams marking the element | A chart image could show a task answer |
