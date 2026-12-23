import { basename } from "node:path";

export default async function status() {
  const { message } = await import("../../message");
  return { statusCode: 200, body: Buffer.from(basename(message)).toString("base64"), headers: {} };
}
