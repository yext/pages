import path from "node:path";
import pc from "picocolors";
import { createLogger, mergeConfig, type InlineConfig } from "vite";
import type { ProjectStructure } from "../common/src/project/structure.js";
import { processEnvVariables } from "../util/processEnvVariables.js";
import { pagesNodePolyfills } from "./nodePolyfills.js";

/** Each widget or function is deployed independently. Only widgets merge the site's config. */
export function createStandaloneBuildConfig(
  projectStructure: ProjectStructure,
  folder: string,
  label: string,
  { customLogger: logger = createLogger(), ...options }: InlineConfig
): InlineConfig {
  const { rootFolders, envVarConfig } = projectStructure.config;
  const info = logger.info;
  logger.info = (message, logOptions) => {
    info(
      message.includes("building client environment for production")
        ? pc.green(`\nBuilding ${label}...`)
        : message,
      logOptions
    );
  };

  return mergeConfig(
    {
      customLogger: logger,
      configFile: false,
      envDir: envVarConfig.envVarDir,
      envPrefix: envVarConfig.envVarPrefix,
      define: processEnvVariables(envVarConfig.envVarPrefix),
      resolve: { conditions: ["worker", "webworker"] },
      publicDir: false,
      build: {
        emptyOutDir: false,
        outDir: path.join(rootFolders.dist, folder),
        reportCompressedSize: false,
        rolldownOptions: { output: { codeSplitting: false } },
      },
      plugins: [pagesNodePolyfills()],
    },
    options
  );
}
