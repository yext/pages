import path from "path";
import { FunctionModule, FunctionType } from "../types.js";
import { validateFunctionModule } from "./validateFunctionModule.js";
import { PluginEvent } from "../../ci/ci.js";
import { ProjectStructure } from "../../project/structure.js";
import { FunctionMetadataParser } from "./functionMetadataParser.js";

/**
 * A domain representation of a serverless function module. Contains all fields from an imported
 * module as well as metadata about the module used in downstream processing.
 */
export interface FunctionModuleInternal {
  /** The filepath to the serverless function file. */
  filePath: path.ParsedPath;
  /** The exported config function. */
  config: FunctionConfigInternal;
  /** The exported function. */
  default?: FunctionType;
  /** The slugs to host the function at. */
  slug: {
    /** The slug defined by the user. Example: api/user/[id]/profile */
    original: string;
    /** Used for the production build. Example: api/user/{{id}}/profile */
    production: string;
    /** Used for the dev server. Example: api/user/:id/profile */
    dev: string;
  };
}

/**
 * The exported `config` function's definition.
 */
export interface FunctionConfigInternal {
  /** The given name of the serverless function. */
  name: string;
  /** The http event. */
  event: PluginEvent;
  /** The default export's name. */
  functionName: string;
}

/** Deployment metadata comes entirely from the path, including the trigger and route. */
export const getFunctionMetadata = (
  filePath: path.ParsedPath,
  projectStructure: ProjectStructure
): FunctionModuleInternal => {
  const { name, slug, functionType } = new FunctionMetadataParser(
    path.format(filePath),
    projectStructure
  ).functionMetadata;
  return {
    config: {
      name,
      functionName: "default",
      event: convertToPluginEvent(functionType),
    },
    filePath,
    slug,
  };
};

export const convertFunctionModuleToFunctionModuleInternal = (
  functionFilepath: path.ParsedPath,
  functionModule: FunctionModule,
  projectStructure: ProjectStructure
): FunctionModuleInternal => {
  const metadata = getFunctionMetadata(functionFilepath, projectStructure);
  validateFunctionModule(functionFilepath.dir, functionModule);
  return { ...metadata, default: functionModule.default };
};

export const convertToPluginEvent = (event: string): PluginEvent => {
  switch (event) {
    case "http":
      return "API";
    case "onUrlChange":
      return "ON_URL_CHANGE";
    default:
      throw new Error(`No matching PluginEvent found for: ${event}`);
  }
};
