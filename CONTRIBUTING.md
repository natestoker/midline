# Contributing to Midline

Thanks for helping. Midline is alpha, so the most useful contributions right
now are bug reports with a file that reproduces the problem, and small,
focused fixes.

## License

Midline is licensed under the [Mozilla Public License 2.0](LICENSE). By
sending a pull request you agree that your contribution is licensed under the
same terms.

## How to send a change

1. Fork the repo and create a branch off `main`.
2. `npm install`, then `npm run dev` for the editor at `localhost:5173`.
3. Keep the change small and about one thing. If the scope is unclear, open an
   issue first.
4. Run `npm test` and `npm run test:e2e` (needs `npx playwright install chromium`).
   Both must pass.
5. Add an entry to `CHANGELOG.md`.
6. Open a pull request against `main` and say what you tested by hand and
   what you did not.

## House rules

- Code comments are ASCII only.
- No em dashes in any text the tool shows to authors or learners.
- Editor chrome uses the design tokens in `src/styles.css`.
  `tests/css-tokens.test.ts` fails on literal font sizes, radii and overlay
  z-indexes.
- No new runtime CDN dependencies. The build is two self-contained files.
- Never commit client or third-party course files (`.story`, `.pptx`, SCORM
  packages). Use files you made yourself for fixtures.
- A change to Save as Storyline is not done until a person has opened the
  result in Storyline. Say in the pull request whether that happened.
