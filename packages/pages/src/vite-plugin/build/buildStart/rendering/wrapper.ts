import { TemplateModuleInternal } from "../../../../common/src/template/internal/types.js";
import { getLang } from "../../../../common/src/template/head.js";
import { TemplateRenderProps, Manifest } from "../../../../common/src/template/types.js";
import {
  getHydrationTemplate,
  getServerTemplatePlugin,
} from "../../../../common/src/template/hydration.js";
import type { Manifest as ViteManifest } from "vite";
import { PluginRenderTemplates } from "./templateUtils.js";

// A Deno worker renders many documents with the same manifest. Keep the index local
// to that manifest so different builds can safely reuse an emitted filename.
const stylesByManifest = new WeakMap<Manifest, Map<string, string[]>>();

function getStylesheets(manifest: Manifest, feature: string): string[] {
  let styles = stylesByManifest.get(manifest);
  if (!styles) {
    styles = new Map();
    const chunks: ViteManifest = manifest.bundlerManifest ?? {};
    for (const chunk of Object.values(chunks)) {
      if (chunk.isEntry && !styles.has(chunk.file)) styles.set(chunk.file, chunk.css ?? []);
    }
    stylesByManifest.set(manifest, styles);
  }
  return styles.get(manifest.serverPaths[feature]) ?? [];
}

export const reactWrapper = async <T extends TemplateRenderProps>(
  props: T,
  templateModuleInternal: TemplateModuleInternal<any, any>,
  hydrate: boolean,
  pluginRenderTemplates: PluginRenderTemplates,
  manifest: Manifest
): Promise<string | undefined> => {
  if (!manifest) {
    throw new Error("Manifest is undefined");
  }
  const headConfig = templateModuleInternal.getHeadConfig
    ? templateModuleInternal.getHeadConfig(props)
    : undefined;

  let clientHydrationString;
  if (hydrate) {
    clientHydrationString = getHydrationTemplate(
      pluginRenderTemplates.client,
      manifest.clientPaths[templateModuleInternal.templateName],
      props
    );
  }

  const serverHtml = await pluginRenderTemplates.server.render({
    Page: templateModuleInternal.default!,
    pageProps: props,
  });

  const html = (
    pluginRenderTemplates.server.getIndexHtml
      ? await pluginRenderTemplates.server.getIndexHtml({
          Page: templateModuleInternal.default!,
          pageProps: props,
        })
      : pluginRenderTemplates.server.indexHtml
  ).replace(
    pluginRenderTemplates.server.getReplacementTag
      ? await pluginRenderTemplates.server.getReplacementTag()
      : pluginRenderTemplates.server.replacementTag,
    serverHtml
  );

  const clientInjectedServerHtml = getServerTemplatePlugin(
    clientHydrationString,
    html,
    getStylesheets(manifest, templateModuleInternal.config.name),
    getLang(headConfig, props),
    headConfig
  );

  return clientInjectedServerHtml;
};
