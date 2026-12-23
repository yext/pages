import { describe, it, expect } from "vitest";
import path from "node:path";
import createTestSourceFile from "../../../util/createTestSourceFile.js";
import SourceFileParser from "./sourceFileParser.js";

describe("getVariableDeclarationByType", () => {
  it("correctly gets a string variable", () => {
    const parser = createParser(`const foo: string = "foo";`);
    const variableDeclaration = parser.getVariableDeclarationByType("string");
    expect(variableDeclaration).toBeDefined();
    expect(variableDeclaration?.getType().getText()).toEqual("string");
    expect(variableDeclaration?.getName()).toEqual("foo");
  });

  it("correctly gets a Module variable", () => {
    const parser = createParser(`const foo: Module = () => {return <div/>;}`);
    const variableDeclaration = parser.getVariableDeclarationByType("Module");
    expect(variableDeclaration).toBeDefined();
    expect(variableDeclaration?.getName()).toEqual("foo");
  });
});

describe("getVariablePropertyByName", () => {
  it("correctly gets a config's name", () => {
    const parser = createParser(`export const config = { name: "foo" }`);
    const variableDeclaration = parser.getVariablePropertyByName("config", "name");
    expect(variableDeclaration).toEqual(`"foo"`);
  });
});

describe("removeUnusedImports", () => {
  it("correctly removes unused imports", () => {
    const parser = createParser(`import * as React from "react";`);
    parser.removeUnusedImports();
    expect(parser.getAllText()).toEqual("");
  });

  it("doesn't remove used imports", () => {
    const parser = createParser(
      `import { ModuleConfig } from "@yext/pages/*";
      export const config: ModuleConfig = {
        name: "foo"
      }`
    );
    parser.removeUnusedImports();
    expect(
      parser.getAllText().includes(`import { ModuleConfig } from "@yext/pages/*";`)
    ).toBeTruthy();
  });
});

describe("ensureNamedImport", () => {
  it("correctly adds a new named import and module", () => {
    const parser = createParser("");
    parser.ensureNamedImport("@testModule", "testFunction");
    expect(parser.getAllText()).toContain('import { testFunction } from "@testModule";');
  });

  it("correctly adds a second named import to an existing module", () => {
    const parser = createParser('import { testFunction } from "@testModule";');
    parser.ensureNamedImport("@testModule", "testFunction2");
    expect(parser.getAllText()).toContain(
      'import { testFunction, testFunction2 } from "@testModule";'
    );
  });
});

function createParser(sourceCode: string) {
  const filepath = path.resolve(__dirname, "test.tsx");
  const { project } = createTestSourceFile(sourceCode, filepath);
  return new SourceFileParser(filepath, project);
}
