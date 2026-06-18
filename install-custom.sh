#!/usr/bin/env bash
# install-custom.sh -- interactive installer for position-manager-skill skill
# Prompts for: install location, whether to install agents/commands/rules.
set -euo pipefail

SKILL_NAME="position-manager-skill"
SOLANA_DEV_REPO="https://github.com/solana-foundation/solana-dev-skill"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# -- helpers ------------------------------------------------------------------

print_menu() {
  echo ""
  echo "Select install location:"
  echo "  1) Personal   -- ${HOME}/.claude/skills/${SKILL_NAME}"
  echo "  2) Project    -- $(pwd)/.claude/skills/${SKILL_NAME}"
  echo "  3) Custom     -- enter a path"
  echo "  q) Quit"
  echo ""
}

ask() {
  local prompt="$1" default="$2" reply
  read -r -p "${prompt} [${default}]: " reply
  echo "${reply:-$default}"
}

confirm() {
  local prompt="$1" reply
  read -r -p "${prompt} [y/N] " reply
  case "$reply" in [Yy]*) return 0 ;; *) return 1 ;; esac
}

ensure_solana_dev() {
  local skills_dir="$1"
  local dest="${skills_dir}/solana-dev"
  if [ -f "${dest}/SKILL.md" ]; then
    echo "--> solana-dev already present (skipping)"
    return
  fi
  echo "--> solana-dev not found; cloning from ${SOLANA_DEV_REPO}"
  local tmp
  tmp="$(mktemp -d)"
  trap 'rm -rf "${tmp}"' RETURN
  git clone --depth 1 "${SOLANA_DEV_REPO}" "${tmp}/solana-dev-skill"
  mkdir -p "${dest}"
  if [ -d "${tmp}/solana-dev-skill/skill" ]; then
    cp -r "${tmp}/solana-dev-skill/skill/." "${dest}/"
  else
    cp -r "${tmp}/solana-dev-skill/." "${dest}/"
  fi
  echo "--> solana-dev installed at ${dest}"
}

# -- main ---------------------------------------------------------------------

echo "======================================================"
echo "  ${SKILL_NAME} -- Interactive Installer"
echo "======================================================"

# Step 1: Choose install location
print_menu
read -r -p "Choice [1]: " CHOICE
CHOICE="${CHOICE:-1}"

case "$CHOICE" in
  1)
    CLAUDE_DIR="${HOME}/.claude"
    ;;
  2)
    CLAUDE_DIR="$(pwd)/.claude"
    ;;
  3)
    CUSTOM="$(ask 'Enter absolute path for .claude directory' "${HOME}/.claude")"
    CLAUDE_DIR="${CUSTOM}"
    ;;
  q|Q)
    echo "Aborted."
    exit 0
    ;;
  *)
    echo "Invalid choice; defaulting to personal install."
    CLAUDE_DIR="${HOME}/.claude"
    ;;
esac

SKILLS_DIR="${CLAUDE_DIR}/skills"
DEST="${SKILLS_DIR}/${SKILL_NAME}"

echo ""
echo "--> Skill will be installed to: ${DEST}"

# Step 2: Ask whether to also install agents/commands/rules
INSTALL_AUX=0
if confirm "Also install agents, commands, and rules into ${CLAUDE_DIR}?"; then
  INSTALL_AUX=1
fi

# Step 3: Ask about Codex mirror
INSTALL_CODEX=0
CODEX_DIR="${HOME}/.codex"
if [ -d "${CODEX_DIR}" ]; then
  if confirm "Codex detected at ${CODEX_DIR}. Mirror skill there too?"; then
    INSTALL_CODEX=1
  fi
fi

echo ""
echo "--- Install plan ---"
echo "  Skill dest  : ${DEST}"
echo "  Aux install : $([ "$INSTALL_AUX" -eq 1 ] && echo yes || echo no)"
echo "  Codex mirror: $([ "$INSTALL_CODEX" -eq 1 ] && echo yes || echo no)"
echo ""

if ! confirm "Proceed?"; then
  echo "Aborted."
  exit 0
fi

# Step 4: Ensure solana-dev
ensure_solana_dev "${SKILLS_DIR}"

# Step 5: Install skill (idempotent)
echo "--> Installing skill to ${DEST}"
rm -rf "${DEST}"
mkdir -p "${DEST}"
cp -r "${SCRIPT_DIR}/skill/." "${DEST}/"
echo "--> Skill installed"

# Step 6: Aux files
if [ "$INSTALL_AUX" -eq 1 ]; then
  for dir in agents commands rules; do
    if [ -d "${SCRIPT_DIR}/${dir}" ]; then
      TARGET="${CLAUDE_DIR}/${dir}"
      mkdir -p "${TARGET}"
      cp -r "${SCRIPT_DIR}/${dir}/." "${TARGET}/"
      echo "--> ${dir} installed to ${TARGET}"
    fi
  done
fi

# Step 7: Codex mirror
if [ "$INSTALL_CODEX" -eq 1 ]; then
  CODEX_DEST="${CODEX_DIR}/skills/${SKILL_NAME}"
  rm -rf "${CODEX_DEST}"
  mkdir -p "${CODEX_DEST}"
  cp -r "${SCRIPT_DIR}/skill/." "${CODEX_DEST}/"
  echo "--> Codex mirror installed at ${CODEX_DEST}"
fi

echo ""
echo "======================================================"
echo "  ${SKILL_NAME} installed."
echo "  Invoke: /position-manager-skill"
echo "======================================================"
