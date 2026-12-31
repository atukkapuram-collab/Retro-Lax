# Retro Lax

Browser lacrosse game (TypeScript, Vite). `npm test` runs the tests, `npm run build` type-checks and builds.

## Publishing

- Merging to `main` publishes the game: `.github/workflows/deploy.yml` tests, builds and pushes to `gh-pages`, which GitHub Pages serves at https://atukkapuram-collab.github.io/Retro-Lax/
- The owner wants every merge to `main` published unless they explicitly say not to. To hold one back, put `[skip pages]` in the merge commit message. The next normal merge publishes everything on `main`, including what was held back.
- Don't push builds to `gh-pages` by hand: it can clash with the workflow. If a run fails, find out why, fix it, and tell the owner.
- After merging, check that both the "Deploy to GitHub Pages" run and the "pages build and deployment" run that follows it succeeded before saying the site is updated. There is no second run when the build itself did not change (docs or tests only).
