# Integrating Preflight into a hosting service

This page is for hosting providers and platforms that want to use Preflight in their own product: to help customers choose a plan, to check an upload before it is deployed, or to explain why a project will not run on a plan. The engine is under the Apache License 2.0 and has no service behind it, so every integration below runs on infrastructure you control.

## 1. Describe your plans as profiles

Write one [hosting profile](hosting-profiles.md) per plan. This is the step that makes results specific to your service, and it is plain data you can generate from your own catalog.

- State only what is true and current. Leave out what you do not know; Preflight reports it as unknown instead of guessing.
- Keep prices, promotions and marketing text out of profiles. Put internal identifiers under `x-` keys, for example `"x-plan-code": "S1"`.
- Validate every profile in your build with `validateProfile()` or `preflight profiles validate`, against the version of Preflight you ship.
- Regenerate profiles when a plan changes. A profile that claims a PHP version you no longer offer produces wrong answers.

## 2. Choose where the analysis runs

### In the customer's browser

Use `@nijefila/preflight/browser` with a worker, as `apps/web` does. Files never leave the customer's device, which is the strongest privacy position and costs you nothing to run. Use `recommendedLimits()` so phones are not asked to do more than they can. The result is advice: you cannot trust a report produced on a device you do not control.

### On your servers, for files the customer uploads anyway

Use `openZipArchive` with a `RandomAccessReader` over the stored upload, or `openPath` on a scratch copy. Run each analysis in a separate process or worker with a time limit and a memory limit, keep the default limits or lower them, and pass an `AbortSignal`. Preflight never executes project code, but it does parse untrusted input, so isolate it the way you would isolate any parser of customer files.

### In the customer's CI

Point customers to the GitHub Action and publish your plans' profiles at stable URLs or in a repository they can check out. The action reads a profile file from the workspace; it does not download anything.

## 3. Show results honestly

- Show the verdict together with its reasons and the checks that decided it. "Not compatible" without a reason is not useful to anyone.
- Keep the certainty visible. "Likely" and "possible" requirements and heuristic findings should look different from confirmed ones.
- Show unknowns as questions to answer, not as failures.
- Show `report.limitations`. Preflight does not build or run projects, and a clean report is not a guarantee.
- Use `code` and `params` of each explanation if you want your own wording, and `localizeReport` for English or Serbian.
- Do not imply that a recommendation from the advisor or a category recommendation is a sizing guarantee. Preflight never estimates memory, CPU or traffic capacity.

## 4. Accepting deployment packages

The web app and the CLI can produce a ZIP and a manifest with SHA-256 hashes for static sites. If you accept such packages:

- Validate the archive again on your side, with the same safety checks you apply to any upload. The manifest describes what the customer's copy of Preflight did; it is not a proof.
- Compare the archive hash and per-file hashes with the manifest when you want to detect changes in transit.
- Apply your own rules for what may be published. Preflight leaves out environment files, credentials and files with detected secrets, but it cannot know your policies.

## 5. Privacy

- Do not send project files, reports or prompts to analytics. Reports contain file paths and environment variable names that can be sensitive even without values.
- If you store reports, store them like source code: access-controlled and deleted when no longer needed.
- Secret values never appear in reports, but a masked prefix does (for example `sk_live_****`), which tells a reader what kind of credential leaked. Treat a report with secret findings as sensitive.

## 6. Embedding the web app

`apps/web` builds to static files that work from any path. You can host them under your own domain, link to them with `?lang=sr` or `?lang=en` to set the language, and keep the content security policy in `index.html`: it is what lets you tell customers that nothing is uploaded. If you change the app, keep the Apache License 2.0 notices and say that your version is modified.

## Versioning

Preflight follows semantic versioning. The report and profile formats carry their own `schemaVersion`; additive changes keep it, incompatible changes raise it. Pin the version you integrate, run your profiles and a few of your customers' typical project shapes through its tests, and update deliberately.
