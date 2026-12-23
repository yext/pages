import { globSync } from "glob";
import fs from "node:fs";
import path from "node:path";
import postcss from "postcss";

/** Only a selector scopes base styles. An @media or @layer alone does not. */
export function findUnwrappedTailwindBase(source: string): string | undefined {
  for (const file of globSync("**/*.css", { cwd: source, nodir: true })) {
    const filepath = path.join(source, file);
    try {
      const css = fs.readFileSync(filepath, "utf8");
      if (!css.includes("@tailwind")) continue;

      let unwrapped = false;
      postcss.parse(css, { from: filepath, map: false }).walkAtRules("tailwind", (rule) => {
        if (rule.params !== "base") return;
        let parent = rule.parent;
        while (parent?.type === "atrule") parent = parent.parent;
        if (parent?.type === "rule") return;
        unwrapped = true;
        return false;
      });
      if (unwrapped) return filepath;
    } catch {
      // This check is advisory. Leave CSS errors to the site's build pipeline.
    }
  }
}
