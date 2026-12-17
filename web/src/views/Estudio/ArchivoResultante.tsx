import { MSG } from "./mensajes";

export interface ArchivoResultanteProps {
  text: string;
  /** 1-based line numbers to highlight (filled by the change view in a later task). */
  changedLines?: ReadonlySet<number>;
  /** True while the text is a local rebuild, not the server-rendered file. */
  approximate?: boolean;
}

/** Read-only view of the resulting agent file. Changed lines carry a "+" and hidden text, not only color. */
export function ArchivoResultante({ text, changedLines, approximate = false }: ArchivoResultanteProps) {
  const lines = text === "" ? [] : text.split("\n");
  return (
    <section className="panel archivo" aria-labelledby="estudio-archivo-h">
      <h2 id="estudio-archivo-h">{MSG.resultingFile}</h2>
      {lines.length === 0 ? (
        <p className="muted">{MSG.resultingFileEmpty}</p>
      ) : (
        <>
        {approximate && (
          <p id="estudio-archivo-note" className="small muted">
            {MSG.fileApproximate}
          </p>
        )}
        <div
          role="region"
          aria-label={MSG.resultingFileLabel}
          aria-describedby={approximate ? "estudio-archivo-note" : undefined}
          tabIndex={0}
          className="archivo-scroll"
        >
          <pre className="code archivo-code">
            <code>
              {lines.map((line, i) => {
                const changed = changedLines?.has(i + 1) ?? false;
                return (
                  <span key={i} className={changed ? "line line-changed" : "line"}>
                    {changed && (
                      <>
                        <span aria-hidden="true">+ </span>
                        <span className="sr-only">{MSG.changedLine}: </span>
                      </>
                    )}
                    {line}
                    {"\n"}
                  </span>
                );
              })}
            </code>
          </pre>
        </div>
        </>
      )}
    </section>
  );
}
