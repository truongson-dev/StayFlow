# infrastructure/ci

Code that every CI, staging and release lane shares, plus the runner and image definitions.

```text
infrastructure/ci/
├── lib/        # Python package `lib`: the shared CI code (stdlib only, no install)
├── runner/     # Runner image, CI hosts and the frontend lane's remote worker (see runner/README.md)
├── images/     # CI build images
├── waydroid/   # Android emulator lease
└── tests/      # unittest suites of lib, runner and waydroid
```

## lib

Belongs here: code that two or more folders would otherwise write twice (Gitea API and Generic Packages client,
rc-tag and version grammar, evidence rules, workflow outputs, release-sync, release-note and ledger contracts, the
SSH transport to the CI host). Does not belong here: one lane's own decisions (its path policy, its plan, its build
steps); they stay in backend/ci, frontend/tooling/ci or infrastructure/deployment.

| Module | Holds |
|---|---|
| `versions.py` | rc-tag grammars (`RC_TAG`, `RC_TAG_ASCII`, `RC_TAG_BOUNDED`), release version and ref, staging build and versionCode |
| `http_client.py` | Authenticated urllib requests: redirect policy, size cap, timeout, Basic and `token` headers |
| `gitea.py` | Generic Packages client (`Packages`) and the registry credentials |
| `actions.py` | Read-only Gitea Actions API (`Api`) |
| `outputs.py` | The only writer of `$GITHUB_OUTPUT` |
| `evidence.py` | Rules of CI evidence records: freshness, daily versions, immutable images, SBOM, image check |
| `pin.py` | Pin of the image a staged rc ran, and its resolution for the prod seal |
| `policy.py` | Release-ref inheritance from develop, required-step check, `git ls-tree` fingerprint input |
| `release_sync.py` | Release-sync decisions of the planners and gates |
| `release_notes.py` | Store release note of a version (`distribution/release-notes/`) |
| `ledger.py` | Shape of a sealed app entry shared by the prod seal and the distribution ledger |
| `remote.py` | SSH transport to the CI host (the backend lane and the frontend runner use it) |

Every timeout, size cap and redirect rule is a parameter of the caller; the module defaults are not a contract.

### Importing

One mechanism, no `pip install`, no per-folder `sys.path` tricks other than this line (`K` = how many folders up
the repo root is):

```python
sys.path.insert(0, str(Path(__file__).resolve().parents[K] / "infrastructure/ci"))
from lib import outputs  # noqa: E402
```

Inside `lib` modules import each other relatively. Flat module names of a lane (`policy`, `plan`, `gate`,
`evidence`, `impact`) stay private to their folder; shared code is always reached as `lib.<module>`.

Dependencies point one way: lane -> `lib`. `lib` imports no lane. The only other cross-folder import is
frontend/tooling/ci/release/artifacts.py -> infrastructure/deployment/distribution (signing and store upload,
documented in `artifacts.distribution()`); distribution never imports it back.

### Workflows

A job that runs code importing `lib` must check out `/infrastructure/ci/lib/` in its sparse checkout, and a path
filter that selects a lane by its code must list `infrastructure/ci/lib/**`. The path policies
(`relevant` in backend/ci/policy.py and frontend/tooling/ci/policy.py) count `lib` as an input of both lanes.
.github/tests/test_workflow_triggers.py keeps these in sync.
