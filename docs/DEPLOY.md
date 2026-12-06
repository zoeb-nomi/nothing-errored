# Deploying Nothing Errored

The built site is `web/dist/`. It is static files: no server code, no database, no API.

## Build
```
cd web
npm ci
npm run build -- --release      # fails if REPO_URL or SITE_URL is still a placeholder
```
`npm run build` without `--release` also works and keeps the placeholders; use it for previews only.

## Set two values first
Both live in one file, `web/src/config.ts`:
- `REPO_URL`: the public repository address. It feeds the About section and the link to `PREREGISTRATION.md` on the open audit screen. While it is a `{{placeholder}}` the page names the file without a link.
- `SITE_URL`: the public address of the site. It feeds the Open Graph and Twitter card tags (absolute image address) and the address printed on the result card.

## Where to host
Use a host that can set response headers: Cloudflare Pages or Netlify. Both read `web/public/_headers`, which the build copies into `dist/`. That file carries the Content-Security-Policy (including `frame-ancestors`, which a meta tag cannot carry), `X-Frame-Options`, `nosniff`, `Referrer-Policy`, a closed `Permissions-Policy`, cross-origin isolation headers and the `application/wasm` type.

GitHub Pages cannot set response headers. The page still works there, and the meta tag in `index.html` still applies the same policy except `frame-ancestors`, but nothing then stops another site from framing the page, and the worker is not covered by a header policy. Prefer a host that reads `_headers`.

The site works under any path (`base` is `./`), so a project path or a subfolder is fine.

## Check the headers after deploy
```
curl -sI https://YOUR-SITE/ | grep -iE 'content-security-policy|x-frame-options|x-content-type-options|referrer-policy|permissions-policy|cross-origin'
```
The first command should print the policy with `frame-ancestors 'none'`. If it prints nothing, the host is not reading `_headers`. To check the wasm type, request the `.wasm` file listed under `dist/assets/` the same way: it should answer `content-type: application/wasm`.

## Third-party notices
`THIRD_PARTY_NOTICES.md` at the repository root is generated (`npm run notices` in `web/`) and the build ships a copy at `/THIRD_PARTY_NOTICES.txt`, linked from About. A test fails if the file is out of date.
