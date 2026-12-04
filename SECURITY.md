# Security policy

## Reporting a vulnerability

Report vulnerabilities privately through GitHub: open the repository's **Security** tab and choose **Report a vulnerability**. Please do not open a public issue for a security problem.

Include what you can of: the affected version, the input that triggers the problem (a small synthetic project or archive is ideal; never send real credentials or customer data), what happens, and what you expected. You will get an acknowledgement, and the fix will be credited to you in the release notes unless you prefer otherwise.

## Supported versions

Security fixes are made for the latest 1.x release.

## What counts as a vulnerability

Preflight reads untrusted projects and archives, so these are in scope:

- reading or writing outside the analyzed folder or archive, including through symbolic links or archive entry names;
- executing, importing or evaluating anything from an analyzed project;
- a network request caused by an analysis, or by the web app at all;
- a secret value from a project appearing in a report, rendering, prompt, package manifest, log or annotation;
- an archive or project that makes the analysis use memory or time far beyond the configured limits;
- text from a project starting a GitHub Actions workflow command or escaping its context in the HTML report or the AI instructions;
- the deployment package including a file that the documented rules exclude.

These are not vulnerabilities, but are welcome as regular issues: a secret or problem that Preflight does not detect, a false alarm, or a wrong compatibility verdict. Preflight looks for common mistakes and does not claim to find everything.
