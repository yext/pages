import * as path from "path";
import type { FunctionModuleCollection } from "../../../common/src/function/internal/loader.js";
import logger from "../../log.js";
import { type BuildManifests, generateManifestFile, indexBuildManifests } from "./manifest.js";
import { ProjectStructure } from "../../../common/src/project/structure.js";
import { validateBundles } from "./bundleValidator.js";
import {
  generateFunctionMetadataFile,
  shouldGenerateFunctionMetadata,
} from "./functionMetadata.js";
import { updateCiConfig } from "../../../generate/ci/ci.js";
import { createTemplatesJsonFromModule } from "../../../generate/templates/createTemplatesJson.js";
import {
  TemplateModuleCollection,
  loadTemplateModules,
} from "../../../common/src/template/loader/loader.js";
import { logErrorAndExit } from "../../../util/logError.js";
import { isUsingConfig } from "../../../util/config.js";
import { createArtifactsJson } from "../../../generate/artifacts/createArtifactsJson.js";
import { Path } from "../../../common/src/project/path.js";
import {
  loadRedirectModules,
  RedirectModuleCollection,
} from "../../../common/src/redirect/loader/loader.js";

/** Validate and publish metadata only after both environments and standalone builds succeed. */
export async function finalizeBuild(
  projectStructure: ProjectStructure,
  manifests: BuildManifests,
  functions: FunctionModuleCollection,
  pluginFilesizeLimit: number,
  pluginTotalFilesizeLimit: number
) {
  let finisher = logger.timedLog({
    startLog: "Validating template modules",
  });
  let templateModules: TemplateModuleCollection;
  let redirectModules: RedirectModuleCollection;

  const { rootFolders } = projectStructure.config;
  const index = indexBuildManifests(manifests, projectStructure);

  try {
    const serverEntries = (entries: typeof index.templates) =>
      Object.values(entries).map(({ chunk }) => path.resolve(rootFolders.dist, chunk.file));
    templateModules = await loadTemplateModules(
      serverEntries(index.templates),
      false,
      true,
      projectStructure
    );
    redirectModules = await loadRedirectModules(
      serverEntries(index.redirects),
      false,
      true,
      projectStructure
    );

    validateBundles(projectStructure, pluginFilesizeLimit, pluginTotalFilesizeLimit);
    finisher.succeed("Validated template modules");
  } catch (e: any) {
    finisher.fail("One or more template modules failed validation");
    logErrorAndExit(e);
    return;
  }

  if (shouldGenerateFunctionMetadata(projectStructure)) {
    finisher = logger.timedLog({
      startLog: "Writing functionMetadata.json",
    });
    try {
      // root functions are validated in this process
      await generateFunctionMetadataFile(projectStructure);
      finisher.succeed("Successfully wrote functionMetadata.json");
    } catch (e: any) {
      finisher.fail("Failed to write functionMetadata.json");
      logErrorAndExit(e);
    }
  }

  const configYamlName = projectStructure.config.rootFiles.config;

  if (isUsingConfig(configYamlName, projectStructure.config.scope)) {
    finisher = logger.timedLog({ startLog: "Writing templates.json" });
    try {
      createTemplatesJsonFromModule(
        templateModules,
        redirectModules,
        projectStructure,
        "TEMPLATES"
      );
      finisher.succeed("Successfully wrote templates.json");
    } catch (e: any) {
      finisher.fail("Failed to write templates.json");
      logErrorAndExit(e);
    }
  } else {
    finisher = logger.timedLog({ startLog: "Writing features.json" });
    try {
      createTemplatesJsonFromModule(templateModules, redirectModules, projectStructure, "FEATURES");
      finisher.succeed("Successfully wrote features.json");
    } catch (e: any) {
      finisher.fail("Failed to write features.json");
      logErrorAndExit(e);
    }
  }

  finisher = logger.timedLog({ startLog: "Writing manifest.json" });
  try {
    generateManifestFile(templateModules, redirectModules, projectStructure, index);
    finisher.succeed("Successfully wrote manifest.json");
  } catch (e: any) {
    finisher.fail("Failed to write manifest.json");
    logErrorAndExit(e);
  }

  if (isUsingConfig(configYamlName, projectStructure.config.scope)) {
    finisher = logger.timedLog({ startLog: "Writing artifacts.json" });
    try {
      const artifactPath = new Path(
        path.join(
          projectStructure.getScopedDistPath().path,
          projectStructure.config.distConfigFiles.artifacts
        )
      );

      await createArtifactsJson(artifactPath.getAbsolutePath(), projectStructure, functions);

      finisher.succeed("Successfully wrote artifacts.json");
    } catch (e: any) {
      finisher.fail("Failed to update artifacts.json");
      logErrorAndExit(e);
    }
  } else {
    finisher = logger.timedLog({ startLog: "Updating ci.json" });
    try {
      const sitesConfigAbsolutePath = projectStructure.getSitesConfigPath().getAbsolutePath();

      await updateCiConfig(
        path.join(sitesConfigAbsolutePath, projectStructure.config.sitesConfigFiles.ci),
        false,
        projectStructure,
        functions
      );
      finisher.succeed("Successfully updated ci.json");
    } catch (e: any) {
      finisher.fail("Failed to update ci.json");
      logErrorAndExit(e);
    }
  }
}
