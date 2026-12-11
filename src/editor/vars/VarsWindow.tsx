/**
 * The `_vars` editor in a window of its own (`?view=vars`), opened by the main
 * window. The two talk with postMessage: the main window sends the front matter
 * and the inspection; this window sends back new front matter.
 */
import { useEffect, useState } from "react";
import type { VarReport } from "../../host/host";
import { VarsEditor } from "./VarsEditor";
import { baseName } from "../../core/paths";

export type VarsMessage =
  | { type: "vars:hello" }
  | { type: "vars:state"; front: string; vars: VarReport | null; doc: string }
  | { type: "vars:front"; front: string };

export function VarsWindow() {
  const [state, setState] = useState<{ front: string; vars: VarReport | null; doc: string } | null>(null);
  useEffect(() => {
    const onMessage = (e: MessageEvent<VarsMessage>) => {
      if (e.source !== window.opener || e.data?.type !== "vars:state") return;
      setState({ front: e.data.front, vars: e.data.vars, doc: e.data.doc });
    };
    window.addEventListener("message", onMessage);
    window.opener?.postMessage({ type: "vars:hello" } satisfies VarsMessage, "*");
    return () => window.removeEventListener("message", onMessage);
  }, []);
  useEffect(() => { document.title = `Variables — ${state ? baseName(state.doc) : ""}`; }, [state?.doc]);
  if (!window.opener) return <p className="hint">Open this window from the editor.</p>;
  if (!state) return <p className="hint">Connecting to the editor…</p>;
  return (
    <div className="vars-window">
      <h1>Variables <span>{baseName(state.doc)}</span></h1>
      <VarsEditor front={state.front} vars={state.vars}
        onChange={(front) => {
          setState({ ...state, front });
          window.opener.postMessage({ type: "vars:front", front } satisfies VarsMessage, "*");
        }} />
      <p className="hint">Changes go straight to the editor; save there with Ctrl S.</p>
    </div>
  );
}
