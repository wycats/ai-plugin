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
const metaUrl = `${base}/${encodedPkg}/${encodeURIComponent(expectedVersion)}`;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let liveMeta = null;
for (let attempt = 1; attempt <= 40; attempt++) {
  const res = await fetch(metaUrl, { headers: { "Cache-Control": "no-cache" } });
  if (res.ok) {
    const meta = await res.json();
    const tarball = meta?.dist?.tarball;
    if (meta?.version === expectedVersion && typeof tarball === "string" && tarball.length > 0) {
      const head = await fetch(tarball, {
        method: "HEAD",
        headers: { "Cache-Control": "no-cache" },
      });
      if (head.ok) {
        console.log(`    Tarball live (HTTP ${head.status}) on attempt ${attempt}: ${tarball}`);
        liveMeta = meta;
        break;
      }
    }
  }
  console.log(`    Waiting for npm registry/CDN propagation (attempt ${attempt}/40)...`);
  await sleep(15_000);
}

if (!liveMeta) {
  console.error(`ERROR: Timed out waiting for ${pkgName}@${expectedVersion} tarball to return HTTP 200.`);
  process.exit(1);
}

const attestations = liveMeta.dist?.attestations;
const predicateType = attestations?.provenance?.predicateType;
const attestationsUrl = attestations?.url;
if (predicateType !== "https://slsa.dev/provenance/v1" || typeof attestationsUrl !== "string") {
  console.error(
    `ERROR: Missing SLSA v1 provenance attestation for ${pkgName}@${expectedVersion} (got ${JSON.stringify(attestations ?? null)}).`,
  );
  process.exit(1);
}

const attRes = await fetch(attestationsUrl, { headers: { "Cache-Control": "no-cache" } });
if (!attRes.ok) {
  console.error(`ERROR: Failed to fetch provenance bundle at ${attestationsUrl} (HTTP ${attRes.status}).`);
  process.exit(1);
}
const attBody = await attRes.json();
const hasProvenanceBundle =
  Array.isArray(attBody?.attestations) &&
  attBody.attestations.some((entry) => entry?.predicateType === "https://slsa.dev/provenance/v1");
if (!hasProvenanceBundle) {
  console.error(`ERROR: Attestation endpoint ${attestationsUrl} did not include a SLSA v1 bundle.`);
  process.exit(1);
}

console.log(`    SLSA provenance verified: ${predicateType}`);
console.log(`    Attestations URL:         ${attestationsUrl}`);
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
pkg_exists=0
if (cd "${tmp_dir}" && pnpm view "${PKG_NAME}" versions --json >/dev/null 2>&1); then
  pkg_exists=1
  echo "    Package ${PKG_NAME} already exists on npmjs.org; skipping ${BOOTSTRAP_VERSION} publish."
else
  echo "    Package ${PKG_NAME} does not exist yet."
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

  cat > "${stage_dir}/README.md" <<EOF
# ${PKG_NAME}

Bootstrap placeholder for npm OIDC Trusted Publishing. Real releases are published from GitHub Actions (\`${GH_REPO}\`, \`.github/workflows/${WORKFLOW}\`) with Sigstore provenance.
EOF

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
if [[ "${DRY_RUN}" -eq 1 ]]; then
  trust_args+=(--dry-run)
fi

echo "==> Registering GitHub Actions OIDC Trusted Publisher (npm trust github --allow-publish)..."
if [[ "${DRY_RUN}" -eq 1 && "${pkg_exists}" -eq 0 ]]; then
  echo "    [dry-run] Would run: npm ${trust_args[*]}"
else
  (cd "${tmp_dir}" && npm "${trust_args[@]}")
  if [[ "${DRY_RUN}" -eq 0 ]]; then
    echo "==> Current Trusted Publishers for ${PKG_NAME}:"
    (cd "${tmp_dir}" && npm trust list "${PKG_NAME}")
  fi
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
