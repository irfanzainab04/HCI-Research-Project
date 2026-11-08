import { useState } from "react";
import type { Instrument, Item, Responses } from "./instruments";

function ItemInput({ item, value, onChange }: { item: Item; value: number | string | undefined; onChange: (v: number | string) => void }) {
  switch (item.kind) {
    case "scale": {
      const points = Array.from({ length: item.max - item.min + 1 }, (_, i) => item.min + i);
      return (
        <div className="q-scale" role="radiogroup" aria-label={item.text}>
          <span className="q-anchor">{item.lowLabel}</span>
          {points.map((p) => (
            <label key={p} className="q-point">
              <input type="radio" name={item.id} checked={value === p} onChange={() => onChange(p)} />
              {p}
            </label>
          ))}
          <span className="q-anchor">{item.highLabel}</span>
        </div>
      );
    }
    case "slider":
      return (
        <div className="q-slider">
          <span className="q-anchor">{item.lowLabel}</span>
          <input type="range" min={0} max={100} step={5} aria-label={item.text} className={value === undefined ? "untouched" : ""}
            value={typeof value === "number" ? value : 50} onChange={(e) => onChange(Number(e.target.value))}
            onClick={(e) => onChange(Number(e.currentTarget.value))} />
          <span className="q-anchor">{item.highLabel}</span>
          <output className="q-value">{value ?? "–"}</output>
        </div>
      );
    case "choice":
      return (
        <div className="q-choices" role="radiogroup" aria-label={item.text}>
          {item.options.map((o) => (
            <label key={o}>
              <input type="radio" name={item.id} checked={value === o} onChange={() => onChange(o)} /> {o}
            </label>
          ))}
        </div>
      );
    case "text":
      return <textarea rows={5} aria-label={item.text} value={String(value ?? "")} onChange={(e) => onChange(e.target.value)} />;
  }
}

/** Renders any instrument. Submit stays disabled until every required item is answered. */
export default function QuestionnaireForm({ instrument, onSubmit }: { instrument: Instrument; onSubmit: (r: Responses) => void }) {
  const [values, setValues] = useState<Responses>({});
  const complete = instrument.items.every((i) => i.kind === "text" || values[i.id] !== undefined);

  return (
    <form className="questionnaire" data-testid={`questionnaire-${instrument.id}`}
      onSubmit={(e) => { e.preventDefault(); if (complete) onSubmit(values); }}>
      <h1>{instrument.title}</h1>
      {instrument.intro && <p>{instrument.intro}</p>}
      {instrument.items.map((item) => (
        <div key={item.id} className="q-item">
          <p className="q-text">{item.text}</p>
          <ItemInput item={item} value={values[item.id]} onChange={(v) => setValues((prev) => ({ ...prev, [item.id]: v }))} />
        </div>
      ))}
      <button type="submit" className="primary" data-testid="questionnaire-submit" disabled={!complete}>Continue</button>
    </form>
  );
}
