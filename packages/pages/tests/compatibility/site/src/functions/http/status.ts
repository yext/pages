import { basename } from "node:path";

// A production build must never evaluate the function in Node to discover its metadata.
if (!("Deno" in globalThis)) {
  throw new Error("The status function must only be loaded in Deno");
}

export default async function status() {
  const { message } = await import("../../message");
  return { statusCode: 200, body: Buffer.from(basename(message)).toString("base64"), headers: {} };
}
