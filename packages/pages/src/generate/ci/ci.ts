import path from "path";
import { Path } from "../../common/src/project/path.js";
import { ProjectStructure } from "../../common/src/project/structure.js";
import type { FunctionModuleCollection } from "../../common/src/function/internal/loader.js";
import { CiConfig } from "../../common/src/ci/ci.js";
import fs from "node:fs";
import colors from "picocolors";
import { getArtifactsConfig } from "../artifacts/createArtifactsJson.js";
import { Command } from "commander";

const handler = async ({ scope }: { scope: string }) => {
  const projectStructure = await ProjectStructure.init({ scope });

  const ciPath = new Path(
    path.join(
      projectStructure.getSitesConfigPath().path,
      projectStructure.config.sitesConfigFiles.ci
    )
  );

  updateCiConfig(ciPath.getAbsolutePath(), true, projectStructure);
};

export const ciCommand = (program: Command) => {
  program
    .command("ci")
    .description("Generates ci.json file")
    .option("--scope <string>", "The subfolder to scope from")
    .action(handler);
};

/**
 * Updates the ci.json by adding or updating the Generator plugin. Retunrs an error if the
 * file does not exist.
 *
 * @param ciConfigPath path to the ci.json file
 * @param calledViaCommand whether this function was called directly via the 'pages' command or
 * by another internal function. It guards whether the function throws or console.errors to give
 * a better UX.
 */
export const updateCiConfig = async (
  ciConfigPath: string,
  calledViaCommand: boolean,
  projectStructure: ProjectStructure,
  functions?: FunctionModuleCollection
) => {
  const ciDir = path.dirname(ciConfigPath);
  if (!fs.existsSync(ciDir)) {
    fs.mkdirSync(ciDir);
  }

  let originalCiConfigJson = {} as CiConfig;
  if (fs.existsSync(ciConfigPath)) {
    originalCiConfigJson = JSON.parse(fs.readFileSync(ciConfigPath).toString());
  } else {
    if (calledViaCommand) {
      console.error(colors.red(`${ciConfigPath} is missing`));
      return;
    } else {
      throw new Error(`${ciConfigPath} is missing`);
    }
  }

  const updatedCiConfigJson = await getUpdatedCiConfig(
    originalCiConfigJson,
    projectStructure,
    functions
  );
  if (updatedCiConfigJson) {
    fs.writeFileSync(ciConfigPath, JSON.stringify(updatedCiConfigJson, null, "  "));
  }
};

/** Keep legacy CI settings and feature paths while sharing the same deployment rules. */
export const getUpdatedCiConfig = async (
  ciConfig: CiConfig,
  projectStructure: ProjectStructure,
  functions?: FunctionModuleCollection
): Promise<CiConfig> => {
  const { artifactStructure } = await getArtifactsConfig(projectStructure, functions);
  return {
    ...ciConfig,
    artifactStructure: { ...ciConfig.artifactStructure, ...artifactStructure },
  };
};
