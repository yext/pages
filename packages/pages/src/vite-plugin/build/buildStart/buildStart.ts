import path, { parse } from "node:path";
import { glob } from "glob";
import logger from "../../log.js";
import fs from "fs";
import { fileURLToPath } from "url";
import type { Rolldown } from "vite";
import { ProjectStructure } from "../../../common/src/project/structure.js";
import { Path } from "../../../common/src/project/path.js";
import { convertToPosixPath } from "../../../common/src/template/paths.js";
import { getGlobalClientServerRenderTemplates } from "../../../common/src/template/internal/getTemplateFilepaths.js";
import { readdir } from "fs/promises";
import { getClientTemplateId } from "../../../common/src/template/client.js";

export function startServerBuild(
  context: Rolldown.PluginContext,
  projectStructure: ProjectStructure
) {
  console.log(yextBanner);
  clean(new Path(projectStructure.config.rootFolders.dist).getAbsolutePath());
  copyPluginFiles(context);
  injectRenderer(context, projectStructure);
}

const clean = (yextDir: string) => {
  const finisher = logger.timedLog({
    startLog: "Cleaning build artifacts",
  });
  try {
    fs.rmSync(yextDir, { recursive: true, force: true });
    finisher.succeed("Finished cleaning");
  } catch (error) {
    finisher.fail("Failed to clean build artifacts");
    throw error;
  }
};

const copyPluginFiles = (context: Rolldown.PluginContext) => {
  const finisher = logger.timedLog({
    startLog: "Copying Yext plugin files",
  });

  const currentPath = fileURLToPath(import.meta.url);
  const pathToPluginsDir = path.resolve(currentPath, path.join("..", "..", "..", "..", "plugin"));

  // We must use path.resolve to reconcile filepaths on Windows as glob returns filepaths with forward slashes by default.
  const pluginFiles = glob
    .sync(convertToPosixPath(`${pathToPluginsDir}/*.ts`))
    .map((f) => path.resolve(f));

  if (pluginFiles.length == 0) {
    finisher.fail("Failed to copy Yext plugin files");
    return;
  }

  pluginFiles.forEach((filepath) => {
    const filename = path.posix.join("plugin", path.basename(filepath));
    context.emitFile({
      type: "asset",
      fileName: filename,
      source: fs.readFileSync(filepath).toString(),
    });
  });

  finisher.succeed("Successfully copied Yext plugin files");
};

// Injects the renderer module which is needed for all sites built with yss as an entrypoint chunk.
const injectRenderer = (context: Rolldown.PluginContext, projectStructure: ProjectStructure) => {
  const finisher = logger.timedLog({
    startLog: "Injecting template renderer.",
  });

  const currentDir = fileURLToPath(new URL(".", import.meta.url));
  context.emitFile({
    type: "chunk",
    id: path.join(currentDir, "rendering", "renderer.js"),
    fileName: `${projectStructure.config.subfolders.assets}/${projectStructure.config.subfolders.renderer}/templateRenderer.js`,
  });

  finisher.succeed("Injected template renderer.");
};

const yextBanner = `
                  :=*#%@@@@@%#+-:
             :=#@@%*+==-----=+*#%@%*-.
          :*@%*-.                 :=*@%+.
       .=%@+:                         -#@#=
      +@@=                              .+@%-
    -@%-                                   +@#
   =@#.       :-       =:    :=+==:         :%@:
  =@*         +@#-   :%@=  =@%+==*@@:        .@%.
  @@.          :@@* +@%   :@%   *@@=          :@%
 #@-             =@@@+    +@- =%@*.:+:         *@-
=@#               =@+     .@@%@=  :@%.         -@*
%@+               -@+      .*@@#%@%+.           @%
@@=                                             @@
@@+           #@+.    +@+ :%%%%@@%%%%=          @@
+@*            -%@*:+@#:       %@.             :@#
 @@.             :@@@=         %@.             +@=
 -@#            *@@=%@+        %@.             @@.
  *@-         =%@*.  +@%-      %@.            #@-
   %@-        -=       +:      ==            *@=
    *@*                                    :%@-
     -%@+.                               :*@#.
       =#@*:                           -#@#:
         :*@%+:                     -*@%=
            -+%@#*=-:.       .:-+*%@#=.
                :-+*#%@@@@@@@%#*=-.

      Built with the Yext SSG Plugin
`;

/** Scoped templates take precedence over root templates in both environments. */
export const discoverInputs = async (
  templatePaths: Path[],
  redirectPaths: Path[],
  projectStructure: ProjectStructure
) => {
  const { serverBundle, clientBundle, redirectBundle, renderBundle } =
    projectStructure.config.subfolders;
  const server: Record<string, string> = {};
  const client: Record<string, string> = {};
  const updateEntryPoints = async (dir: string, isRedirect: boolean) =>
    (await readdir(dir, { withFileTypes: true }))
      .filter((dirent) => !dirent.isDirectory())
      .map((file) => file.name)
      .filter(
        (f) =>
          f !== "_client17.tsx" &&
          f !== "_client.tsx" &&
          f !== "_server.tsx" &&
          !f.includes(".client") &&
          /\.(tsx|jsx|js|ts)$/.test(f)
      )
      .forEach((template) => {
        const { name } = parse(template);
        const key = `${isRedirect ? redirectBundle : serverBundle}/${name}`;
        if (server[key]) return;
        const templatePath = path.join(dir, template);
        server[key] = templatePath;
        if (!isRedirect) {
          client[`${clientBundle}/${name}`] = getClientTemplateId(templatePath);
        }
      });

  for (const templatePath of templatePaths) {
    await updateEntryPoints(templatePath.getAbsolutePath(), false);
  }
  for (const redirectPath of redirectPaths) {
    await updateEntryPoints(redirectPath.getAbsolutePath(), true);
  }

  const render = getGlobalClientServerRenderTemplates(templatePaths);
  server[`${renderBundle}/_server`] = render.serverRenderTemplatePath;
  client[`${renderBundle}/_client`] = render.clientRenderTemplatePath;
  return { server, client };
};
