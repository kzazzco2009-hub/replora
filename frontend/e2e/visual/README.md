# Visual regression baselines (T11.6)

```
pnpm e2e:visual                          # compare with the committed baselines
pnpm e2e:visual --update-snapshots       # rewrite them after an intended UI change
pnpm e2e:visual --update-snapshots -g home   # only the matching screens
```

Not part of `pnpm test:e2e`. Ports 3000 and 8000 must be free.

**The baselines are made by the "Visual baselines" workflow** (`.github/workflows/visual.yml`, GitHub's `ubuntu-latest`, production build). Fonts and anti-aliasing differ on other systems, so compare and update only there. It runs by hand, and on a PR that changes this folder or the workflow. When a screen changed, the job fails and its `baselines` artifact holds the new images:

```
gh run download <run id> -n baselines -D frontend/e2e/visual/baselines
```

Look at every changed image before committing it. Baselines live in `baselines/linux/`; another platform has none and writes its own, which are not to be committed.

## What is covered

Screens come from `../support/screens.ts`, full page.

| Screens                                                                     | Combinations                          | Images each |
| --------------------------------------------------------------------------- | ------------------------------------- | ----------- |
| Key: sign-in, home, new-run-describe, run-review, run-progress, run-results | 390, 820, 1440 × light, dark × en, ar | 12          |
| All others                                                                  | 390, 1440 × light × en, ar            | 4           |

Cut to stay near 150 images: the tablet width and the dark theme for the secondary screens. The full matrix is 12 per screen (about 300 images, 19 MB). Dark-theme and tablet layout are still compared on the key screens, and `pnpm e2e:shots` still shoots everything.

## What keeps them stable

- Browser timezone UTC and a fixed clock.
- API timestamps are rewritten in the browser to fixed instants, and the files list is sorted by name (`stable.ts`).
- Ids and plan hashes (everything in the mono font) are masked. This also hides the fixed step ids on run progress.
- Animations off; fonts are awaited.
- The wizard screens run last, because they upload more files.
- Tolerance: 0.1 % of pixels.

A new screen has no baseline, so its first run fails and writes one; check it and commit it.
