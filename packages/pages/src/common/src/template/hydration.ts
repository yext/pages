import { HeadConfig, renderHeadConfigToString } from "./head.js";
import { convertToPosixPath } from "./paths.js";
import { TemplateRenderProps } from "./types.js";
import { FeaturesConfig } from "../feature/features.js";
import { SiteStream } from "../feature/stream.js";

const pagePropsExpression = 'JSON.parse(document.getElementById("yext-page-props").textContent)';

function getPagePropsScript(props: TemplateRenderProps, dev = false): string {
  // Script contents are raw text. Escape every "<" so data cannot close the tag
  // or enter the HTML parser's script comment state.
  let json = JSON.stringify(props).replaceAll("<", "\\u003c");
  // Vite replaces %ENV_NAME% in the entire HTML document during development.
  if (dev) json = json.replaceAll("%", "\\u0025");
  return `<script type="application/json" id="yext-page-props">${json}</script>`;
}

/**
 * Imports the custom hydration template and entrypoint template as modules and calls
 * the render function.
 *
 * Dev has a separate function than {@link getHydrationTemplate} due to how Vite messes
 * with the import.meta.url.
 *
 * Always import the template for CSS, even when hydration is disabled.
 *
 * @param clientRenderTemplatePath the path to the custom client render template
 * @param templateModulePath the path to the template module
 * @param props the {@link TemplateRenderProps}
 * @returns the HTML as a string
 */
export const getHydrationTemplateDev = (
  clientRenderTemplatePath: string,
  templateModulePath: string,
  props: TemplateRenderProps,
  hydrate: boolean
): string => {
  let hydrationTemplate = `
  import {default as Component} from "${convertToPosixPath(templateModulePath)}";
  `;

  if (hydrate) {
    hydrationTemplate += `
    import {render} from "${convertToPosixPath(clientRenderTemplatePath)}";
    render(
    {
        Page: Component,
        pageProps: ${pagePropsExpression},
    }
    );
  `;
  }

  const data = hydrate ? getPagePropsScript(props, true) : "";
  return `${data}<script type="module">${hydrationTemplate}</script>`;
};

/**
 * Imports the custom hydration template and entrypoint template as modules and calls
 * the render function.
 *
 * The component paths need to be resolved to the current domain's relative path in order
 * to support reverse proxies.
 *
 * @param clientRenderTemplatePath the path to the custom client render template
 * @param templateModulePath the path to the template module
 * @param props the {@link TemplateRenderProps}
 * @returns the HTML as a string
 */
export const getHydrationTemplate = (
  clientRenderTemplatePath: string,
  templateModulePath: string,
  props: TemplateRenderProps
): string => {
  const posixModulePath = makeAbsolute(convertToPosixPath(templateModulePath));
  const posixRenderPath = makeAbsolute(convertToPosixPath(clientRenderTemplatePath));
  return `${getPagePropsScript(props)}<script type="module">
        const componentURL = new URL("${posixModulePath}", import.meta.url)
        const component = await import(componentURL);

        const renderURL = new URL("${posixRenderPath}", import.meta.url)
        const render = await import(renderURL);

        render.render(
        {
            Page: component.default,
            pageProps: ${pagePropsExpression},
        }
        );
    </script>`;
};

const makeAbsolute = (path: string): string => {
  if (!path.startsWith("/")) {
    return "/" + path;
  }
  return path;
};

/**
 * Get the server template with injected html common to both the dev and plugin side of things.
 * For the most part, injects data into the <head> tag. It also provides validation.
 *
 * @param clientHydrationString if this is undefined then hydration is skipped
 * @param indexHtml
 * @param appLanguage
 * @param headConfig
 * @returns the server template with injected html
 */
const getCommonInjectedIndexHtml = (
  clientHydrationString: string | undefined,
  indexHtml: string,
  appLanguage: string,
  headConfig?: HeadConfig
): string => {
  // Add the language to the <html> tag if it exists
  indexHtml = indexHtml.replace("<!--app-lang-->", appLanguage);

  if (clientHydrationString) {
    indexHtml = injectIntoEndOfHead(indexHtml, clientHydrationString);
  }

  if (headConfig) {
    indexHtml = injectIntoHead(indexHtml, renderHeadConfigToString(headConfig));
  }

  return indexHtml;
};

/**
 * Use for the Vite dev server.
 *
 * @param clientHydrationString
 * @param indexHtml
 * @param appLanguage
 * @param templatesConfig
 * @param headConfig
 * @returns the server template to render in the Vite dev environment
 */
export const getIndexTemplateDev = (
  clientHydrationString: string | undefined,
  indexHtml: string,
  appLanguage: string,
  templatesConfig: FeaturesConfig,
  siteStream: SiteStream | undefined,
  headConfig?: HeadConfig
): string => {
  let commonIndex = getCommonInjectedIndexHtml(
    clientHydrationString,
    indexHtml,
    appLanguage,
    headConfig
  );
  commonIndex = injectIntoEndOfHead(
    commonIndex,
    `<script>const pageSets = ${JSON.stringify(templatesConfig, null)};const siteStream = ${JSON.stringify(siteStream, null)};</script>`
  );

  return commonIndex;
};

/**
 * Used for the Deno plugin execution context. The major difference between this function
 * and {@link getIndexTemplateDev} is that it also injects the CSS import tags which is
 * not required by Vite since those are injected automatically by the Vite dev server.
 *
 * @param clientHydrationString
 * @param serverHtml
 * @param stylesheets Styles resolved during the production build
 * @param appLanguage
 * @param headConfig
 * @returns the server template to render in the Deno plugin execution context when rendering HTML
 */
export const getServerTemplatePlugin = (
  clientHydrationString: string | undefined,
  serverHtml: string,
  stylesheets: string[],
  appLanguage: string,
  headConfig?: HeadConfig
) => {
  const html = getCommonInjectedIndexHtml(
    clientHydrationString,
    serverHtml,
    appLanguage,
    headConfig
  );
  const css = stylesheets.map((file) => `<link rel="stylesheet" href="/${file}"/>`).join("\n");
  return injectIntoHead(html, css);
};

const headTag = "<head>";

/**
 * Finds the opening <head> tag and injects the input string into it.
 * @param html
 */
const injectIntoHead = (html: string, stringToInject: string): string => {
  let openingHeadIndex = html.indexOf(headTag);

  if (openingHeadIndex === -1) {
    throw new Error("_server.tsx: No head tag is defined");
  }

  openingHeadIndex += headTag.length;

  return html.slice(0, openingHeadIndex) + stringToInject + html.slice(openingHeadIndex);
};

const closingHeadTag = "</head>";

/**
 * Finds the ending </head> tag and injects the input string into it.
 * @param html
 */
const injectIntoEndOfHead = (html: string, stringToInject: string): string => {
  const closingHeadIndex = html.indexOf(closingHeadTag);

  if (closingHeadIndex === -1) {
    throw new Error("_server.tsx: No head tag is defined");
  }

  return html.slice(0, closingHeadIndex) + stringToInject + html.slice(closingHeadIndex);
};
