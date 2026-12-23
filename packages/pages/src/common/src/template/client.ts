import { readFileSync } from "node:fs";
import path from "node:path";
import { extractClientTemplate } from "../parsers/templateParser.js";
import { convertToPosixPath } from "./paths.js";

export const clientTemplateQuery = "?yext-client";

/** Identifies the client module while preserving the template's import directory and extension. */
export const getClientTemplateId = (templatePath: string): string =>
  convertToPosixPath(path.resolve(templatePath)) + clientTemplateQuery;

/** Extracts client-side code without writing a hydration template to disk. */
export const generateClientTemplate = (templatePath: string): string =>
  extractClientTemplate(path.basename(templatePath), readFileSync(templatePath, "utf8"));
