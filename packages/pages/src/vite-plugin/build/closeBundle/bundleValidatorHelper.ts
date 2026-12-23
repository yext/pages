import { globSync } from "glob";
import { ProjectStructure } from "../../../common/src/project/structure.js";
import { getGeneratorBundlePatterns } from "../../../common/src/artifacts/internal/bundles.js";

export const getBundlePaths = (projectStructure: ProjectStructure): string[] => {
  const { rootFolders, subfolders } = projectStructure.config;
  return globSync(getGeneratorBundlePatterns(subfolders), {
    cwd: rootFolders.dist,
    absolute: true,
    nodir: true,
  });
};

export { statSync } from "fs";
