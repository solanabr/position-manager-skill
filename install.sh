#!/usr/bin/env bash
set -euo pipefail

# ─────────────────────────────────────────────────────────────
# Position Manager — Skill Installer
# Installs the position-manager skill into solana-ai-kit
# ─────────────────────────────────────────────────────────────

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
CYAN='\033[0;36m'
BOLD='\033[1m'
NC='\033[0m'

# Banner
echo -e "${CYAN}"
echo '  ____           _        __  __             '
echo ' |  _ \ ___  ___| |_ ___ |  \/  | __ _ _ __  '
echo ' | |_) / _ \/ __| __/ _ \| |\/| |/ _` | ''_ \ '
echo ' |  __/ (_) \__ \ || (_) | |  | | (_| | | | |'
echo ' |_|   \___/|___/\__\___/|_|  |_|\__,_|_| |_|'
echo '                                              '
echo '  Position Manager — Skill Installer          '
echo -e "${NC}"

# ─────────────────────────────────────────────────────────────
# Configuration
# ─────────────────────────────────────────────────────────────
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SKILL_NAME="position-manager"
KIT_DIR=""
AUTO_YES=false
DEV_MODE=false

# Parse args
while [[ $# -gt 0 ]]; do
  case "$1" in
    -y|--yes)
      AUTO_YES=true
      shift
      ;;
    --dev)
      DEV_MODE=true
      shift
      ;;
    --kit-dir)
      KIT_DIR="$2"
      shift 2
      ;;
    *)
      echo -e "${RED}Unknown option: $1${NC}"
      exit 1
      ;;
  esac
done

# ─────────────────────────────────────────────────────────────
# Detect solana-ai-kit
# ─────────────────────────────────────────────────────────────
find_kit_dir() {
  # Check explicit flag first
  if [[ -n "$KIT_DIR" ]]; then
    if [[ -d "$KIT_DIR" ]]; then
      echo "$KIT_DIR"
      return 0
    else
      echo -e "${RED}Error: --kit-dir '$KIT_DIR' does not exist${NC}"
      exit 1
    fi
  fi

  # Check common locations
  local candidates=(
    "$HOME/solana-ai-kit"
    "$HOME/solana-ai-kit-repo"
    "$HOME/projects/solana-ai-kit"
    "$HOME/dev/solana-ai-kit"
    "$(pwd)"
  )

  for dir in "${candidates[@]}"; do
    if [[ -d "$dir/.claude" ]] || [[ -d "$dir/skills" ]] || [[ -f "$dir/package.json" ]]; then
      if [[ -d "$dir/.claude/skills" ]] || [[ -d "$dir/skills" ]]; then
        echo "$dir"
        return 0
      fi
    fi
  done

  return 1
}

echo -e "${BLUE}Detecting solana-ai-kit installation...${NC}"

if KIT_DIR=$(find_kit_dir); then
  echo -e "${GREEN}✓ Found solana-ai-kit at: ${KIT_DIR}${NC}"
else
  echo -e "${YELLOW}⚠ Could not auto-detect solana-ai-kit${NC}"

  if [[ "$AUTO_YES" == false ]]; then
    echo -e "${CYAN}Enter the path to your solana-ai-kit directory:${NC}"
    read -r KIT_DIR

    if [[ ! -d "$KIT_DIR" ]]; then
      echo -e "${RED}Error: Directory '$KIT_DIR' does not exist${NC}"
      exit 1
    fi
  else
    # In auto mode, use current directory
    KIT_DIR="$(pwd)"
    echo -e "${YELLOW}Using current directory: ${KIT_DIR}${NC}"
  fi
fi

# ─────────────────────────────────────────────────────────────
# Determine target directories
# ─────────────────────────────────────────────────────────────
SKILL_TARGET="$KIT_DIR/.claude/skills/ext/$SKILL_NAME"
COMMANDS_TARGET="$KIT_DIR/.claude/commands"
AGENTS_TARGET="$KIT_DIR/.claude/agents"

echo ""
echo -e "${BLUE}Installation plan:${NC}"
if [[ "$DEV_MODE" == true ]]; then
  echo -e "  Mode:     ${YELLOW}Development (symlinks)${NC}"
fi
echo -e "  Skill:    ${CYAN}${SKILL_TARGET}${NC}"
echo -e "  Commands: ${CYAN}${COMMANDS_TARGET}${NC}"
echo -e "  Agents:   ${CYAN}${AGENTS_TARGET}${NC}"
echo ""

# ─────────────────────────────────────────────────────────────
# Confirm
# ─────────────────────────────────────────────────────────────
if [[ "$AUTO_YES" == false ]]; then
  echo -e "${YELLOW}Proceed with installation? [y/N]${NC}"
  read -r confirm
  if [[ "$confirm" != "y" && "$confirm" != "Y" ]]; then
    echo -e "${YELLOW}Installation cancelled.${NC}"
    exit 0
  fi
fi

# ─────────────────────────────────────────────────────────────
# Install
# ─────────────────────────────────────────────────────────────
echo ""
echo -e "${BLUE}Installing position-manager skill...${NC}"

# Helper: copy or symlink based on mode
install_file() {
  local src="$1"
  local dest="$2"
  if [[ "$DEV_MODE" == true ]]; then
    ln -sf "$(realpath "$src")" "$dest" || { echo -e "${RED}Failed to symlink $src${NC}"; return 1; }
  else
    cp "$src" "$dest" || { echo -e "${RED}Failed to copy $src${NC}"; return 1; }
  fi
}

# Backup warning
warn_if_exists() {
  local target="$1"
  local label="$2"
  if [[ -e "$target" ]] && [[ "$AUTO_YES" == false ]]; then
    echo -e "${YELLOW}  ⚠ $label already exists at $target — will be overwritten${NC}"
  fi
}

# 1. Copy skill directory
echo -ne "  Skill files... "
if [[ -d "$SCRIPT_DIR/skill" ]]; then
  warn_if_exists "$SKILL_TARGET" "Skill"
  mkdir -p "$SKILL_TARGET"
  if [[ "$DEV_MODE" == true ]]; then
    for f in "$SCRIPT_DIR/skill/"*; do
      [[ -f "$f" ]] || continue
      install_file "$f" "$SKILL_TARGET/$(basename "$f")"
    done
  else
    cp -r "$SCRIPT_DIR/skill/"* "$SKILL_TARGET/" || { echo -e "${RED}✗${NC}"; exit 1; }
  fi
  echo -e "${GREEN}✓${NC}"
else
  echo -e "${YELLOW}⚠ skill/ directory not found, skipping${NC}"
fi

# 2. Copy commands
echo -ne "  Commands... "
if [[ -d "$SCRIPT_DIR/commands" ]]; then
  warn_if_exists "$COMMANDS_TARGET" "Commands"
  mkdir -p "$COMMANDS_TARGET"
  for cmd in "$SCRIPT_DIR/commands/"*.md; do
    [[ -f "$cmd" ]] || continue
    install_file "$cmd" "$COMMANDS_TARGET/"
  done
  echo -e "${GREEN}✓${NC}"
else
  echo -e "${YELLOW}⚠ commands/ directory not found, skipping${NC}"
fi

# 3. Copy agents
echo -ne "  Agents... "
if [[ -d "$SCRIPT_DIR/agents" ]]; then
  warn_if_exists "$AGENTS_TARGET" "Agents"
  mkdir -p "$AGENTS_TARGET"
  for agent in "$SCRIPT_DIR/agents/"*.md; do
    [[ -f "$agent" ]] || continue
    install_file "$agent" "$AGENTS_TARGET/"
  done
  echo -e "${GREEN}✓${NC}"
else
  echo -e "${YELLOW}⚠ agents/ directory not found, skipping${NC}"
fi

# 4. Copy rules
echo -ne "  Rules... "
if [[ -d "$SCRIPT_DIR/rules" ]]; then
  RULES_TARGET="$KIT_DIR/.claude/rules"
  warn_if_exists "$RULES_TARGET" "Rules"
  mkdir -p "$RULES_TARGET"
  for rule in "$SCRIPT_DIR/rules/"*.md; do
    [[ -f "$rule" ]] || continue
    install_file "$rule" "$RULES_TARGET/"
  done
  echo -e "${GREEN}✓${NC}"
else
  echo -e "${YELLOW}⚠ rules/ directory not found, skipping${NC}"
fi

# 5. Copy templates
echo -ne "  Templates... "
if [[ -d "$SCRIPT_DIR/templates" ]]; then
  TEMPLATES_TARGET="$SKILL_TARGET/templates"
  warn_if_exists "$TEMPLATES_TARGET" "Templates"
  mkdir -p "$TEMPLATES_TARGET"
  for tmpl in "$SCRIPT_DIR/templates/"*.md; do
    [[ -f "$tmpl" ]] || continue
    install_file "$tmpl" "$TEMPLATES_TARGET/"
  done
  echo -e "${GREEN}✓${NC}"
else
  echo -e "${YELLOW}⚠ templates/ directory not found, skipping${NC}"
fi

# ─────────────────────────────────────────────────────────────
# Verify
# ─────────────────────────────────────────────────────────────
echo ""
echo -e "${BLUE}Verifying installation...${NC}"

installed=0
if [[ -d "$SKILL_TARGET" ]]; then
  skill_count=$(find "$SKILL_TARGET" -type f | wc -l)
  echo -e "  Skill files:     ${GREEN}${skill_count} files${NC}"
  ((installed += skill_count))
fi

if [[ -d "$COMMANDS_TARGET" ]]; then
  cmd_count=$(find "$COMMANDS_TARGET" -name "*.md" -type f | wc -l)
  echo -e "  Command files:   ${GREEN}${cmd_count} files${NC}"
  ((installed += cmd_count))
fi

if [[ -d "$AGENTS_TARGET" ]]; then
  agent_count=$(find "$AGENTS_TARGET" -name "*.md" -type f | wc -l)
  echo -e "  Agent files:     ${GREEN}${agent_count} files${NC}"
  ((installed += agent_count))
fi

if [[ -d "${RULES_TARGET:-}" ]]; then
  rules_count=$(find "$RULES_TARGET" -name "*.md" -type f | wc -l)
  echo -e "  Rule files:      ${GREEN}${rules_count} files${NC}"
  ((installed += rules_count))
fi

if [[ -d "${TEMPLATES_TARGET:-}" ]]; then
  tmpl_count=$(find "$TEMPLATES_TARGET" -name "*.md" -type f | wc -l)
  echo -e "  Template files:  ${GREEN}${tmpl_count} files${NC}"
  ((installed += tmpl_count))
fi

echo -e "  ${BOLD}Total: ${installed} files installed${NC}"

# ─────────────────────────────────────────────────────────────
# Done
# ─────────────────────────────────────────────────────────────
echo ""
echo -e "${GREEN}${BOLD}✓ Position Manager skill installed successfully!${NC}"
echo ""
echo -e "${CYAN}Next steps:${NC}"
echo -e "  1. Restart Claude Code or reload the workspace"
echo -e "  2. Run ${BOLD}/analyze-positions${NC} to check your wallet"
echo -e "  3. Run ${BOLD}/check-risk${NC} to assess position risks"
echo ""
echo -e "${CYAN}Documentation:${NC} README.md in this repository"
echo ""
