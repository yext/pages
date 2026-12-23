import { Project, ts } from "ts-morph";

/** Extract the default export without loading the site's dependency graph or ambient types. */
export function extractClientTemplate(filename: string, source: string): string {
  const project = new Project({
    useInMemoryFileSystem: true,
    skipLoadingLibFiles: true,
    compilerOptions: {
      allowJs: true,
      noLib: true,
      noResolve: true,
      types: [],
      jsx: ts.JsxEmit.ReactJSX,
    },
  });
  const file = project.createSourceFile(filename, source);
  const entry = file.getDefaultExportSymbol()?.compilerSymbol.declarations?.[0];
  if (!entry || ts.isInterfaceDeclaration(entry) || ts.isTypeAliasDeclaration(entry)) return "";
  if (ts.isExportSpecifier(entry) && (entry.isTypeOnly || entry.parent.parent.isTypeOnly))
    return "";

  const required = collectDependencies(
    file.compilerNode,
    entry,
    project.getTypeChecker().compilerObject
  );
  const statements = file.compilerNode.statements.map((statement) =>
    clientStatement(statement, entry, required)
  );

  // Prune unused bindings in one pass, keeping side-effect imports such as CSS.
  file.replaceWithText(statements.filter(Boolean).join("\n"));
  return file.organizeImports().getFullText();
}

function collectDependencies(file: ts.SourceFile, entry: ts.Declaration, checker: ts.TypeChecker) {
  const required = new Set<ts.Node>();

  function include(declaration: ts.Node) {
    // Destructured bindings depend on the initializer of the enclosing declaration.
    while (ts.isBindingElement(declaration)) declaration = declaration.parent.parent;
    const statement = ts.isVariableDeclaration(declaration)
      ? declaration.parent.parent
      : declaration;
    if (statement.parent === file) required.add(declaration);
  }

  function visit(node: ts.Node) {
    if (ts.isIdentifier(node)) {
      // In { value }, the property and the local binding have different symbols.
      const symbol = ts.isShorthandPropertyAssignment(node.parent)
        ? checker.getShorthandAssignmentValueSymbol(node.parent)
        : checker.getSymbolAtLocation(node);
      symbol?.declarations?.forEach(include);
    }
    ts.forEachChild(node, visit);
  }

  if (ts.isExportSpecifier(entry)) {
    checker.getExportSpecifierLocalTargetSymbol(entry)?.declarations?.forEach(include);
  } else {
    include(entry);
  }

  // Iterating the growing set visits each reachable declaration once, including cycles.
  for (const declaration of required) ts.forEachChild(declaration, visit);
  return required;
}

/** Keep initialization order and exclude siblings that belong only to the server. */
function clientStatement(statement: ts.Statement, entry: ts.Declaration, required: Set<ts.Node>) {
  if (ts.isImportDeclaration(statement) || required.has(statement)) return statement.getText();

  if (ts.isVariableStatement(statement)) {
    const list = statement.declarationList;
    const kept = list.declarations.filter((d) => required.has(d));
    if (!kept.length) return;
    if (kept.length === list.declarations.length) return statement.getText();
    return print(
      ts.factory.updateVariableStatement(
        statement,
        statement.modifiers,
        ts.factory.updateVariableDeclarationList(list, kept)
      )
    );
  }

  if (
    ts.isExportDeclaration(statement) &&
    ts.isExportSpecifier(entry) &&
    statement === entry.parent.parent
  ) {
    return print(
      ts.factory.updateExportDeclaration(
        statement,
        statement.modifiers,
        false,
        ts.factory.updateNamedExports(entry.parent, [entry]),
        statement.moduleSpecifier,
        statement.attributes
      )
    );
  }

  function print(node: ts.Statement) {
    return ts.createPrinter().printNode(ts.EmitHint.Unspecified, node, statement.getSourceFile());
  }
}
