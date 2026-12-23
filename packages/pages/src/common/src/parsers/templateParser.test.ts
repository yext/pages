import { readFileSync } from "node:fs";
import { ts } from "ts-morph";
import { describe, expect, it } from "vitest";
import { extractClientTemplate } from "./templateParser.js";

const extract = (source: string) => extractClientTemplate("page.tsx", source);

describe("client template extraction", () => {
  it("keeps only the transitive dependencies of the default export", () => {
    const client = extract(`
      /** server documentation */
      const value = 5;
      const unused = 7;
      const Page = () => value;
      export default Page;
    `);
    expect(client).toContain("const value = 5");
    expect(client).toContain("const Page = () => value");
    expect(client).toContain("export default Page");
    expect(client).not.toContain("unused");
    expect(client).not.toContain("server documentation");
  });

  it("preserves used import bindings, aliases, attributes and side effects", () => {
    const client = extract(`
      import { type Props, format as render, serverOnly } from "./tools";
      import * as UI from "./components";
      import data from "./data.json" with { type: "json" };
      import "./style.css";
      export const transformProps = () => serverOnly();
      export default (props: Props) => <UI.Card title={render(data, props)} />;
    `);
    expect(client).toContain("type Props");
    expect(client).toContain("format as render");
    expect(client).toContain('import * as UI from "./components"');
    expect(client).toContain('import data from "./data.json" with { type: "json" }');
    expect(client).toContain('import "./style.css"');
    expect(client).not.toContain("serverOnly");
    expect(client).not.toContain("transformProps");
  });

  it("follows destructuring and shorthand properties through recursive helpers", () => {
    const client = extract(`
      const { label } = { label: "ready" };
      function first() { return second(); }
      function second() { return Math.random() ? { label } : first(); }
      export default () => first();
    `);
    expect(client).toContain("const { label }");
    expect(client).toContain("function first");
    expect(client).toContain("function second");
  });

  it("selects only the default binding from a shared export clause", () => {
    const client = extract(`
      import { serverOnly } from "./server";
      const Page = () => "page";
      const getPath = () => serverOnly();
      export { Page as default, getPath };
    `);
    expect(client).toContain("const Page");
    expect(client).toContain("Page as default");
    expect(client).not.toContain("getPath");
    expect(client).not.toContain("./server");
  });

  it.each(["export default interface Props {}", "export type { Props as default } from './types'"])(
    "ignores type-only defaults in %s",
    (source) => expect(extract(source)).toBe("")
  );

  const fixture = (name: string) =>
    readFileSync(`./tests/fixtures/sourceFileTemplates/${name}.tsx`, "utf8");

  it("returns an empty module for a template without a default export", () => {
    expect(extract(fixture("robots"))).toBe("");
  });

  it.each([
    ["static", "clientStatic"],
    ["state", "clientState"],
  ])("matches the %s client fixture", (template, expected) => {
    // Compare complete modules independently of whitespace from the import organizer.
    const print = (source: string) =>
      ts.createPrinter().printFile(ts.createSourceFile("page.tsx", source, ts.ScriptTarget.Latest));
    expect(print(extract(fixture(template)))).toBe(print(fixture(expected)));
  });
});
