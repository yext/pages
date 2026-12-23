import type { TemplateProps } from "@yext/pages";

export const config = { streamId: "closed-stores" };
export const getSources = ({ document }: TemplateProps) => [
  { source: document.slug, status: 301 },
  { source: document.alias, status: 302 },
];
export const getDestination = () => "index.html";
