# Usage response fixture

`oauth-usage.json` reproduces the public response reported by an endpoint user in
[Claude-Code-Usage-Monitor issue 202](https://github.com/Maciek-roboblog/Claude-Code-Usage-Monitor/issues/202),
opened April 11, 2026. Only the response body is included; it has no credentials or
account identifiers. It preserves fractional-second reset timestamps and unrelated
model/extra-usage fields. Tests add synthetic obfuscated fields separately.

No local account or keychain was accessed to obtain this fixture.

# Limit error fixtures

`limit-errors.txt` contains the 24-hour example from the design, the error reported
in [anthropics/claude-code issue 93974](https://github.com/anthropics/claude-code/issues/93974),
and the error quoted by the affected developer in their
[Swift Forums report](https://forums.swift.org/t/fun-project-aro-a-feature-driven-programming-language-built-with-ai/83513).
Only the limit message is retained. These fixtures require no local account access.
