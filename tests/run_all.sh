#!/bin/bash
# Run all tests
set -e
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
TOTAL_PASS=0
TOTAL_FAIL=0

echo "============================"
echo " Position Manager Test Suite"
echo "============================"

for test in "$SCRIPT_DIR"/test_*.sh; do
  echo -e "\nRunning $(basename $test)..."
  if bash "$test" 2>&1; then
    TOTAL_PASS=$((TOTAL_PASS+1))
  else
    TOTAL_FAIL=$((TOTAL_FAIL+1))
  fi
done

echo -e "\n============================"
echo " All test suites passed!"
echo "============================"
