# BigBasket dependency guard

The BigBasket lockfile retains Apify 3.7.2 and Crawlee 3.18.2. Their pinned Cheerio 1.0.0-rc.12 uses selectors that expect DomUtils.isTag. Exact security overrides for css-what 8.1.0, domutils 4.1.2, minimatch 11.0.22, and parse5 8.1.1 install newer official packages. axios 1.23.0, ws 8.23.4, semver 7.8.6 and http-cache-semantics 4.3.0 close additional findings in this Actor's own tree.

Run npm ci with lifecycle scripts enabled. The checked-in postinstall verifies the expected parser versions, resolution paths and installed-byte hashes before exposing only DomHandler 6.0.1's existing isTag predicate through DomUtils. This compatibility combination is project-maintained, not endorsed by the upstream packages. Unexpected or altered packages fail closed. The image build checks the resulting export again after pruning development dependencies. Do not copy node_modules into the image or remove the checks to pass a build.

The synthetic SDK parser tests exercise the actual loaded Crawlee HTML, CSS selector, DOM, XML, glob and utility APIs. Use npm test and npm audit --omit=dev before each release. Reject unsupported future versions instead of force-fixing; remove the bridge once a tested upstream release resolves the dependency requirements without it. A registry audit only covers known advisories.

No live retailer access is part of this process. See the retailer authorization release hold in README.md.
