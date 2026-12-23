import { globSync } from "glob";
import path from "path";
import SourceFileParser, { createTsMorphProject } from "../../parsers/sourceFileParser.js";
import { getModuleName } from "./getModuleConfig.js";
import { ProjectStructure } from "../../project/structure.js";
import { ModuleClientServerRenderTemplates } from "../types.js";
import { fileURLToPath } from "url";

/** Scoped entries come first. A configured name can override a differently named file. */
export function* getModuleEntries(projectStructure: ProjectStructure) {
  const seen = new Set<string>();
  for (const root of projectStructure.getModulePaths()) {
    const files = globSync("*/*.{jsx,tsx}", {
      cwd: root.getAbsolutePath(),
      absolute: true,
      nodir: true,
    });
    for (const file of files) {
      const modulePath = path.resolve(file);
      const parser = new SourceFileParser(modulePath, createTsMorphProject());
      const moduleName = getModuleName(parser) ?? path.parse(modulePath).name;
      if (seen.has(moduleName)) continue;
      seen.add(moduleName);
      yield { moduleName, modulePath, parser };
    }
  }
}

export function getPostCssConfig(directory: string): string | undefined {
  const files = globSync("postcss.config.{js,cjs,ts,mjs}", {
    cwd: directory,
    absolute: true,
    nodir: true,
  });
  return files.length === 1 ? files[0] : undefined;
}

const globalClientRenderFilename = "_client.tsx";
const globalServerRenderFilename = "_server.tsx";

export const getGlobalClientServerRenderModules = (): ModuleClientServerRenderTemplates => {
  const clientRenderModulePath = findGlobalRenderFile(globalClientRenderFilename);
  const serverRenderModulePath = findGlobalRenderFile(globalServerRenderFilename);

  return {
    clientRenderModulePath: clientRenderModulePath,
    serverRenderModulePath: serverRenderModulePath,
  };
};

/**
 * @param defaultFilename the name of the provided file to use
 * @returns the path to the appropriate file along with a boolean denoting if the path returned is a custom render template
 */
const findGlobalRenderFile = (defaultFilename: string): string => {
  // Use the built-in default rendering templates if none defined by the user
  const __filename = fileURLToPath(import.meta.url);
  const __dirname = path.dirname(__filename);

  // Need to replace .tsx with .js since the file is compiled to the node_modules dist folder
  return path.join(__dirname, defaultFilename.split(".")[0] + ".js");
};
