import { fileURLToPath } from "node:url";
import stdLib from "node-stdlib-browser";
import { normalizePath, type PluginOption } from "vite";
import { nodePolyfills } from "vite-plugin-node-polyfills";

// Resolve injected imports from PagesJS even if the site has an older copy
// of the polyfill plugin, or its package manager isolates dependencies.
const shim = (name: string) =>
  normalizePath(fileURLToPath(import.meta.resolve(`vite-plugin-node-polyfills/shims/${name}`)));

const clientAlias = (id: string) => `@yext/pages-polyfill/${id.replaceAll("/", "_")}`;

export const pagesNodePolyfills = (): PluginOption[] => [
  // The plugin's resolve.alias applies to every environment. During dev, SSR
  // and metadata evaluation need native Node built-ins, so only alias the client.
  nodePolyfills({ globals: { Buffer: false, global: false, process: false } }).map((plugin) => ({
    ...plugin,
    apply: "build" as const,
  })),
  {
    name: "pages:client-builtins",
    apply: "serve",
    enforce: "pre",
    applyToEnvironment: (environment) => environment.name === "client",
    config() {
      // Use private names so Vite can prebundle CommonJS shims without
      // matching the original Node imports during SSR.
      const alias = Object.fromEntries(
        Object.entries(stdLib).map(([id, file]) => [clientAlias(id), file])
      );
      return {
        resolve: { alias },
        optimizeDeps: { rolldownOptions: { resolve: { alias: stdLib } } },
      };
    },
    resolveId(id, importer, options) {
      if (Object.hasOwn(stdLib, id)) {
        return this.resolve(clientAlias(id), importer, options);
      }
    },
  },
  {
    name: "pages:inject-globals",
    // Keep build injections out of Vite's dev dependency optimizer.
    apply: "build",
    config: () => ({
      build: {
        rolldownOptions: {
          transform: {
            inject: { Buffer: shim("buffer"), global: shim("global"), process: shim("process") },
          },
        },
      },
    }),
  },
];
