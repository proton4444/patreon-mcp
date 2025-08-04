/**
 * Browser Automation Rules for Patreon MCP
 * This file contains rules that trigger browser automation based on user input patterns
 */

export interface BrowserRule {
  pattern: RegExp;
  action: 'force_browser_login' | 'force_browser_navigation' | 'force_browser_post_creation';
  description: string;
  priority: number;
}

export const browserRules: BrowserRule[] = [
  {
    pattern: /playwright\s+(?:to\s+)?login/i,
    action: 'force_browser_login',
    description: 'Force browser-based login when user explicitly mentions playwright login',
    priority: 1
  },
  {
    pattern: /(?:browser|playwright)\s+(?:to\s+)?(?:create|make|publish)\s+(?:a\s+)?post/i,
    action: 'force_browser_post_creation',
    description: 'Force browser-based post creation when explicitly requested',
    priority: 2
  },
  {
    pattern: /(?:go\s+to|navigate\s+to|open)\s+patreon/i,
    action: 'force_browser_navigation',
    description: 'Force browser navigation to Patreon',
    priority: 3
  },
  {
    pattern: /(?:login|sign\s+in)\s+(?:to|with)\s+patreon/i,
    action: 'force_browser_login',
    description: 'Force browser login for Patreon',
    priority: 4
  },
  {
    pattern: /(?:force|manual|browser)\s+(?:login|authentication)/i,
    action: 'force_browser_login',
    description: 'Force browser login for manual intervention',
    priority: 5
  }
];

export class BrowserRuleEngine {
  static matchesRule(input: string): BrowserRule | null {
    const sortedRules = [...browserRules].sort((a, b) => a.priority - b.priority);
    
    for (const rule of sortedRules) {
      if (rule.pattern.test(input)) {
        return rule;
      }
    }
    
    return null;
  }

  static shouldForceBrowser(input: string): boolean {
    return this.matchesRule(input) !== null;
  }

  static getAction(input: string): string | null {
    const rule = this.matchesRule(input);
    return rule ? rule.action : null;
  }

  static applyRule(input: string): { forceBrowser: boolean; action: string | null; reason: string } {
    const rule = this.matchesRule(input);
    
    if (rule) {
      return {
        forceBrowser: true,
        action: rule.action,
        reason: `Matched rule: ${rule.description}`
      };
    }
    
    return {
      forceBrowser: false,
      action: null,
      reason: 'No matching browser rule found'
    };
  }
}