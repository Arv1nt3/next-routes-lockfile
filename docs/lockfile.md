# Reading and maintaining next-routes.lock

`update` writes `next-routes.lock` in the app folder. The CLI uses the current directory unless you set `--dir`.

```
# next-routes-lockfile format 1
/ static
/account dynamic
/api/health static
/blog/[slug] static paths=2
/dashboard ppr
/docs/[...parts] dynamic
/feed.xml isr revalidate=3600
/products/[id] isr revalidate=60 paths=3
```

Each row describes a route that Next.js exposes in its build outputs or manifests. Identical route data and wildcard choices produce identical sorted UTF-8 bytes. `update` leaves equivalent line endings, leading byte order marks, trailing spaces or tabs and extra empty lines at the end untouched.

A space separates fields. Whitespace, controls, invisible format characters and `%` in a route name are percent-encoded. For example, `/my page` becomes `/my%20page` and `/50%` becomes `/50%25`. Text reports use the same spelling. JSON gives the decoded name.

### Editing or merging a lockfile

- Keep the header and use one line per route. `check` reports malformed lines, including comments. `update` can replace malformed content from the build. It identifies the first unreadable line and drops comments.
- Neither command overwrites a recognized newer format, invalid UTF-8 or text containing a NUL. Upgrade the tool for a newer format. For encoding errors, save a copy as UTF-8 without NUL characters.
- For a Git conflict, merge the application code first. Run `npx next-routes-lockfile update`. It recovers readable `paths=*` choices from either current side of complete conflicts, including nested ones, and skips the common ancestors in `diff3` and `zdiff3`.
- If a row with a separate `paths=*` field is unreadable or the markers leave its origin unclear, the file stays untouched. This can happen even with balanced markers after successive merges. Fix the rows, resolve the markers by hand and run `update` again.
- Some development builds used the same format number with literal percent sequences. A name such as `/a%20b` is ambiguous in those files. If you used one of those builds, compare names with your app and regenerate the baseline. Verify every wildcard before committing.

### Reading a row

| Mode               | Meaning                                                                                        |
| ------------------ | ---------------------------------------------------------------------------------------------- |
| `static`           | Rendered at build time and served as it is.                                                    |
| `isr revalidate=N` | A prerendered response becomes eligible for revalidation after `N` seconds.                    |
| `ppr`              | Partially prerendered. The build supplies a shell and the request renders the remaining parts. |
| `dynamic`          | Rendered on every request.                                                                     |

A `ppr` shell can also have a time, as in `ppr revalidate=60`. The interval describes the build's cache policy. It promises no refresh deadline. Requests, cache state and on-demand invalidations such as `revalidatePath` affect what users receive.

For routes with dynamic segments, `paths=N` counts complete paths generated at build time. For example, `/en/news/[slug]` is only a partial shell for `/[lang]/news/[slug]`. Each rendered locale counts separately. `paths=0` means that the build lists no complete paths for a counted route. A dynamic route has no count. A Pages Router page with dynamic segments and no data function can use one static HTML file for every path and has no count either.

When numeric revalidation times differ, the row shows only the shortest and longest, such as `revalidate=60..3600`. Paths without a numeric time do not contribute to this range. Changing an intermediate value, swapping one path for another, or changing the mix of cached paths can pass if the mode, endpoints and count stay the same.

For a route with a path count that changes with CMS content, you can replace the number with a star.

```
/blog/[slug] static paths=*
```

The star accepts changes to the count while the mode and interval are still checked. `update` keeps the star only while that same route still has a count. If the route disappears, changes name or loses its count, the star disappears too. Check the diff and add it again if you need it later.

## Route values

A `Route` has a `route` name and a `mode`. Use a well-formed string beginning with `/`. Use `undefined` for absent fields, a nonnegative safe integer or `"*"` for `paths`, and ordered, finite nonnegative numbers for `revalidate.min` and `revalidate.max`.

ISR needs an interval. PPR can have one. Static and dynamic rows cannot have one. Dynamic rows cannot have a count. Write seconds as JavaScript formats the number, including for fractions. Use the shortest spelling produced by `String(seconds)`. The parser rejects other spellings such as `1.0` and numbers that would silently round to a different value.

## Which routes appear

- The recorder looks for pages, handlers, metadata routes such as `sitemap.xml` and Pages Router API routes in the build data.
- The lockfile omits assets, the files of `public`, the proxy (formerly middleware) and framework error routes.
- App Router's `/_not-found` and `/_global-error` and Pages Router's `/404`, `/500` and `/_error` stay out even if you supply your own pages.
- A configured `basePath` is omitted. Configured locales share one row. The count can include paths from several locales.
- `dynamicParams`, Pages Router's `fallback`, redirects, rewrites, headers, the route runtime and the size of the shell are outside the format.

## Differences from the build table

The CLI reads build data directly. Some entries in the `next build` table are rounded, omitted or combined. Some visible rows describe internal files. The following cases illustrate how to interpret the lockfile.

- A page that the table marks `○` with a time in its Revalidate column is `isr`, because it is rendered again.
- The table rounds a revalidation time, so `revalidate=91` and `revalidate=92` can look the same there, and it may show one time for a route whose paths have several. The lockfile has the exact seconds of the build, so two builds with the same table can give different lines.
- The recorder can see metadata routes that the table omits. For example, an App Router favicon can appear as `/favicon.ico` in the lockfile.
- When `generateStaticParams` of a route with dynamic segments also gives the name of a static page beside it, such as `listed` for `app/items/[id]/page.js` beside `app/items/listed/page.js`, the table lists that page among the paths of the route. Next.js serves the static page there, so the lockfile gives it a line of its own and does not count it in `paths=N` of the route.
- If a generated value spells its own parameter, such as `[id]` for `/guides/[id]`, a table entry alone does not count towards `paths=N`. The recorder looks for an explicit prerender record for that path.
- A page of the Pages Router whose path starts with `/_next/data/` has no line. The table lists it, but Next.js serves no page at that path, which its client router uses for the data of other pages.
- A route whose name ends in white space keeps it, as `/tail%20`. The table prints the name without the space, while the manifests of the build keep it.
- Next.js can expose a metadata route below a dynamic segment with a dash in place of its parameter. One example is `/shop/-/icon.png` for `app/shop/[id]/icon.png`.
- With Cache Components, a route with dynamic segments whose only prerendered shell is empty is `dynamic`. The table marks it `◐`, but the build has nothing of it to serve, so every request renders all of it.
- With custom `pageExtensions`, Turbopack can list a metadata route that a file generates under the name of that file. For example, `app/robots.pg.js` can give `/robots.pg`, where webpack gives `/robots.txt`. The table leaves the route out. The lockfile has the name that the build reports, so such an app has other lines with each bundler.

Framework upgrades can change rendering. Examples observed when moving from Next.js 16.2 to 16.3 include the following.

- A `sitemap.js` in a folder below a dynamic segment can change names. Next.js 16.2 lists it by its folder, so `/shop/[id]/sitemap.xml dynamic` becomes `/shop/-/sitemap.xml static`.
- In an app with Cache Components, an image that a file such as `opengraph-image.js` generates can change mode from `dynamic` to `static`.

Build with the same Next.js version, bundler and content inputs as CI. Review differences after upgrades before recording them. A successful check alone cannot establish that a URL is reachable or which response a server returns when routes collide.

## Diagnosing a change

With [Cache Components](https://nextjs.org/docs/app/api-reference/config/next-config-js/cacheComponents), reading request data inside a Suspense boundary can change a static page into a partially prerendered page. An unguarded read can break the build. Route segment options such as `dynamic` and `revalidate` are incompatible with that configuration. Only successful builds can supply a new baseline.

With Cache Components, inspect Suspense boundaries. Without them, `export const dynamic = "error"` can catch unexpected dynamic behavior in the App Router. For Pages Router pages, check how the page fetches its data. A guard on a page or layout can prevent unwanted rendering on request. The lockfile also detects the reverse change, additions, deletions and changes in counts or revalidation.

Without Cache Components, a route whose `generateStaticParams` returns an empty list can remain `static paths=0` after a layout starts using request data. No concrete page was rendered to reveal the difference. With Cache Components, an empty list can fail the build.

## File replacement

`update` prepares a sibling file, preserves permission bits where supported, renames it over the destination and checks the result. It follows file symlinks whose targets have valid UTF-8 names. It refuses to overwrite a file with multiple hard links or to change its owner or group. ACLs, extended attributes and other metadata may change.

Some filesystems, including Yarn Plug'n'Play, can return paths only as text. In that case the CLI rejects ambiguous names such as those containing U+FFFD and checks that a resolved path identifies the original file. A missing symlink target can be created only when the link names a file in its own directory without traversing other directories. For a target elsewhere, verify the link and create the intended file before running `npx next-routes-lockfile update`.

The CLI checks for content changes during the build and before replacement. It cannot detect a symlink redirected to a file with identical bytes. These checks do not lock the directory. Avoid concurrent writers and run in a trusted filesystem. A change after the last check can still race a rename.

Store the app and its lockfile in a directory you trust. If an update fails after replacement, inspect `git diff -- next-routes.lock` and verify the file's permissions before retrying.
