#!/bin/bash
# Test: Verify content quality of skill files
set -e
PASS=0; FAIL=0

test_contains() {
  if grep -qi "$2" "$1" 2>/dev/null; then
    echo "  ✓ $3"
    PASS=$((PASS+1))
  else
    echo "  ✗ FAIL: $3"
    FAIL=$((FAIL+1))
  fi
}

test_min_lines() {
  lines=$(wc -l < "$1")
  if [ "$lines" -ge "$2" ]; then
    echo "  ✓ $1 has $lines lines (min $2)"
    PASS=$((PASS+1))
  else
    echo "  ✗ $1 has $lines lines (expected min $2)"
    FAIL=$((FAIL+1))
  fi
}

echo "=== Content Quality Tests ==="

echo -e "\n--- YAML frontmatter ---"
test_contains skill/SKILL.md "^---" "SKILL.md has YAML frontmatter"
test_contains skill/SKILL.md "name:" "SKILL.md has name field"
test_contains skill/SKILL.md "description:" "SKILL.md has description field"
test_contains skill/SKILL.md "user-invocable" "SKILL.md has user-invocable field"

echo -e "\n--- Agent frontmatter ---"
for f in agents/*.md; do
  test_contains "$f" "^---" "$f has YAML frontmatter"
  test_contains "$f" "name:" "$f has name field"
  test_contains "$f" "model:" "$f has model field"
done

echo -e "\n--- Command frontmatter ---"
for f in commands/*.md; do
  test_contains "$f" "^---" "$f has YAML frontmatter"
  test_contains "$f" "description:" "$f has description field"
done

echo -e "\n--- Minimum content depth ---"
test_min_lines skill/SKILL.md 100
test_min_lines skill/clmm-positions.md 200
test_min_lines skill/risk-metrics.md 200
test_min_lines skill/rebalancing.md 200
test_min_lines skill/protocols.md 200

echo -e "\n--- No broken references ---"
for ref in $(grep -oP '(?<=\]\()[^)]+\.md' skill/SKILL.md 2>/dev/null); do
  if [ -f "skill/$ref" ] || [ -f "$ref" ]; then
    echo "  ✓ Reference exists: $ref"
    PASS=$((PASS+1))
  else
    echo "  ✗ Broken reference in SKILL.md: $ref"
    FAIL=$((FAIL+1))
  fi
done

echo -e "\n=== Results: $PASS passed, $FAIL failed ==="
[ $FAIL -eq 0 ] && exit 0 || exit 1
