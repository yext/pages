import { build, mergeConfig, type Plugin, type UserConfig } from "vite";
import path from "node:path";
import { ProjectStructure } from "../../common/src/project/structure.js";
import { getModuleComponentName } from "../../common/src/module/internal/getModuleConfig.js";
import {
  getModuleEntries,
  getPostCssConfig,
} from "../../common/src/module/internal/getModuleFilepaths.js";
import { createModuleLogger } from "../../common/src/module/internal/logger.js";
import { logErrorAndExit, logWarning } from "../../util/logError.js";
import { createStandaloneBuildConfig } from "../standaloneBuild.js";
import { findUnwrappedTailwindBase } from "./tailwind.js";

export const buildModules = async (
  projectStructure: ProjectStructure,
  siteConfig: UserConfig
): Promise<void> => {
  const { rootFolders, subfolders } = projectStructure.config;
  const entries = Array.from(
    getModuleEntries(projectStructure),
    ({ moduleName, modulePath, parser }) => {
      validateModuleNameForEntryFile(moduleName, modulePath);
      return { moduleName, modulePath, componentName: getModuleComponentName(parser) };
    }
  );
  if (!entries.length) return;

  const unwrappedBase = findUnwrappedTailwindBase(rootFolders.source);
  if (unwrappedBase) {
    logWarning(
      `${unwrappedBase} contains an unwrapped @tailwind base. If included in a widget, it can apply styles outside the widget.`
    );
  }

  const viteConfig = cleanseUserViteConfig(siteConfig);
  const rootPostCss = getPostCssConfig(process.cwd());
  for (const { moduleName, modulePath, componentName } of entries) {
    const moduleBuildConfig = createStandaloneBuildConfig(
      projectStructure,
      subfolders.modules,
      `${moduleName} module`,
      {
        customLogger: createModuleLogger(),
        css: {
          lightningcss: { errorRecovery: true },
          postcss: getPostCssConfig(path.dirname(modulePath)) ?? rootPostCss,
        },
        experimental: {
          renderBuiltUrl(filename: string, { type }: { type: "asset" | "public" }) {
            let domain = `http://localhost:8000`;
            if (typeof process.env.YEXT_SITE_ARGUMENT !== "undefined") {
              try {
                domain = new URL(
                  "https://" + JSON.parse(process.env.YEXT_SITE_ARGUMENT).productionDomain
                ).origin;
              } catch (_) {
                logErrorAndExit("Cannot parse YEXT_SITE_ARGUMENT");
              }
            }
            if (type === "asset" && domain) {
              return `${domain}/${subfolders.modules}/${filename}`;
            }
            return filename;
          },
        },
        build: {
          chunkSizeWarningLimit: 2000,
          minify: true,
          rolldownOptions: {
            input: modulePath,
            output: {
              format: "umd",
              entryFileNames: `${moduleName}.umd.js`,
            },
          },
        },
        plugins: [
          addWrappedCodePlugin(modulePath, componentName, moduleName),
          suppressVitePreloadWarnings,
        ],
      }
    );

    await build(mergeConfig(viteConfig, moduleBuildConfig));
  }
};

const suppressVitePreloadWarnings: Plugin = {
  name: "pages:suppress-vite-preload-warnings",
  applyToEnvironment(environment) {
    return environment.config.build.rolldownOptions.checks?.emptyImportMeta !== true;
  },
  onLog(level, log) {
    if (
      level === "warn" &&
      log.code === "EMPTY_IMPORT_META" &&
      (log.id === "\0vite/preload-helper.js" ||
        // Vite's generated preload argument has a zero-width span at the start of the importer.
        (log.pos === 0 && / at 0\.\.0$/m.test(log.message)))
    ) {
      return false;
    }
  },
};

const wrappedCode = (componentName: string, containerName: string): string => {
  return `
  const moduleContainerForBuildUseOnly = document.getElementById('${containerName}');
  if (!moduleContainerForBuildUseOnly) {
    throw new Error('could not find ${containerName} element');
  }
  createRoot(moduleContainerForBuildUseOnly).render(
    <${componentName}/>
  );`;
};

function addWrappedCodePlugin(
  modulePath: string,
  componentName: string,
  moduleName: string
): Plugin {
  return {
    name: "wrapped-code-plugin",
    enforce: "pre",
    transform(source: string, id: string) {
      if (id === modulePath) {
        return getReactImports(source) + source + wrappedCode(componentName, moduleName);
      }
      return null;
    },
  };
}

const getReactImports = (source: string): string => {
  let imports = "";
  if (!(source.includes(`from 'react'`) || source.includes(`from "react"`))) {
    imports += `import * as React from 'react';\n`;
  }
  if (!hasCreateRootImportFromReactDomClient(source)) {
    imports += `import { createRoot } from 'react-dom/client';\n`;
  }
  return imports;
};

const hasCreateRootImportFromReactDomClient = (source: string): boolean =>
  /import\s+(?!type\b)[\s\S]*\{[\s\S]*\bcreateRoot(?:\s+as\s+createRoot)?\b[\s\S]*\}\s+from\s+['"]react-dom\/client['"]/.test(
    source
  );

/**
 * Guards Rolldown output naming from path traversal by requiring module names
 * to be a single filename segment (no separators, absolute, or parent paths).
 */
const validateModuleNameForEntryFile = (moduleName: string, filepath: string): void => {
  const normalized = path.posix.normalize(moduleName.replace(/\\/g, "/"));
  const hasPathSeparator = moduleName.includes("/") || moduleName.includes("\\");
  const isAbsolute = normalized.startsWith("/") || /^[a-zA-Z]:/.test(moduleName);
  const isDotOrParentPath =
    normalized === "." || normalized === ".." || normalized.startsWith("../");

  if (hasPathSeparator || isAbsolute || isDotOrParentPath) {
    logErrorAndExit(
      `Invalid module name "${moduleName}" in ${filepath}. ` +
        `Module names must not contain path separators or relative path segments.`
    );
  }
};

/**
 * Removes items from the user-defined vite config that clash with the module build process.
 */
const cleanseUserViteConfig = (config: UserConfig): UserConfig => {
  const build = { ...config.build };
  if (build.rolldownOptions) {
    build.rolldownOptions = { ...build.rolldownOptions, output: undefined };
  }
  if (build.rollupOptions) {
    build.rollupOptions = { ...build.rollupOptions, output: undefined };
  }
  return { ...config, plugins: [], build };
};
