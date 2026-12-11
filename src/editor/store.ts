import { useSyncExternalStore } from "react";
import type { SchemaInfo } from "../core/schema";
import type { Host, VarReport } from "../host/host";

/**
 * What every ymprint block needs to draw itself: the schema, the host and the
 * open document. Block views render in portals, so they read it from here.
 */
export interface EditorEnv {
  schema: SchemaInfo | null;
  host: Host | null;
  docPath: string | null;
  /** Bumped when a file under the document changes, so images reload. */
  assetsVersion: number;
  /** The variables from the last inspection (a render of the unsaved text) */
  vars: VarReport | null;
  /** Names available at each ym block, by block id */
  availableByBlock: Map<string, Set<string>>;
}

let env: EditorEnv = { schema: null, host: null, docPath: null, assetsVersion: 0, vars: null, availableByBlock: new Map() };
const listeners = new Set<() => void>();

export function setEnv(patch: Partial<EditorEnv>) {
  env = { ...env, ...patch };
  listeners.forEach((l) => l());
}

export function getEnv() {
  return env;
}

export function useEnv(): EditorEnv {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => env,
  );
}
