import fs from "node:fs";
import path from "node:path";
import type { Manifest as ViteManifest, ManifestChunk } from "vite";
import type { ProjectStructure } from "../../../common/src/project/structure.js";
import type { Manifest } from "../../../common/src/template/types.js";
import type { TemplateModuleCollection } from "../../../common/src/template/loader/loader.js";
import type { RedirectModuleCollection } from "../../../common/src/redirect/loader/loader.js";
import { convertToPosixPath } from "../../../common/src/template/paths.js";

export type BuildManifests = { server: ViteManifest; client: ViteManifest };

type Entries = Record<string, { key: string; chunk: ManifestChunk }>;
type ManifestIndex = ReturnType<typeof indexBuildManifests>;

/** Index by input alias, keeping the original Vite key for CSS and import lookups. */
function indexEntries(manifest: ViteManifest, folders: string[]) {
  const groups: Record<string, Entries> = Object.create(null);
  for (const folder of folders) groups[folder] = Object.create(null);
  for (const [key, chunk] of Object.entries(manifest)) {
    if (!chunk.isEntry || !chunk.name) continue;
    for (const folder of folders) {
      const prefix = folder + "/";
      if (chunk.name.startsWith(prefix)) {
        groups[folder][chunk.name.slice(prefix.length)] = { key, chunk };
      }
    }
  }
  return groups;
}

export function indexBuildManifests(manifests: BuildManifests, project: ProjectStructure) {
  const { serverBundle, redirectBundle, clientBundle, renderBundle } = project.config.subfolders;
  const server = indexEntries(manifests.server, [serverBundle, redirectBundle, renderBundle]);
  const client = indexEntries(manifests.client, [clientBundle, renderBundle]);
  return {
    ...manifests,
    templates: server[serverBundle],
    redirects: server[redirectBundle],
    clients: client[clientBundle],
    serverRender: server[renderBundle],
    clientRender: client[renderBundle],
  };
}

function entryPaths(entries: Entries) {
  return Object.fromEntries(Object.entries(entries).map(([name, { chunk }]) => [name, chunk.file]));
}

// Static imports may contain cycles. Dynamic imports load their own styles at runtime.
function collectStyles(manifest: ViteManifest, entries: ManifestChunk[], styles: Set<string>) {
  const seen = new Set<ManifestChunk>();
  function visit(chunk: ManifestChunk) {
    if (seen.has(chunk)) return;
    seen.add(chunk);
    for (const file of chunk.css ?? []) styles.add(file);
    for (const key of chunk.imports ?? []) visit(manifest[key]);
  }
  entries.forEach(visit);
}

/** Resolve styles once per template, before the two graphs lose their separate namespaces. */
function templateManifest(index: ManifestIndex, templates: TemplateModuleCollection) {
  const { server, client } = index;
  const serverRender = index.serverRender._server?.chunk;
  const clientRender = index.clientRender._client?.chunk;
  if (!serverRender || !clientRender) throw new Error("Missing PagesJS render entry");

  const hydrated = new Set(
    Array.from(templates.values())
      .filter((t) => t.config.hydrate)
      .map((t) => t.templateName)
  );
  const manifest = { ...server };
  for (const [template, { key, chunk: entry }] of Object.entries(index.templates)) {
    const styles = new Set<string>();
    collectStyles(server, [entry, serverRender], styles);
    if (hydrated.has(template)) {
      const browser = index.clients[template]?.chunk;
      if (!browser) throw new Error(`Missing browser entry for ${template}`);
      collectStyles(client, [browser, clientRender], styles);
    }
    manifest[key] = { ...entry, css: [...styles] };
  }
  return manifest;
}

/** Map feature names to server bundles and template names to browser entry points. */
export function generateManifestFile(
  templateModules: TemplateModuleCollection,
  redirectModules: RedirectModuleCollection,
  projectStructure: ProjectStructure,
  index: ManifestIndex
) {
  const { rootFolders, subfolders } = projectStructure.config;
  const featurePaths = (modules: ReadonlyMap<string, { path: string }>) =>
    Object.fromEntries(
      Array.from(modules, ([feature, module]) => [
        feature,
        convertToPosixPath(path.relative(rootFolders.dist, module.path)),
      ])
    );

  const manifest: Manifest = {
    serverPaths: featurePaths(templateModules),
    redirectPaths: featurePaths(redirectModules),
    clientPaths: entryPaths(index.clients),
    renderPaths: {
      ...entryPaths(index.serverRender),
      ...entryPaths(index.clientRender),
    },
    projectStructure: projectStructure.config,
    bundlerManifest: templateManifest(index, templateModules),
  };

  const dir = path.join(rootFolders.dist, subfolders.plugin);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "manifest.json"), JSON.stringify(manifest, null, 2));
}
