import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ProjectStructure } from "../../common/src/project/structure.js";
import { getArtifactsConfig } from "../../generate/artifacts/createArtifactsJson.js";
import { buildServerlessFunctions } from "./plugin.js";

describe("buildServerlessFunctions", () => {
  const cwd = process.cwd();
  const project = new ProjectStructure();
  let site: string;

  beforeEach(() => {
    site = fs.mkdtempSync(path.join(os.tmpdir(), "pages-functions-"));
    process.chdir(site);
  });

  afterEach(() => {
    process.chdir(cwd);
    fs.rmSync(site, { recursive: true, force: true });
  });

  it("uses the build result even when no functions were found", async () => {
    const functions = await buildServerlessFunctions(project, undefined);
    fs.mkdirSync("src/functions/http", { recursive: true });
    fs.writeFileSync("src/functions/http/late.ts", "export const named = 1;");
    const { artifactStructure } = await getArtifactsConfig(project, functions);
    expect(artifactStructure.plugins).toHaveLength(1);
    // Standalone generation still loads and validates the current sources.
    await expect(getArtifactsConfig(project)).rejects.toThrow("is missing a default export");
  });

  it("rejects an entry without a default export before publishing it", async () => {
    fs.mkdirSync("src/functions/http", { recursive: true });
    fs.writeFileSync("src/functions/http/broken.ts", "export const named = () => {};");
    await expect(buildServerlessFunctions(project, undefined)).rejects.toThrow(
      "broken.ts is missing a default export"
    );
  });

  it("preserves re-exported defaults, dynamic routes and URL change events", async () => {
    fs.mkdirSync("src/functions/http/users", { recursive: true });
    fs.mkdirSync("src/functions/onUrlChange");
    fs.writeFileSync("src/handler.ts", "export const handler = () => {};");
    fs.writeFileSync(
      "src/functions/http/users/[id].tsx",
      'export { handler as default } from "../../../handler";'
    );
    fs.writeFileSync("src/functions/onUrlChange/change.jsx", "export default () => {};");
    const functions = await buildServerlessFunctions(project, undefined);
    const { artifactStructure } = await getArtifactsConfig(project, functions);
    expect(artifactStructure.plugins).toContainEqual(
      expect.objectContaining({
        event: "API",
        apiPath: path.join("users", "{{id}}"),
        functionName: "default",
      })
    );
    const change = artifactStructure.plugins?.find((plugin) => plugin.event === "ON_URL_CHANGE");
    expect(change).toMatchObject({ functionName: "default" });
    expect(change?.apiPath).toBeUndefined();
    for (const name of functions.keys()) {
      expect(fs.existsSync(path.join("dist/functions", name, "mod.ts"))).toBe(true);
    }
  });
});
