#!/bin/bash
# Test: Verify install.sh works correctly
set -e
PASS=0; FAIL=0

TEST_DIR=$(mktemp -d)
trap "rm -rf $TEST_DIR" EXIT

echo "=== Install Script Tests ==="

# Test: install.sh is executable
if [ -x install.sh ]; then
  echo "  ✓ install.sh is executable"
  PASS=$((PASS+1))
else
  echo "  ✗ install.sh is not executable"
  FAIL=$((FAIL+1))
fi

# Create test kit directory
mkdir -p "$TEST_DIR/test-kit/.claude"

# Test: install.sh runs without error
if bash install.sh -y --kit-dir "$TEST_DIR/test-kit" 2>/dev/null; then
  echo "  ✓ install.sh runs successfully"
  PASS=$((PASS+1))
else
  echo "  ✗ install.sh failed"
  FAIL=$((FAIL+1))
fi

# Test: key files were installed
for f in SKILL.md clmm-positions.md risk-metrics.md; do
  if [ -f "$TEST_DIR/test-kit/.claude/skills/ext/position-manager/$f" ]; then
    echo "  ✓ Installed: $f"
    PASS=$((PASS+1))
  else
    echo "  ✗ Not installed: $f"
    FAIL=$((FAIL+1))
  fi
done

# Test: agents were installed
for f in position-analyst.md risk-manager.md; do
  if [ -f "$TEST_DIR/test-kit/.claude/agents/$f" ]; then
    echo "  ✓ Installed agent: $f"
    PASS=$((PASS+1))
  else
    echo "  ✗ Agent not installed: $f"
    FAIL=$((FAIL+1))
  fi
done

# Test: commands were installed
for f in analyze-positions.md check-risk.md; do
  if [ -f "$TEST_DIR/test-kit/.claude/commands/$f" ]; then
    echo "  ✓ Installed command: $f"
    PASS=$((PASS+1))
  else
    echo "  ✗ Command not installed: $f"
    FAIL=$((FAIL+1))
  fi
done

echo -e "\n=== Results: $PASS passed, $FAIL failed ==="
rm -rf "$TEST_DIR"
[ $FAIL -eq 0 ] && exit 0 || exit 1
