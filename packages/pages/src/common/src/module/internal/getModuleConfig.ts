import { Node } from "ts-morph";
import type SourceFileParser from "../../parsers/sourceFileParser.js";

/** The configured widget name, used for the bundle filename and container ID. */
export const getModuleName = (parser: SourceFileParser): string | undefined =>
  parser.getVariablePropertyByName("config", "name")?.replace(/['"`]/g, "");

/** Find the component mounted by the production UMD wrapper. */
export const getModuleComponentName = (parser: SourceFileParser): string => {
  // Skip literal data such as config and templateData. An earlier call or identifier
  // could itself have type Module, so preserve the type checker's selection in that case.
  const firstCandidate = parser.getSourceFile().getVariableDeclaration((declaration) => {
    const value = declaration.getInitializer();
    return !Node.isObjectLiteralExpression(value) && !Node.isLiteralExpression(value);
  });
  if (firstCandidate?.getTypeNode()?.getText() === "Module") {
    return firstCandidate.getName();
  }
  return parser.getVariableDeclarationByType("Module").getName();
};
