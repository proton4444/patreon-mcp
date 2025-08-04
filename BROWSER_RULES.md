# Browser Rules System for Patreon MCP

## Overview

The Patreon MCP now includes a flexible browser rules system that automatically detects when to force browser usage based on user input patterns. This system makes the MCP more responsive to natural language requests like "use playwright to login" or "browser login".

## How It Works

The system uses pattern matching against user input to determine when to force browser-based interactions instead of API-based ones. When a pattern is matched, it automatically:

1. Forces browser usage (`FORCE_BROWSER_USAGE=true`)
2. Disables headless mode (`BROWSER_HEADLESS=false`)
3. Clears browser data between attempts
4. Provides detailed logging

## Built-in Rules

The following patterns are automatically detected:

| Pattern | Action | Description |
|---------|--------|-------------|
| `playwright to login` | force_browser_login | Forces browser-based login |
| `browser create post` | force_browser_post_creation | Forces browser post creation |
| `go to patreon` | force_browser_navigation | Forces browser navigation |
| `login to patreon` | force_browser_login | Forces browser login |
| `force manual login` | force_browser_login | Forces manual intervention |
| `captcha required` | force_browser_login | Forces browser for captcha |
| `debug mode` | force_browser_login | Forces browser for debugging |

## Configuration

### Using JSON Configuration

You can customize rules by editing `browser-rules.json`:

```json
{
  "rules": [
    {
      "pattern": "your custom pattern here",
      "action": "force_browser_login",
      "description": "Your custom description",
      "priority": 1,
      "enabled": true
    }
  ]
}
```

### Rule Properties

- **pattern**: Regular expression pattern to match
- **action**: Action to perform (`force_browser_login`, `force_browser_post_creation`, `force_browser_navigation`)
- **description**: Human-readable description
- **priority**: Lower numbers have higher priority
- **enabled**: Whether the rule is active

### Settings

```json
{
  "settings": {
    "enableRuleEngine": true,
    "logRuleMatches": true,
    "defaultForceBrowser": false,
    "caseInsensitive": true,
    "matchPartialWords": false
  }
}
```

## Adding Custom Rules

1. Edit `browser-rules.json`
2. Add your custom rule with appropriate pattern
3. Restart the MCP server
4. Test with your new pattern

### Example Custom Rule

```json
{
  "rules": [
    {
      "pattern": "manual.*login",
      "action": "force_browser_login",
      "description": "Force browser when user mentions manual login",
      "priority": 1,
      "enabled": true
    }
  ]
}
```

## Usage Examples

### Natural Language Triggers

These phrases will automatically trigger browser usage:

- "Use playwright to login to patreon"
- "I need to manually login to patreon"
- "Browser create a new post"
- "Go to patreon in browser"
- "Force browser login for captcha"

### Programmatic Usage

When using the MCP tools, you can also explicitly trigger browser usage:

```json
{
  "name": "patreon_create_post",
  "arguments": {
    "title": "My Post",
    "content": "Post content",
    "imageDirectory": "./images",
    "use_playwright_login": true
  }
}
```

## Troubleshooting

### Check Rule Matches

Enable detailed logging to see rule matches:

1. Set `LOG_LEVEL=debug` in your `.env`
2. Check logs in `./logs/patreon-mcp.log`
3. Look for "Rule matched" entries

### Test Rules

You can test rules with a simple script:

```javascript
const { RulesManager } = require('./src/rules/rules-manager');

async function testRule(input) {
  const result = await RulesManager.matchesRule(input);
  console.log(result);
}

testRule("playwright to login");
```

### Reload Rules

Rules are automatically reloaded when the server restarts. To reload without restart:

```javascript
await RulesManager.reloadConfig();
```

## Best Practices

1. **Keep patterns specific** to avoid false matches
2. **Use appropriate priority** values (1-100)
3. **Test patterns** before enabling in production
4. **Document custom rules** in your project
5. **Use descriptive descriptions** for debugging

## Integration with Claude Desktop

When using with Claude Desktop, the rules system works automatically. Simply use natural language like:

- "Use playwright to login to patreon"
- "I need browser-based login"
- "Create post using browser"

The MCP will automatically switch to browser mode based on these patterns.