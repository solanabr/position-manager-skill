#!/bin/bash
# Test: Verify all required files exist
set -e
PASS=0; FAIL=0

test_file() {
  if [ -f "$1" ]; then
    echo "  ✓ $1"
    PASS=$((PASS+1))
  else
    echo "  ✗ MISSING: $1"
    FAIL=$((FAIL+1))
  fi
}

echo "=== Skill Structure Tests ==="

echo -e "\n--- Skill files ---"
test_file skill/SKILL.md
test_file skill/clmm-positions.md
test_file skill/lending-positions.md
test_file skill/staking-positions.md
test_file skill/risk-metrics.md
test_file skill/pnl-tracking.md
test_file skill/rebalancing.md
test_file skill/portfolio-analytics.md
test_file skill/protocols.md
test_file skill/on-chain-data.md
test_file skill/pitfalls.md

echo -e "\n--- Agents ---"
test_file agents/position-analyst.md
test_file agents/risk-manager.md
test_file agents/rebalance-advisor.md
test_file agents/portfolio-analyst.md

echo -e "\n--- Commands ---"
test_file commands/analyze-positions.md
test_file commands/track-pnl.md
test_file commands/check-risk.md
test_file commands/suggest-rebalance.md
test_file commands/open-position.md

echo -e "\n--- Rules ---"
test_file rules/defi-calculations.md

echo -e "\n--- Templates ---"
test_file templates/position-tracker.md
test_file templates/trade-journal.md

echo -e "\n--- Infrastructure ---"
test_file install.sh
test_file README.md
test_file CLAUDE.md
test_file LICENSE
test_file .env.example
test_file marketplace.json
test_file CHANGELOG.md

echo -e "\n=== Results: $PASS passed, $FAIL failed ==="
[ $FAIL -eq 0 ] && exit 0 || exit 1
