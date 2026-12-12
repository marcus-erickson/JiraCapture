# Contributing

Submit changes through [JiraCapture pull requests](https://github.com/marcus-erickson/JiraCapture/pulls).

Small focused changes are welcome. Describe how to reproduce the issue, test with a disposable Jira project, and include the Windows version and checks performed. Run `cargo fmt --check` and `cargo test --locked`. Keep credentials, customer screenshots, build outputs and local settings out of commits.

When changing dependencies, review Cargo.lock, the Windows dependency licenses and bundled native libraries. Update THIRD_PARTY_NOTICES.md and its normalized lockfile digest. Contributions are under the MIT License. Review and acceptance are not guaranteed.
