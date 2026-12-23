import fs from "node:fs";
import path from "node:path";
import type { Manifest as ViteManifest, ManifestChunk } from "vite";
import type { ProjectStructure } from "../../../common/src/project/structure.js";
import type { Manifest } from "../../../common/src/template/types.js";
import type { TemplateModuleCollection } from "../../../common/src/template/loader/loader.js";
import type { RedirectModuleCollection } from "../../../common/src/redirect/loader/loader.js";
import { convertToPosixPath } from "../../../common/src/template/paths.js";

export type BuildManifests = { server: ViteManifest; client: ViteManifest };

/** Use the input aliases so hashes, scoped paths and dots in filenames need no parsing. */
export function getEntryPaths(manifest: ViteManifest, folder: string): Record<string, string> {
  const prefix = folder + "/";
  const result: Record<string, string> = {};
  for (const { isEntry, name, file } of Object.values(manifest)) {
    if (isEntry && name?.startsWith(prefix)) result[name.slice(prefix.length)] = file;
  }
  return result;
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
function templateManifest(
  { server, client }: BuildManifests,
  templates: TemplateModuleCollection,
  project: ProjectStructure
) {
  const { serverBundle, clientBundle, renderBundle } = project.config.subfolders;
  const clientEntries = new Map(
    Object.values(client)
      .filter((c) => c.isEntry)
      .map((c) => [c.name, c])
  );
  const serverRender = Object.values(server).find(
    (c) => c.isEntry && c.name === `${renderBundle}/_server`
  );
  const clientRender = clientEntries.get(`${renderBundle}/_client`);
  if (!serverRender || !clientRender) throw new Error("Missing PagesJS render entry");

  const hydrated = new Set(
    Array.from(templates.values())
      .filter((t) => t.config.hydrate)
      .map((t) => t.templateName)
  );
  const manifest = { ...server };
  for (const [key, entry] of Object.entries(server)) {
    if (!entry.isEntry || !entry.name?.startsWith(serverBundle + "/")) continue;
    const template = entry.name.slice(serverBundle.length + 1);
    const styles = new Set<string>();
    collectStyles(server, [entry, serverRender], styles);
    if (hydrated.has(template)) {
      const browser = clientEntries.get(`${clientBundle}/${template}`);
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
  manifests: BuildManifests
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
    clientPaths: getEntryPaths(manifests.client, subfolders.clientBundle),
    renderPaths: {
      ...getEntryPaths(manifests.server, subfolders.renderBundle),
      ...getEntryPaths(manifests.client, subfolders.renderBundle),
    },
    projectStructure: projectStructure.config,
    bundlerManifest: templateManifest(manifests, templateModules, projectStructure),
  };

  const dir = path.join(rootFolders.dist, subfolders.plugin);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "manifest.json"), JSON.stringify(manifest, null, 2));
}
