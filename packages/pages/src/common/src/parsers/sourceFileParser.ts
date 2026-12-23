import { Project, SourceFile, SyntaxKind, VariableDeclaration } from "ts-morph";
import typescript from "typescript";

export function createTsMorphProject() {
  return new Project({
    compilerOptions: {
      jsx: typescript.JsxEmit.ReactJSX,
    },
  });
}
/**
 * Creates a SourceFileParser to use ts-morph functions.
 */
export default class SourceFileParser {
  private sourceFile: SourceFile;

  constructor(
    private filepath: string,
    project: Project
  ) {
    if (!project.getSourceFile(filepath)) {
      project.addSourceFileAtPath(filepath);
    }
    this.sourceFile = project.getSourceFileOrThrow(filepath);
  }

  getFunctions() {
    return this.sourceFile.getFunctions();
  }

  getSourceFile() {
    return this.sourceFile;
  }

  /**
   * Saves all changes made to source file.
   */
  save() {
    this.sourceFile.saveSync();
  }

  getAllText(): string {
    return this.sourceFile.getFullText();
  }

  /**
   * For example, we can do getVariablePropertyByName("config", "name")
   * and recieve the string value that the user set as name for their
   * variable named config. This only works for exported variables.
   *
   * @param name of the variable
   * @param property of the variable
   * @returns property of the variable as any
   */
  getVariablePropertyByName(name: string, property: string): any {
    const variableDeclarations = this.sourceFile.getVariableDeclarations();
    for (const declaration of variableDeclarations) {
      if (declaration.getName() === name && declaration.isExported()) {
        const initializer = declaration.getInitializer();
        const objectLiteral = initializer as any;
        const variableProperty = objectLiteral
          .getProperties()
          .find((prop: { getName: () => string }) => prop.getName() === property);
        if (variableProperty) {
          const value = variableProperty.getFirstChildByKind(SyntaxKind.StringLiteral)?.getText();
          if (value) {
            return value;
          } else {
            return variableProperty;
          }
        }
      }
    }
    return;
  }

  getVariableDeclarationByType(type: string): VariableDeclaration {
    const declaration =
      this.sourceFile.getVariableDeclaration((v) => v.getType().getText() === type) ??
      this.sourceFile.getVariableDeclaration((v) =>
        v
          .getType()
          .getText()
          .endsWith("." + type)
      );
    if (declaration === undefined) {
      throw new Error(`Type ${type} cannot be found in ${this.filepath}.`);
    }
    return declaration;
  }

  insertStatement(code: string, index = 0) {
    this.sourceFile.insertText(index, code);
    return this.getEndPos();
  }

  removeStatement(startIndex: number, endIndex: number) {
    this.sourceFile.removeText(startIndex, endIndex);
  }

  getEndPos() {
    return this.sourceFile.getEnd();
  }

  removeUnusedImports() {
    this.sourceFile.fixUnusedIdentifiers();
  }

  format() {
    this.sourceFile.formatText();
  }

  getVariableStatement(variableName: string) {
    return this.sourceFile.getVariableStatementOrThrow(variableName);
  }

  getVariableDeclaration(variableName: string) {
    return this.sourceFile.getVariableDeclarationOrThrow(variableName);
  }

  /**
   * Checks if a named import exists in the source file and adds it if it doesn't.
   */
  ensureNamedImport(moduleName: string, importName: string) {
    const imports = this.sourceFile.getImportDeclarations();

    // Check if there's already an import for the specified module
    const targetImport = imports.find((imp) => imp.getModuleSpecifierValue() === moduleName);

    if (targetImport) {
      // Check if the named import already exists
      const namedImports = targetImport.getNamedImports();
      const hasImport = namedImports.some((ni) => ni.getName() === importName);

      if (!hasImport) {
        // Add the named import if it doesn't exist
        targetImport.addNamedImport(importName);
      }
    } else {
      // Add a new import declaration if the module is not imported
      this.sourceFile.addImportDeclaration({
        moduleSpecifier: moduleName,
        namedImports: [importName],
      });
    }
  }
}
