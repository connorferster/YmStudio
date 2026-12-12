import type { Host } from "./host";

/** The host over HTTP, served by `server/dev-host.ts` (Vite proxies /api to it). */
async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api/${path}`, init);
  const body = await res.json();
  if (!res.ok) throw new Error(body.error ?? res.statusText);
  return body as T;
}

const q = (o: Record<string, string>) => new URLSearchParams(o).toString();

export const httpHost: Host = {
  kind: "http",
  async initialDocument() {
    const fromUrl = new URLSearchParams(location.search).get("doc");
    if (fromUrl) return fromUrl;
    return (await call<{ path: string | null }>("initial")).path;
  },
  async pickDocument() {
    return prompt("Path of a .yml document to open:");
  },
  openDocument: (path) => call(`open?${q({ path })}`),
  saveDocument: (path, text) =>
    call("save", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ path, text }) }),
  loadSchema: (docPath) => call(`schema?${q({ doc: docPath })}`),
  saveImage: (docPath, data, name) =>
    call(`image?${q({ doc: docPath, mime: data.type, ...(name ? { name } : {}) })}`, { method: "POST", body: data }),
  assetUrl: (docPath, source) => `/api/asset?${q({ doc: docPath, source })}`,
  saveImageFromUrl: (docPath, url) =>
    call("image-url", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ doc: docPath, url }) }),
  inspectVars: (docPath, text) =>
    call("vars", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ doc: docPath, text }) }),
  renderPdf: (docPath, opts) =>
    call("render", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ doc: docPath, text: opts?.text }) }),
  async pickFolder() {
    return prompt("Path of a project folder to open:");
  },
  project: (path) => call(`project?${q({ path })}`),
  addToProject: (path) =>
    call("project-add", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ path }) }),
  async buildProject(path, onStep, all) {
    const r = await call<any>("project-build", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ path, all }) });
    for (const s of r.steps ?? []) onStep(s);
    return r;
  },
};
