import { PagesGenerator } from "./mod.ts";

self.onmessage = async ({ data }) => {
  const results = [];
  for (const input of data) {
    results.push(await PagesGenerator(input));
  }
  self.postMessage(results);
};
