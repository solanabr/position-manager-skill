#!/usr/bin/env bash
# install.sh -- idempotent installer for position-manager-skill skill
# Usage: ./install.sh [-y|--yes] [-h|--help]
set -euo pipefail

SKILL_NAME="position-manager-skill"
SKILLS_DIR="${HOME}/.claude/skills"
SOLANA_DEV_SKILL="${SKILLS_DIR}/solana-dev"
SOLANA_DEV_REPO="https://github.com/solana-foundation/solana-dev-skill"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

YES=0

usage() {
  cat <<EOF
Usage: $(basename "$0") [OPTIONS]

Install the ${SKILL_NAME} Claude Code skill.

Options:
  -y, --yes    Non-interactive: accept all prompts automatically
  -h, --help   Show this help message
EOF
}

for arg in "$@"; do
  case "$arg" in
    -y|--yes) YES=1 ;;
    -h|--help) usage; exit 0 ;;
    *) echo "Unknown option: $arg" >&2; usage; exit 1 ;;
  esac
done

confirm() {
  local prompt="$1"
  if [ "$YES" -eq 1 ]; then return 0; fi
  read -r -p "${prompt} [y/N] " reply
  case "$reply" in
    [Yy]*) return 0 ;;
    *) return 1 ;;
  esac
}

echo "==> Installing ${SKILL_NAME} skill"

# [1] Ensure solana-dev core skill is present
if [ ! -f "${SOLANA_DEV_SKILL}/SKILL.md" ]; then
  echo "--> solana-dev skill not found; cloning from ${SOLANA_DEV_REPO}"
  TMP_DIR="$(mktemp -d)"
  trap 'rm -rf "${TMP_DIR}"' EXIT
  git clone --depth 1 "${SOLANA_DEV_REPO}" "${TMP_DIR}/solana-dev-skill"
  mkdir -p "${SOLANA_DEV_SKILL}"
  # Repo may expose skill content under skill/ or root; handle both
  if [ -d "${TMP_DIR}/solana-dev-skill/skill" ]; then
    cp -r "${TMP_DIR}/solana-dev-skill/skill/." "${SOLANA_DEV_SKILL}/"
  else
    cp -r "${TMP_DIR}/solana-dev-skill/." "${SOLANA_DEV_SKILL}/"
  fi
  echo "--> solana-dev installed at ${SOLANA_DEV_SKILL}"
else
  echo "--> solana-dev already present at ${SOLANA_DEV_SKILL} (skipping)"
fi

# [2] Install this skill (idempotent: wipe then copy)
DEST="${SKILLS_DIR}/${SKILL_NAME}"
echo "--> Installing skill to ${DEST}"
rm -rf "${DEST}"
mkdir -p "${DEST}"
cp -r "${SCRIPT_DIR}/skill/." "${DEST}/"
echo "--> Skill files installed"

# [3] Install agents, commands, rules into ~/.claude/
for dir in agents commands rules; do
  if [ -d "${SCRIPT_DIR}/${dir}" ]; then
    TARGET="${HOME}/.claude/${dir}"
    mkdir -p "${TARGET}"
    cp -r "${SCRIPT_DIR}/${dir}/." "${TARGET}/"
    echo "--> ${dir} installed to ${TARGET}"
  fi
done

# [4] Mirror to ~/.codex/skills/<name>/ if Codex is present
CODEX_DIR="${HOME}/.codex"
if [ -d "${CODEX_DIR}" ]; then
  CODEX_DEST="${CODEX_DIR}/skills/${SKILL_NAME}"
  echo "--> Codex detected; mirroring skill to ${CODEX_DEST}"
  rm -rf "${CODEX_DEST}"
  mkdir -p "${CODEX_DEST}"
  cp -r "${SCRIPT_DIR}/skill/." "${CODEX_DEST}/"
  echo "--> Codex mirror installed"
else
  echo "--> ~/.codex not found; skipping Codex install"
fi

echo ""
echo "===================================================="
echo "  ${SKILL_NAME} installed successfully."
echo ""
echo "  Invoke in Claude Code:"
echo "    /position-manager-skill"
echo ""
echo "  Core dependency:"
echo "    ${SOLANA_DEV_SKILL}"
echo "===================================================="
