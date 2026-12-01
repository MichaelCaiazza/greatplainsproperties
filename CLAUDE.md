# Great Plains Properties: working rules

- **Every push to `main` bumps the version.** Before committing a change you'll push, run
  `npm run bump -- "One sentence on what changed."` (patch by default; `minor` or `major` before the sentence for
  bigger releases) and include the result in the same commit. Cloudflare deploys every push to `main`.
- Conventions, design rules and the data model are in `PROJECT-DOCUMENTATION/`. Deployment is in `SETUP.md`.
- Run `npm test` before pushing.
