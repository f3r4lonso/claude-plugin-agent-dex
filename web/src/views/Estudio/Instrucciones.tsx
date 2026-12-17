// Instrucciones tab: guided cards for the Markdown body of the agent file, or one free-text box for all of it.
// Presentational: the container owns the store and the free-text toggle.
import {
  cardContent,
  cardsOf,
  countText,
  editCard,
  hasManagedMarkers,
  joinBody,
  otherSections,
  sizeStatus,
  splitBody,
  type Canonical,
} from "./instruccionesModel";
import { MSG, instrCounter } from "./mensajes";

export interface InstruccionesProps {
  /** Draft body (the whole Markdown text after the front matter). */
  body: string;
  originalBody: string;
  readOnly: boolean;
  /** True when the container asks for the single free-text box. */
  freeText: boolean;
  onFreeTextChange: (free: boolean) => void;
  onChange: (body: string) => void;
}

const QUESTIONS: Record<Canonical, string> = {
  rol: MSG.instrRolQuestion,
  reglas: MSG.instrReglasQuestion,
  formato: MSG.instrFormatoQuestion,
  limites: MSG.instrLimitesQuestion,
  funciones: MSG.instrFuncionesQuestion,
};
const EXAMPLES: Record<Canonical, string> = {
  rol: MSG.instrRolExample,
  reglas: MSG.instrReglasExample,
  formato: MSG.instrFormatoExample,
  limites: MSG.instrLimitesExample,
  funciones: MSG.instrFuncionesExample,
};

const COUNTER_ID = "instrucciones-counter";
const LIST_STYLE = { listStyle: "none", margin: 0, padding: 0 } as const;
const PRE_STYLE = { whiteSpace: "pre-wrap", margin: ".25rem 0" } as const;
// The textarea gives LF; the model keeps the body's own line endings.
const toLf = (text: string): string => text.replace(/\r\n/g, "\n");

export function Instrucciones({ body, originalBody, readOnly, freeText, onFreeTextChange, onChange }: InstruccionesProps) {
  const model = splitBody(body);
  const original = splitBody(originalBody);
  const forcedFree = model.mode === "free";
  const isFree = freeText || forcedFree;
  const size = sizeStatus(body);
  const { chars, bytes } = countText(body);

  const toggleDescribedBy = forcedFree ? "instrucciones-reason" : undefined;

  return (
    <div className="estudio-instrucciones">
      {readOnly && (
        <p className="panel" role="note">
          {MSG.instrReadOnly}
        </p>
      )}
      <p className="small muted">{MSG.instrIntro}</p>

      <div id="instrucciones-size" role="status" aria-label={MSG.instrCounterLabel} className="block">
        <span id={COUNTER_ID} className="small muted">
          {instrCounter(chars, bytes)}
        </span>
        {size === "long" && <p className="small">{MSG.instrSoftWarning}</p>}
      </div>
      {size === "too-large" && (
        <p id="instrucciones-too-large" role="alert" className="small field-error">
          {MSG.instrTooLarge}
        </p>
      )}

      <div className="block">
        {isFree ? (
          <button
            type="button"
            className="chip"
            disabled={readOnly || forcedFree}
            aria-describedby={toggleDescribedBy}
            onClick={() => onFreeTextChange(false)}
          >
            {forcedFree ? MSG.instrToCardsBlocked : MSG.instrToCards}
          </button>
        ) : (
          <button type="button" className="chip" disabled={readOnly} onClick={() => onFreeTextChange(true)}>
            {MSG.instrToFree}
          </button>
        )}
      </div>

      {isFree ? (
        <section className="block" aria-labelledby="instrucciones-free-title">
          <h3 id="instrucciones-free-title">{MSG.instrFreeTitle}</h3>
          {forcedFree && (
            <p id="instrucciones-reason" role="note" className="small">
              {model.reason}
            </p>
          )}
          {hasManagedMarkers(body) && (
            <p id="instrucciones-free-warning" role="note" className="small">
              {MSG.instrFreeBlockWarning}
            </p>
          )}
          <label htmlFor="instrucciones-free-text">
            <strong>{MSG.instrFreeLabel}</strong>
          </label>
          <textarea
            id="instrucciones-free-text"
            rows={24}
            value={body}
            disabled={readOnly}
            aria-describedby={`instrucciones-free-help ${COUNTER_ID}`}
            onChange={(e) => onChange(e.target.value)}
          />
          <p id="instrucciones-free-help" className="small muted">
            {MSG.instrFreeHelp}
          </p>
        </section>
      ) : (
        <>
          {model.block !== null && (
            <p id="instrucciones-block-note" role="note" className="small muted">
              {MSG.instrBlockNote}
            </p>
          )}
          {cardsOf(model).map((card) => {
            const id = `instrucciones-card-${card.canonical}`;
            const changed =
              card.present !== cardsOf(original).find((c) => c.canonical === card.canonical)!.present ||
              card.content !== cardContent(original, card.canonical);
            const described = [`${id}-help`, card.present ? "" : `${id}-empty`, COUNTER_ID].filter(Boolean).join(" ");
            return (
              <section key={card.canonical} className="block" aria-labelledby={`${id}-title`}>
                <h3 id={`${id}-title`}>
                  {card.name}
                  {changed && (
                    <>
                      {" "}
                      <span className="badge">{MSG.instrChanged}</span>
                    </>
                  )}
                </h3>
                <p id={`${id}-help`} className="small muted">
                  {QUESTIONS[card.canonical]}
                </p>
                <label htmlFor={`${id}-text`}>
                  <strong>{card.name}</strong>
                </label>
                <textarea
                  id={`${id}-text`}
                  data-card={card.canonical}
                  rows={6}
                  value={toLf(card.content)}
                  disabled={readOnly}
                  aria-describedby={described}
                  onChange={(e) => onChange(joinBody(editCard(model, card.canonical, e.target.value)))}
                />
                {!card.present && (
                  <p id={`${id}-empty`} className="small muted">
                    {MSG.instrEmptyCard}
                  </p>
                )}
                <details>
                  <summary>{MSG.instrExample}</summary>
                  <p style={PRE_STYLE}>{EXAMPLES[card.canonical]}</p>
                </details>
              </section>
            );
          })}

          <section className="block" aria-labelledby="instrucciones-others-title">
            <h3 id="instrucciones-others-title">{MSG.instrOthersTitle}</h3>
            {otherSections(model).length === 0 ? (
              <p className="small muted">{MSG.instrOthersEmpty}</p>
            ) : (
              <ul style={LIST_STYLE}>
                {otherSections(model).map((o) => (
                  <li key={o.index}>
                    <strong>{o.title}</strong>
                    {o.preview && <p style={PRE_STYLE} className="small muted">{o.preview}</p>}
                  </li>
                ))}
              </ul>
            )}
            <p className="small muted">{MSG.instrOthersText}</p>
            <p className="small muted">{MSG.instrOthersHint}</p>
          </section>
        </>
      )}
    </div>
  );
}
