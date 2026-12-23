import { build, createLogger, type InlineConfig, type Rolldown } from "vite";
import { ProjectStructure } from "../../common/src/project/structure.js";
import { glob } from "glob";
import path from "node:path";
import fs from "node:fs";
import { convertToPosixPath } from "../../common/src/template/paths.js";
import { processEnvVariables } from "../../util/processEnvVariables.js";
import { FunctionMetadataParser } from "../../common/src/function/internal/functionMetadataParser.js";
import { pagesNodePolyfills } from "../nodePolyfills.js";
import pc from "picocolors";

export const buildServerlessFunctions = async (
  projectStructure: ProjectStructure,
  external: Rolldown.ExternalOption | undefined
): Promise<void> => {
  if (!shouldBundleServerlessFunctions(projectStructure)) {
    return;
  }

  const { rootFolders, subfolders, envVarConfig } = projectStructure.config;
  const outdir = path.join(rootFolders.dist, subfolders.serverlessFunctions);

  const filepaths: { [entryAlias: string]: string } = {};
  glob
    .sync(
      convertToPosixPath(
        path.join(rootFolders.source, subfolders.serverlessFunctions, "**/*.{js,ts}")
      ),
      { nodir: true }
    )
    .forEach((f) => {
      const filepath = path.resolve(f);
      const fmp = new FunctionMetadataParser(filepath, projectStructure);
      const { name } = fmp.functionMetadata;
      filepaths[name] = filepath;
    });

  const logger = createLogger();
  const loggerInfo = logger.info;

  for (const [name, filepath] of Object.entries(filepaths)) {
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
      plugins: [pagesNodePolyfills()],
    };

    await build(serverlessFunctionBuildConfig);
  }
};

export const shouldBundleServerlessFunctions = (projectStructure: ProjectStructure) => {
  const { rootFolders, subfolders } = projectStructure.config;
  return fs.existsSync(path.join(rootFolders.source, subfolders.serverlessFunctions));
};
