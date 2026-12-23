import { describe, expect, it, vi } from "vitest";
import { Project } from "ts-morph";
import SourceFileParser from "../../parsers/sourceFileParser.js";
import { getModuleComponentName, getModuleName } from "./getModuleConfig.js";

function parse(code: string) {
  const project = new Project({ useInMemoryFileSystem: true });
  const sourceFile = project.createSourceFile("widget.tsx", code);
  return new SourceFileParser(sourceFile.getFilePath(), project);
}

describe("widget metadata", () => {
  it("reads the container and component names without resolving types for a scaffolded widget", () => {
    const parser = parse(`
      import type { Module, ModuleConfig, ModuleProps } from "@yext/pages";
      const templateData: ModuleProps = { document: {} };
      export const config: ModuleConfig = { name: "store-search" };
      const StoreSearch: Module = () => <div />;
      export default StoreSearch;
    `);
    const resolveType = vi.spyOn(parser, "getVariableDeclarationByType");

    expect(getModuleName(parser)).toBe("store-search");
    expect(getModuleComponentName(parser)).toBe("StoreSearch");
    expect(resolveType).not.toHaveBeenCalled();
  });

  it("mounts the annotated variable even if another component is the default export", () => {
    const parser = parse(`
      const Widget: Module = () => <div />;
      export default function Other() { return <span />; }
    `);

    expect(getModuleName(parser)).toBeUndefined();
    expect(getModuleComponentName(parser)).toBe("Widget");
  });

  it("preserves an earlier inferred Module when a later one has an explicit annotation", () => {
    const parser = parse(`
      type Module = () => string;
      declare function createWidget(): Module;
      const First = createWidget();
      const Second: Module = () => "second";
    `);

    expect(getModuleComponentName(parser)).toBe("First");
  });

  it("falls back to type resolution for a qualified Module", () => {
    const parser = parse(`
      namespace Pages { export type Module = () => string; }
      const Widget: Pages.Module = () => "widget";
    `);

    expect(getModuleComponentName(parser)).toBe("Widget");
  });

  it("rejects a file without a Module declaration", () => {
    const parser = parse("export default function Other() { return <div />; }");

    expect(() => getModuleComponentName(parser)).toThrow(
      /Type Module cannot be found in .*widget\.tsx/
    );
  });
});
