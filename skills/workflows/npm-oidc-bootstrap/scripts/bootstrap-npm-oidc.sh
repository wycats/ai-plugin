#!/usr/bin/env bash
set -euo pipefail

# Reusable bootstrap script for npm OIDC Trusted Publishing with pnpm.
#
# Usage:
#   bootstrap-npm-oidc <package-name> <owner/repo> [options]
#   bootstrap-npm-oidc --verify <version> <package-name>
#
# What it does:
#   1. Uses Proto's toolchain (pnpm + npm >= 11.15.0) with an isolated temp .npmrc
#      pointing directly at https://registry.npmjs.org/ (never mutates ~/.npmrc,
#      ignores project .npmrc / corporate Artifactory mirrors, revokes session on exit).
#   2. If <package-name> does not exist on npmjs.org yet, runs `pnpm login` and
#      publishes a minimal `0.0.0-bootstrap` placeholder via `pnpm publish` under
#      dist-tag `bootstrap` (keeping `latest` and `beta` clean for CI provenance builds).
#   3. Registers the GitHub Actions OIDC Trusted Publisher with `--allow-publish`
#      via `npm trust github` (pnpm does not implement `trust`), sharing the same
#      ephemeral session.
#   4. Prints `npm trust list` and reminds you to trigger CI publish immediately
#      (newly created Trusted Publishers expire after 48 hours if unused).

export PATH="$HOME/.proto/shims:$HOME/.proto/bin:$PATH"

REGISTRY="https://registry.npmjs.org/"
WORKFLOW="publish.yml"
ENVIRONMENT=""
LICENSE="Apache-2.0"
BOOTSTRAP_VERSION="0.0.0-bootstrap"
BOOTSTRAP_TAG="bootstrap"
ENSURE_LABELS=0
DRY_RUN=0
VERIFY_VERSION=""

usage() {
  cat <<'EOF'
Usage:
  bootstrap-npm-oidc <package-name> <owner/repo> [options]
  bootstrap-npm-oidc --verify <version> <package-name>

Arguments:
  <package-name>             npm package name (e.g. @design-axioms/instruments)
  <owner/repo>               GitHub repository (e.g. design-axioms/axiomatic-instruments)

Options:
  --workflow <file>          GitHub Actions workflow filename (default: publish.yml)
  --environment <name>       Optional GitHub Actions environment name
  --license <spdx>           Placeholder package license (default: Apache-2.0)
  --bootstrap-version <ver>  Placeholder version (default: 0.0.0-bootstrap)
  --bootstrap-tag <tag>      Placeholder dist-tag (default: bootstrap)
  --ensure-labels            Ensure all 6 release-plan labels (breaking, enhancement, bug,
                             documentation, internal, ignore) exist on GitHub
  --verify <version>         Skip bootstrap; wait for <package-name>@<version> tarball HTTP 200
                             and verify OIDC provenance attestations on registry.npmjs.org
  --dry-run                  Simulate publish and trust registration without writing to npm
  -h, --help                 Show this help message
EOF
}

POSITIONAL=()
while [[ $# -gt 0 ]]; do
  case "$1" in
    --workflow)
      WORKFLOW="${2:?--workflow requires a filename}"
      shift 2
      ;;
    --environment|--env)
      ENVIRONMENT="${2:?--environment requires a value}"
      shift 2
      ;;
    --license)
      LICENSE="${2:?--license requires an SPDX identifier}"
      shift 2
      ;;
    --bootstrap-version)
      BOOTSTRAP_VERSION="${2:?--bootstrap-version requires a version}"
      shift 2
      ;;
    --bootstrap-tag)
      BOOTSTRAP_TAG="${2:?--bootstrap-tag requires a dist-tag}"
      shift 2
      ;;
    --ensure-labels)
      ENSURE_LABELS=1
      shift
      ;;
    --verify)
      VERIFY_VERSION="${2:?--verify requires a version}"
      shift 2
      ;;
    --dry-run)
      DRY_RUN=1
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    -*)
      echo "ERROR: Unknown option: $1" >&2
      usage >&2
      exit 2
      ;;
    *)
      POSITIONAL+=("$1")
      shift
      ;;
  esac
done

require_cmd() {
  if ! command -v "$1" >/dev/null 2>&1; then
    echo "ERROR: Required command '$1' not found on PATH." >&2
    exit 1
  fi
}

require_cmd pnpm
require_cmd node

tmp_dir="$(mktemp -d)"
tmp_npmrc="${tmp_dir}/.npmrc"
printf 'registry=%s\n' "${REGISTRY}" > "${tmp_npmrc}"
chmod 600 "${tmp_npmrc}"

export npm_config_userconfig="${tmp_npmrc}"
export npm_config_globalconfig="/dev/null"
export npm_config_registry="${REGISTRY}"

pin_package_scope() {
  local pkg="$1"
  if [[ "${pkg}" == @*/* ]]; then
    local scope="${pkg%%/*}"
    printf '%s:registry=%s\n' "${scope}" "${REGISTRY}" >> "${tmp_npmrc}"
  fi
}

logged_in=0
cleanup() {
  if [[ "${logged_in}" -eq 1 ]]; then
    (cd "${tmp_dir}" && pnpm logout) >/dev/null 2>&1 || true
  fi
  rm -rf "${tmp_dir}"
}
trap cleanup EXIT

if [[ -n "${VERIFY_VERSION}" ]]; then
  if [[ "${#POSITIONAL[@]}" -lt 1 ]]; then
    echo "ERROR: --verify requires <package-name>." >&2
    usage >&2
    exit 2
  fi
  PKG_NAME="${POSITIONAL[0]}"
  pin_package_scope "${PKG_NAME}"

  echo "==> Waiting for ${PKG_NAME}@${VERIFY_VERSION} on ${REGISTRY}..."
  node --input-type=module - "${PKG_NAME}" "${VERIFY_VERSION}" "${REGISTRY}" <<'EOF'
const [pkgName, expectedVersion, registry] = process.argv.slice(2);
const base = registry.replace(/\/+$/, "");
const encodedPkg = pkgName.replace("/", "%2f");
const pkgUrl = `${base}/${encodedPkg}`;
const metaUrl = `${pkgUrl}/${encodeURIComponent(expectedVersion)}`;
const expectedPurl = `pkg:npm/${pkgName.replace(/^@/, "%40")}@${expectedVersion}`;
const maxAttempts = Number.parseInt(process.env.BOOTSTRAP_NPM_OIDC_VERIFY_ATTEMPTS ?? "40", 10) || 40;
const delayMs = Number.parseInt(process.env.BOOTSTRAP_NPM_OIDC_VERIFY_DELAY_MS ?? "15000", 10) || 15000;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function isOldPublishWithoutPropagationGrace() {
  try {
    const res = await fetch(pkgUrl, { headers: { "Cache-Control": "no-cache" } });
    if (!res.ok) return false;
    const doc = await res.json();
    const publishedAt = doc?.time?.[expectedVersion];
    if (typeof publishedAt !== "string") return false;
    const ageMs = Date.now() - Date.parse(publishedAt);
    return Number.isFinite(ageMs) && ageMs > 15 * 60 * 1000;
  } catch {
    return false;
  }
}

let lastReason = "version metadata not yet reachable";
let verifiedResult = null;
let checkedPublishAge = false;
let isOldPublish = false;

for (let attempt = 1; attempt <= maxAttempts; attempt++) {
  try {
    const res = await fetch(metaUrl, { headers: { "Cache-Control": "no-cache" } });
    if (!res.ok) {
      lastReason = `metadata HTTP ${res.status}`;
    } else {
      const meta = await res.json();
      const tarball = meta?.dist?.tarball;
      const integrity = meta?.dist?.integrity;
      if (meta?.version !== expectedVersion || typeof tarball !== "string" || !tarball) {
        lastReason = "version metadata missing dist.tarball";
      } else {
        const head = await fetch(tarball, {
          method: "HEAD",
          headers: { "Cache-Control": "no-cache" },
        });
        if (!head.ok) {
          lastReason = `tarball HEAD HTTP ${head.status}`;
        } else {
          const attestations = meta?.dist?.attestations;
          const predicateType = attestations?.provenance?.predicateType;
          const attestationsUrl = attestations?.url;
          if (predicateType !== "https://slsa.dev/provenance/v1" || typeof attestationsUrl !== "string") {
            lastReason = `missing SLSA v1 provenance metadata (got ${JSON.stringify(attestations ?? null)})`;
            if (!checkedPublishAge) {
              checkedPublishAge = true;
              isOldPublish = await isOldPublishWithoutPropagationGrace();
            }
            if (isOldPublish) {
              console.error(`    Tarball live (HTTP ${head.status}) on attempt ${attempt}: ${tarball}`);
              console.error(`ERROR: ${lastReason} for ${pkgName}@${expectedVersion}.`);
              process.exit(1);
            }
          } else {
            const attRes = await fetch(attestationsUrl, { headers: { "Cache-Control": "no-cache" } });
            if (!attRes.ok) {
              lastReason = `attestations endpoint HTTP ${attRes.status}`;
            } else {
              const attBody = await attRes.json();
              const slsaEntry = Array.isArray(attBody?.attestations)
                ? attBody.attestations.find((entry) => entry?.predicateType === "https://slsa.dev/provenance/v1")
                : null;
              const envelope = slsaEntry?.bundle?.dsseEnvelope;
              const hasMaterial = Boolean(slsaEntry?.bundle?.verificationMaterial);
              const hasSig = Array.isArray(envelope?.signatures) && envelope.signatures.length > 0;
              if (!slsaEntry || typeof envelope?.payload !== "string" || !hasSig || !hasMaterial) {
                lastReason = "SLSA v1 attestation bundle missing DSSE envelope, signature, or verificationMaterial";
              } else if (typeof integrity !== "string" || !integrity.startsWith("sha512-")) {
                lastReason = `unsupported or missing dist.integrity (${JSON.stringify(integrity ?? null)})`;
              } else {
                const expectedSha512 = Buffer.from(integrity.slice("sha512-".length), "base64").toString("hex");
                const statement = JSON.parse(Buffer.from(envelope.payload, "base64").toString("utf8"));
                const subjectMatches =
                  statement?.predicateType === "https://slsa.dev/provenance/v1" &&
                  Array.isArray(statement?.subject) &&
                  statement.subject.some(
                    (subj) => subj?.name === expectedPurl && subj?.digest?.sha512 === expectedSha512,
                  );
                if (!subjectMatches) {
                  lastReason = `SLSA v1 attestation subject did not match ${expectedPurl} (${expectedSha512.slice(0, 16)}...)`;
                } else {
                  verifiedResult = {
                    attempt,
                    headStatus: head.status,
                    tarball,
                    predicateType,
                    attestationsUrl,
                    expectedPurl,
                  };
                  break;
                }
              }
            }
          }
        }
      }
    }
  } catch (err) {
    lastReason = err instanceof Error ? err.message : String(err);
  }

  if (attempt < maxAttempts) {
    console.log(
      `    Waiting for npm registry/CDN & provenance propagation (attempt ${attempt}/${maxAttempts}: ${lastReason})...`,
    );
    await sleep(delayMs);
  }
}

if (!verifiedResult) {
  console.error(`ERROR: Failed to verify ${pkgName}@${expectedVersion} after ${maxAttempts} attempts: ${lastReason}.`);
  process.exit(1);
}

console.log(`    Tarball live (HTTP ${verifiedResult.headStatus}) on attempt ${verifiedResult.attempt}: ${verifiedResult.tarball}`);
console.log(`    SLSA v1 attestation present & subject digest matched dist.integrity (${verifiedResult.expectedPurl})`);
console.log(`    Attestations URL: ${verifiedResult.attestationsUrl}`);
console.log("    Note: Run 'npm audit signatures' inside a consuming project for full cryptographic Sigstore signature verification.");
EOF
  echo "==> Package metadata:"
  (cd "${tmp_dir}" && pnpm view "${PKG_NAME}@${VERIFY_VERSION}" version dist-tags dist.tarball dist.attestations)
  exit 0
fi

if [[ "${#POSITIONAL[@]}" -ne 2 ]]; then
  echo "ERROR: Expected <package-name> and <owner/repo>." >&2
  usage >&2
  exit 2
fi

PKG_NAME="${POSITIONAL[0]}"
GH_REPO="${POSITIONAL[1]}"
pin_package_scope "${PKG_NAME}"

if [[ "${GH_REPO}" != */* ]]; then
  echo "ERROR: <owner/repo> must be in 'owner/repo' format (got '${GH_REPO}')." >&2
  exit 2
fi

if [[ "${WORKFLOW}" != *.yml && "${WORKFLOW}" != *.yaml ]]; then
  echo "ERROR: --workflow must end in .yml or .yaml (got '${WORKFLOW}')." >&2
  exit 2
fi

require_cmd npm

# `npm trust` requires npm >= 11.15.0 (pnpm does not implement `trust`; invoking
# `pnpm trust` falls through to macOS p11-kit `/usr/bin/trust`).
npm_ver="$(npm --version)"
if ! node -e '
  const [maj, min, pat] = process.argv[1].split(".").map((n) => Number.parseInt(n, 10) || 0);
  const ok = maj > 11 || (maj === 11 && min >= 15);
  process.exit(ok ? 0 : 1);
' "${npm_ver}"; then
  echo "ERROR: npm >= 11.15.0 is required for 'npm trust github' (found npm ${npm_ver})." >&2
  echo "       Ensure Proto Node 24+ is installed and on PATH." >&2
  exit 1
fi

echo "==> Toolchain: pnpm $(pnpm --version), node $(node --version), npm ${npm_ver}"
echo "==> Target:    ${PKG_NAME} <- ${GH_REPO} (.github/workflows/${WORKFLOW})"
echo "==> Registry:  ${REGISTRY} (isolated temp .npmrc; ~/.npmrc untouched)"

if [[ "${ENSURE_LABELS}" -eq 1 ]]; then
  require_cmd gh
  echo "==> Ensuring release-plan labels on ${GH_REPO}..."
  label_specs=(
    "breaking|d73a4a|Breaking change to consider in the release plan"
    "enhancement|a2eeef|New feature or request"
    "bug|d73a4a|Something isn't working"
    "documentation|0075ca|Improvements or additions to documentation"
    "internal|fef2c0|Internal change not affecting public API"
    "ignore|c5def5|Exclude from release-plan changelog and version bumps"
  )
  if [[ "${DRY_RUN}" -eq 1 ]]; then
    echo "    [dry-run] Would ensure labels: breaking, enhancement, bug, documentation, internal, ignore on ${GH_REPO}."
  else
    for spec in "${label_specs[@]}"; do
      IFS='|' read -r lname lcolor ldesc <<< "${spec}"
      gh label create "${lname}" -R "${GH_REPO}" \
        --description "${ldesc}" \
        --color "${lcolor}" --force
    done
  fi
fi

ensure_login() {
  if [[ "${logged_in}" -eq 1 ]]; then
    return
  fi
  echo "==> Logging into ${REGISTRY} via pnpm (ephemeral token, auto-revoked on exit)..."
  (cd "${tmp_dir}" && pnpm login)
  logged_in=1
  whoami="$(cd "${tmp_dir}" && pnpm whoami)"
  echo "    Authenticated as: ${whoami}"
}

echo "==> Checking whether ${PKG_NAME} exists on ${REGISTRY}..."
pkg_status="$(node --input-type=module - "${PKG_NAME}" "${REGISTRY}" <<'EOF'
const [pkgName, registry] = process.argv.slice(2);
const base = registry.replace(/\/+$/, "");
const encodedPkg = pkgName.replace("/", "%2f");
const url = `${base}/${encodedPkg}`;
try {
  const res = await fetch(url, { headers: { Accept: "application/vnd.npm.install-v1+json" } });
  if (res.status === 200) {
    console.log("exists");
  } else if (res.status === 404) {
    console.log("absent");
  } else {
    console.error(`ERROR: Unexpected HTTP ${res.status} checking ${url}. Aborting rather than assuming package absence.`);
    process.exit(1);
  }
} catch (err) {
  const msg = err instanceof Error ? err.message : String(err);
  console.error(`ERROR: Network failure checking ${url}: ${msg}. Aborting rather than assuming package absence.`);
  process.exit(1);
}
EOF
)"

pkg_exists=0
if [[ "${pkg_status}" == "exists" ]]; then
  pkg_exists=1
  echo "    Package ${PKG_NAME} already exists on ${REGISTRY}; skipping ${BOOTSTRAP_VERSION} publish."
else
  echo "    Package ${PKG_NAME} does not exist yet (confirmed HTTP 404)."
  if [[ "${DRY_RUN}" -eq 0 ]]; then
    ensure_login
  fi

  stage_dir="${tmp_dir}/pkg"
  mkdir -p "${stage_dir}"
  node -e '
    const fs = require("node:fs");
    const [pkgName, version, license, ghRepo, outFile] = process.argv.slice(1);
    const pkg = {
      name: pkgName,
      version,
      description: `Bootstrap placeholder for npm OIDC Trusted Publishing (${ghRepo}).`,
      license,
      repository: {
        type: "git",
        url: `git+https://github.com/${ghRepo}.git`,
      },
      publishConfig: {
        access: "public",
      },
    };
    fs.writeFileSync(outFile, JSON.stringify(pkg, null, 2) + "\n");
  ' "${PKG_NAME}" "${BOOTSTRAP_VERSION}" "${LICENSE}" "${GH_REPO}" "${stage_dir}/package.json"

  printf '# %s\n\nBootstrap placeholder for npm OIDC Trusted Publishing. Real releases are published from GitHub Actions (`%s`, `.github/workflows/%s`) with Sigstore provenance.\n' \
    "${PKG_NAME}" "${GH_REPO}" "${WORKFLOW}" > "${stage_dir}/README.md"

  publish_args=(publish --no-git-checks --access public --tag "${BOOTSTRAP_TAG}")
  if [[ "${DRY_RUN}" -eq 1 ]]; then
    publish_args+=(--dry-run)
  fi

  echo "==> Publishing ${PKG_NAME}@${BOOTSTRAP_VERSION} via pnpm (dist-tag: ${BOOTSTRAP_TAG})..."
  (cd "${stage_dir}" && pnpm "${publish_args[@]}")
fi

if [[ "${DRY_RUN}" -eq 0 ]]; then
  ensure_login
fi

trust_args=(
  trust github "${PKG_NAME}"
  --repository "${GH_REPO}"
  --file "${WORKFLOW}"
  --allow-publish
  -y
)
if [[ -n "${ENVIRONMENT}" ]]; then
  trust_args+=(--environment "${ENVIRONMENT}")
fi

echo "==> Registering GitHub Actions OIDC Trusted Publisher (npm trust github --allow-publish)..."
if [[ "${DRY_RUN}" -eq 1 ]]; then
  # npm does not honor --dry-run for `npm trust`, so skip execution entirely in dry-run mode.
  echo "    [dry-run] Would run: npm ${trust_args[*]}"
else
  (cd "${tmp_dir}" && npm "${trust_args[@]}")
  echo "==> Current Trusted Publishers for ${PKG_NAME}:"
  (cd "${tmp_dir}" && npm trust list "${PKG_NAME}")
fi

ACCESS_URL="https://www.npmjs.com/package/${PKG_NAME}/access"
echo ""
echo "========================================================================"
echo "Bootstrap complete for ${PKG_NAME}."
echo "Next steps:"
echo "  1. Trigger .github/workflows/${WORKFLOW} immediately (new Trusted"
echo "     Publishers expire after 48 hours if no OIDC publish succeeds)."
echo "  2. Verify live tarball & provenance:"
echo "       bootstrap-npm-oidc --verify <version> ${PKG_NAME}"
echo "  3. Lock Publishing Access to OIDC-only (disallow tokens):"
echo "       ${ACCESS_URL}"
echo "========================================================================"
