import { ViteDevServer } from "vite";
import {
  convertModuleDefinitionToModuleInternal,
  ModuleInternal,
} from "../../../common/src/module/internal/types.js";
import { ModuleDefinition } from "../../../common/src/module/types.js";
import { loadViteModule } from "./loadViteModule.js";
import {
  getModuleEntries,
  getPostCssConfig,
} from "../../../common/src/module/internal/getModuleFilepaths.js";
import { ProjectStructure } from "../../../common/src/project/structure.js";
import path from "node:path";

export interface ModuleInfo {
  moduleName: string;
  modulePath: string;
  postCssPath: string | undefined;
}

export const loadModuleInternal = async (
  devserver: ViteDevServer,
  moduleFilePath: string
): Promise<ModuleInternal | null> => {
  const moduleDefinition = await loadViteModule<ModuleDefinition>(devserver, moduleFilePath);

  return convertModuleDefinitionToModuleInternal(moduleFilePath, moduleDefinition);
};

/** Prefer the deployed module name, with the folder name as a dev alias. */
export const getModuleInfoFromModuleName = async (
  searchName: string,
  projectStructure: ProjectStructure
): Promise<ModuleInfo | undefined> => {
  const target = searchName.toLowerCase();
  let match: Pick<ModuleInfo, "moduleName" | "modulePath"> | undefined;
  for (const { moduleName, modulePath } of getModuleEntries(projectStructure)) {
    if (moduleName.toLowerCase() === target) {
      match = { moduleName, modulePath };
      break;
    }
    if (!match && path.basename(path.dirname(modulePath)).toLowerCase() === target) {
      match = { moduleName, modulePath };
    }
  }

  if (!match) {
    console.error(`Could not find module for "${searchName}"`);
    return;
  }

  return { ...match, postCssPath: getPostCssConfig(path.dirname(match.modulePath)) };
};
