import path from "node:path";
import { convertFunctionModuleToFunctionModuleInternal, FunctionModuleInternal } from "./types.js";
import { getFunctionFilepaths } from "./getFunctionFilepaths.js";
import { ProjectStructure } from "../../project/structure.js";
import { loadModules } from "../../loader/vite.js";

/**
 * Loads all functions in the project.
 *
 * @param functionPaths the function filepaths to load as modules
 * @param transpile set to true if the functions need to be transpiled (such as when they are in tsx format)
 * @returns Promise<{@link FunctionModuleCollection}>
 */
export const loadFunctionModules = async (
  functionPaths: path.ParsedPath[],
  transpile: boolean,
  projectStructure: ProjectStructure
): Promise<FunctionModuleCollection> => {
  if (!functionPaths.length) return new Map();

  const importedModules = await loadModules(
    functionPaths.map((file) => path.format(file)),
    transpile,
    projectStructure
  );
  return indexFunctions(
    importedModules.map(({ path: filepath, module }) =>
      convertFunctionModuleToFunctionModuleInternal(path.parse(filepath), module, projectStructure)
    )
  );
};

export const indexFunctions = (modules: FunctionModuleInternal[]): FunctionModuleCollection => {
  const functions: FunctionModuleCollection = new Map();
  for (const module of modules) {
    const { name } = module.config;
    if (functions.has(name)) {
      throw new Error(
        `Functions must have unique feature names. Found multiple modules with "${name}"`
      );
    }
    functions.set(name, module);
  }
  return functions;
};

/**
 * A FunctionModuleCollection maps function name to internal function modules
 */
export type FunctionModuleCollection = Map<string, FunctionModuleInternal>;

/**
 * Loads all functions by finding all files under the provided root and then creating
 * FunctionModules for each
 * @param root the directory to check for functions
 * @return Promise<FunctionModuleCollection>
 */
export const loadFunctions = async (root: string, projectStructure: ProjectStructure) => {
  const functionFilepaths = getFunctionFilepaths(root);
  return await loadFunctionModules(functionFilepaths, true, projectStructure);
};
