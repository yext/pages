import { PagesGenerator } from "./mod.ts";

// Keep the rendered React tree constant while varying the data sent to the browser.
const stores = Array.from({ length: 220 }, (_, i) => ({
  name: `Store ${i}`,
  slug: `stores/${i}`,
  description: `A neighborhood store serving customers in area ${i}.`,
  services: ["Oil change", "Tires", "Wheel alignment"],
  address: { line1: "123 Main St", city: "Cambridge", region: "MA" },
}));

const bytes = (text) => new TextEncoder().encode(text).length;
for (const [label, count] of [
  ["small", 8],
  ["large", 220],
]) {
  const inputs = Array.from({ length: 10 }, (_, i) => ({
    streamOutput: { __: { name: "store" }, name: `Location ${i}`, related: stores.slice(0, count) },
  }));
  const { content } = await PagesGenerator(inputs[0]);
  console.log(
    `${label} · ${bytes(JSON.stringify(inputs[0]))} input bytes · ${bytes(content)} HTML bytes`
  );

  let i = 0;
  const render = async () => PagesGenerator(inputs[i++ % inputs.length]);
  Deno.bench(`${label} / render`, render);
  Deno.bench(`${label} / render + serialize result`, async () => {
    JSON.stringify(await render());
  });
}
