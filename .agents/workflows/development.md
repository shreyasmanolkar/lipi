# Development and verification

1. Inspect the worktree and read the relevant PRD sections. Identify the acceptance scenarios and any unresolved engineering gate that affects the change.
2. Implement the smallest end-to-end slice within scope. Use synthetic fixtures and keep expected behavior explicit. Update affected contracts and document runnable commands when introducing a component.
3. Run the focused checks for the changed behavior and review the diff, including untracked files. For a documentation-only change, check local links and run `git diff --check`. For the plugin scaffold, run `pnpm install --frozen-lockfile`, `pnpm run typecheck`, `pnpm run test:unit`, `pnpm run test:cm6`, and `pnpm run build`. See the [synthetic vault smoke check](../../README.md#contributing) for host verification.
4. Record commands, results, and any missing evidence in the handoff. For a lasting decision, update its note with links to the implementation and verification.

## Typing changes

- Map checks to the [PRD acceptance suite](../../docs/Obsidian_Phonetic_Transliteration_PRD.md#64-acceptance-and-validation-suite).
- Use unit checks for ranking, fallback, and token boundaries. Exercise editor transactions and history with real CodeMirror 6 once the integration exists.
- Use a disposable Obsidian vault with synthetic Markdown for host-specific checks. Record host version, editor mode, Vim setting, and the exact scenario when relevant.
- Verify mobile keyboard and IME behavior on real devices. Verify offline first use with networking blocked and verify zero plugin-originated requests in default configurations with networking available.
