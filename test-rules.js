// Test script for browser rules
const { RulesManager } = require('./dist/rules/rules-manager');

async function testRules() {
  console.log('Testing Browser Rules...\n');
  
  const testCases = [
    "playwright to login",
    "browser create post",
    "go to patreon",
    "login to patreon",
    "force manual login",
    "I need to use browser",
    "regular api call"
  ];

  for (const testCase of testCases) {
    const result = await RulesManager.matchesRule(testCase);
    console.log(`Input: "${testCase}"`);
    console.log(`Matches: ${result.matches}`);
    if (result.matches) {
      console.log(`Action: ${result.action}`);
      console.log(`Reason: ${result.reason}`);
    }
    console.log('---');
  }
}

if (require.main === module) {
  testRules().catch(console.error);
}

module.exports = { testRules };