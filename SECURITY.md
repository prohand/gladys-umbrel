# Security policy

## Supported versions

Only the latest release of the Umbrel integration receives security fixes. Update
the integration from Gladys before reporting a problem.

## Reporting a vulnerability

Please do **not** report a security problem in a public issue, pull request or
forum post.

Report it privately through GitHub: open the [Security tab](https://github.com/prohand/gladys-umbrel/security)
of this repository, then **Report a vulnerability**.

Include, when you can:

- the version of the integration and of Gladys;
- what an attacker can do, and the steps to reproduce it;
- the log lines that help (remove tokens, passwords and addresses first).

The fix ships as a new version of the integration, and the advisory is published
once users can update.

## Scope

In scope: the code of this repository and the Docker image it publishes.

The integration keeps the umbrelOS password in the Gladys configuration and sends
it only to the Umbrel address you entered, on your home network. The session it
opens lives in memory and is never written to disk nor logged. A leak of the
password or of the session (logs, files under `/data`, requests to another host)
is in scope.

Out of scope: Gladys Assistant itself (report to
[GladysAssistant/Gladys](https://github.com/GladysAssistant/Gladys/security)) and
umbrelOS (report to [getumbrel/umbrel](https://github.com/getumbrel/umbrel/security)).
