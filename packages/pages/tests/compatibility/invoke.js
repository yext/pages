// Reuse one worker across documents, then shut it down explicitly. React 19's
// server renderer can leave a MessageChannel open after rendering completes.
const worker = new Worker(new URL("./worker.js", import.meta.url), { type: "module" });
worker.onmessage = ({ data }) => {
  console.log(JSON.stringify(data));
  worker.terminate();
};
worker.postMessage(JSON.parse(Deno.args[0]));
