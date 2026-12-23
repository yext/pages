import { build, createLogger, type InlineConfig, type Rolldown } from "vite";
import { ProjectStructure } from "../../common/src/project/structure.js";
import path from "node:path";
import { processEnvVariables } from "../../util/processEnvVariables.js";
import { getFunctionFilepaths } from "../../common/src/function/internal/getFunctionFilepaths.js";
import {
  indexFunctions,
  type FunctionModuleCollection,
} from "../../common/src/function/internal/loader.js";
import { getFunctionMetadata } from "../../common/src/function/internal/types.js";
import { pagesNodePolyfills } from "../nodePolyfills.js";
import pc from "picocolors";

export const buildServerlessFunctions = async (
  projectStructure: ProjectStructure,
  external: Rolldown.ExternalOption | undefined
): Promise<FunctionModuleCollection> => {
  const { rootFolders, subfolders, envVarConfig } = projectStructure.config;
  const outdir = path.join(rootFolders.dist, subfolders.serverlessFunctions);
  const files = getFunctionFilepaths(path.join(rootFolders.source, subfolders.serverlessFunctions));
  const functions = indexFunctions(
    files.map((file) => getFunctionMetadata(file, projectStructure))
  );

  const logger = createLogger();
  const loggerInfo = logger.info;

  for (const [name, { filePath }] of functions) {
    const filepath = path.format(filePath);
    logger.info = (msg, options) => {
      if (msg.includes("building client environment for production")) {
        loggerInfo(pc.green(`\nBuilding serverless function ${name}...`), options);
        return;
      }
      loggerInfo(msg, options);
    };

    const serverlessFunctionBuildConfig: InlineConfig = {
      customLogger: logger,
      configFile: false,
      envDir: envVarConfig.envVarDir,
      envPrefix: envVarConfig.envVarPrefix,
      resolve: {
        conditions: ["worker", "webworker"],
      },
      publicDir: false,
      build: {
        emptyOutDir: false,
        outDir: outdir,
        minify: false,
        lib: {
          entry: { [name]: filepath },
          formats: ["es"],
        },
        rolldownOptions: {
          external,
          output: {
            // Each function is deployed from its own directory, including lazy imports.
            codeSplitting: false,
            // lib.fileName always ends in .js.
            entryFileNames: `[name]/mod.ts`,
          },
        },
        reportCompressedSize: false,
      },
      define: processEnvVariables(envVarConfig.envVarPrefix),
      plugins: [
        pagesNodePolyfills(),
        {
          name: "pages:validate-serverless-function",
          generateBundle(_, bundle) {
            // Check the emitted entry, including re-exports, without executing user code in Node.
            const entry = Object.values(bundle).find(
              (file) => file.type === "chunk" && file.isEntry
            );
            if (entry?.type !== "chunk" || !entry.exports.includes("default")) {
              this.error(`${filepath} is missing a default export.`);
            }
          },
        },
      ],
    };

    await build(serverlessFunctionBuildConfig);
  }
  return functions;
};
