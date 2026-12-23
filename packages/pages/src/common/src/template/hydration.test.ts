// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { getHydrationTemplate, getHydrationTemplateDev } from "./hydration.js";
import type { TemplateRenderProps } from "./types.js";

const props: TemplateRenderProps = {
  __meta: { mode: "production" },
  document: {
    name: '</ScRiPt><script>throw "unexpected"</script><!--<script>',
    text: '雪 😀 & " \\ < > %MODE% \n\u2028\u2029',
    nested: [null, true, { ["__proto__"]: "own property" }],
  },
  path: "store.html",
  relativePrefixToRoot: "",
};

describe("hydration scripts", () => {
  it.each(["production", "development"])("round-trips props as inert JSON in %s", (mode) => {
    const html =
      mode === "production"
        ? getHydrationTemplate("client.js", "store.js", props)
        : getHydrationTemplateDev("client.js", "store.js", props, true);
    const { head } = new DOMParser().parseFromString(html, "text/html");
    expect(head.children).toHaveLength(2);
    const data = head.querySelector('script[type="application/json"]')!.textContent!;
    expect(data).not.toContain("<");
    if (mode === "development") expect(data).not.toContain("%MODE%");
    expect(JSON.parse(data)).toStrictEqual(props);
    const module = head.querySelector('script[type="module"]')!.textContent!;
    expect(module).not.toContain("unexpected");
    expect(module).not.toContain("decodeURIComponent");
  });

  it("keeps the development CSS import without serializing disabled hydration", () => {
    const html = getHydrationTemplateDev("client.js", "store.js", props, false);
    expect(html).toContain('from "store.js"');
    expect(html).not.toContain("client.js");
    expect(html).not.toContain("application/json");
  });
});
