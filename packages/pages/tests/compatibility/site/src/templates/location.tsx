// @ts-expect-error The test creates this dependency in the staged site.
import { target } from "test-runtime-target";
import * as React from "react";
import type { TemplateProps, TemplateRenderProps } from "@yext/pages";
import "../style.css";

export const config = { name: "store", streamId: "stores" };

export const transformProps = async (props: TemplateProps) => ({
  ...props,
  document: { ...props.document, slug: props.document.name.toLowerCase() },
});

export const getPath = ({ document }: TemplateProps) => `stores/${document.slug}.html`;

export const getHeadConfig = ({ document }: TemplateRenderProps) => ({
  title: import.meta.env.SSR && target === "worker" ? `Visit ${document.name}` : "wrong runtime",
});

export const getRedirects = ({ document }: TemplateRenderProps) => [`old/${document.slug}`];

export const getAuthScope = ({ document }: TemplateProps) => document.scope;

const Location = ({ document, relativePrefixToRoot }: TemplateRenderProps) => {
  const [count, setCount] = React.useState(0);
  const [ready, setReady] = React.useState(false);
  React.useEffect(() => {
    if (!import.meta.env.SSR && target === "browser") setReady(true);
  }, []);
  return (
    <main data-react-version={React.version}>
      <h1>{document.name}</h1>
      <img src={`${relativePrefixToRoot}logo.svg`} alt="Store" />
      <button
        disabled={!ready}
        onClick={() => setCount(count + 1)}
      >{`${document.slug}: ${count}`}</button>
      {count > 0 && <output>{document.message}</output>}
    </main>
  );
};

export default Location;
