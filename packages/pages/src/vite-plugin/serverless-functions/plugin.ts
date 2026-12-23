import { build, type Rolldown } from "vite";
import { ProjectStructure } from "../../common/src/project/structure.js";
import path from "node:path";
import { createStandaloneBuildConfig } from "../standaloneBuild.js";
import { getFunctionFilepaths } from "../../common/src/function/internal/getFunctionFilepaths.js";
import {
  indexFunctions,
  type FunctionModuleCollection,
} from "../../common/src/function/internal/loader.js";
import { getFunctionMetadata } from "../../common/src/function/internal/types.js";

export const buildServerlessFunctions = async (
  projectStructure: ProjectStructure,
  external: Rolldown.ExternalOption | undefined
): Promise<FunctionModuleCollection> => {
  const { rootFolders, subfolders } = projectStructure.config;
  const files = getFunctionFilepaths(path.join(rootFolders.source, subfolders.serverlessFunctions));
  const functions = indexFunctions(
    files.map((file) => getFunctionMetadata(file, projectStructure))
  );

  for (const [name, { filePath }] of functions) {
    const filepath = path.format(filePath);
    const config = createStandaloneBuildConfig(
      projectStructure,
      subfolders.serverlessFunctions,
      `serverless function ${name}`,
      {
        build: {
          minify: false,
          lib: {
            entry: { [name]: filepath },
            formats: ["es"],
          },
          rolldownOptions: {
            external,
            output: {
              // lib.fileName always ends in .js.
              entryFileNames: `[name]/mod.ts`,
            },
          },
        },
        plugins: [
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
      }
    );

    await build(config);
  }
  return functions;
};
