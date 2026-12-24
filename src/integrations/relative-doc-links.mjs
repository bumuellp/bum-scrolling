import { existsSync } from "node:fs";
import { relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const DOCS_DIR = fileURLToPath(new URL("../content/docs/", import.meta.url));
const RELATIVE_DOC_LINK =
  /^(?![a-z][a-z\d+.-]*:|[/#?])([^?#]+\.mdx?)([?#].*)?$/i;

/**
 * Rewrites relative links between docs (`../tools/git-cheatsheet.md#usage`) to
 * their site URL (`/bum-scrolling/tools/git-cheatsheet/#usage`), so they work
 * both on GitHub and on the published site. Astro leaves them untouched.
 *
 * Links to missing files fail the build. Assumes routes follow file names, i.e.
 * no page sets `slug` in its frontmatter.
 */
export default function relativeDocLinks() {
  return {
    name: "relative-doc-links",
    hooks: {
      "astro:config:setup": ({ config }) => {
        const { processor } = config.markdown;
        if (processor?.name !== "satteri") {
          throw new Error(
            "relative-doc-links only supports Astro's default Markdown processor (satteri)",
          );
        }
        processor.options.mdastPlugins.push(createPlugin(config.base));
      },
    },
  };
}

function createPlugin(base) {
  const root = `${base.replace(/\/+$/, "")}/`;

  function rewrite(node, ctx) {
    const [, path, suffix = ""] = node.url.match(RELATIVE_DOC_LINK) ?? [];
    if (!path || !ctx.fileURL) return;

    const source = relative(DOCS_DIR, fileURLToPath(ctx.fileURL));
    if (source.startsWith("..")) return;

    const file = fileURLToPath(new URL(path, ctx.fileURL));
    const target = relative(DOCS_DIR, file);
    if (target.startsWith("..") || !existsSync(file)) {
      throw new Error(`Broken link in ${source}: "${node.url}" is not a page`);
    }

    const slug = target
      .split(sep)
      .join("/")
      .replace(/\.mdx?$/i, "")
      .replace(/(^|\/)index$/, "");
    ctx.setProperty(node, "url", `${root}${slug && `${slug}/`}${suffix}`);
  }

  return { name: "relative-doc-links", link: rewrite, definition: rewrite };
}
