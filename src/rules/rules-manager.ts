import * as fs from 'fs-extra';
import * as path from 'path';
import { Logger } from '../utils/logger';

const logger = new Logger({
  level: (process.env.LOG_LEVEL as any) || 'info',
  logToFile: process.env.LOG_TO_FILE === 'true',
  logFilePath: process.env.LOG_FILE_PATH || './logs/patreon-mcp.log'
});

export interface RuleConfig {
  pattern: string;
  action: string;
  description: string;
  priority: number;
  enabled: boolean;
}

export interface RulesConfig {
  rules: RuleConfig[];
  settings: {
    enableRuleEngine: boolean;
    logRuleMatches: boolean;
    defaultForceBrowser: boolean;
    caseInsensitive: boolean;
    matchPartialWords: boolean;
  };
  actions: Record<string, {
    description: string;
    setEnvVars: Record<string, string>;
    preActions: string[];
  }>;
}

export class RulesManager {
  private static configPath = path.join(process.cwd(), 'browser-rules.json');
  private static config: RulesConfig | null = null;

  static async loadConfig(): Promise<RulesConfig> {
    if (this.config) {
      return this.config;
    }

    try {
      if (await fs.pathExists(this.configPath)) {
        const configData = await fs.readJson(this.configPath);
        this.config = configData;
        logger.info('Browser rules loaded from configuration file');
      } else {
        logger.warn('browser-rules.json not found, using default rules');
        this.config = this.getDefaultConfig();
      }
    } catch (error) {
      logger.error('Error loading rules configuration:', error);
      this.config = this.getDefaultConfig();
    }

    return this.config;
  }

  private static getDefaultConfig(): RulesConfig {
    return {
      rules: [
        {
          pattern: "playwright\\s+(?:to\\s+)?login",
          action: "force_browser_login",
          description: "Force browser-based login when user explicitly mentions playwright login",
          priority: 1,
          enabled: true
        },
        {
          pattern: "(?:browser|playwright)\\s+(?:to\\s+)?(?:create|make|publish)\\s+(?:a\\s+)?post",
          action: "force_browser_post_creation",
          description: "Force browser-based post creation when explicitly requested",
          priority: 2,
          enabled: true
        }
      ],
      settings: {
        enableRuleEngine: true,
        logRuleMatches: true,
        defaultForceBrowser: false,
        caseInsensitive: true,
        matchPartialWords: false
      },
      actions: {
        force_browser_login: {
          description: "Forces browser-based login flow",
          setEnvVars: {
            FORCE_BROWSER_USAGE: "true",
            BROWSER_HEADLESS: "false"
          },
          preActions: ["clear_browser_data", "reset_session"]
        }
      }
    };
  }

  static async reloadConfig(): Promise<void> {
    this.config = null;
    await this.loadConfig();
  }

  static async saveConfig(config: RulesConfig): Promise<void> {
    try {
      await fs.writeJson(this.configPath, config, { spaces: 2 });
      this.config = config;
      logger.info('Rules configuration saved successfully');
    } catch (error) {
      logger.error('Error saving rules configuration:', error);
      throw error;
    }
  }

  static async matchesRule(input: string): Promise<{
    matches: boolean;
    rule?: RuleConfig;
    action?: string;
    reason: string;
  }> {
    const config = await this.loadConfig();
    
    if (!config.settings.enableRuleEngine) {
      return { matches: false, reason: 'Rule engine disabled' };
    }

    const enabledRules = config.rules.filter(rule => rule.enabled);
    const sortedRules = enabledRules.sort((a, b) => a.priority - b.priority);

    for (const rule of sortedRules) {
      const regex = new RegExp(rule.pattern, config.settings.caseInsensitive ? 'i' : '');
      if (regex.test(input)) {
        if (config.settings.logRuleMatches) {
          logger.info(`Rule matched: ${rule.description}`);
        }
        return {
          matches: true,
          rule,
          action: rule.action,
          reason: rule.description
        };
      }
    }

    return { matches: false, reason: 'No matching rule found' };
  }

  static async applyRule(input: string): Promise<{
    forceBrowser: boolean;
    action?: string;
    reason: string;
    envVars: Record<string, string>;
  }> {
    const matchResult = await this.matchesRule(input);
    
    if (matchResult.matches && matchResult.action) {
      const config = await this.loadConfig();
      const actionConfig = config.actions[matchResult.action];
      
      if (actionConfig) {
        // Apply environment variables
        for (const [key, value] of Object.entries(actionConfig.setEnvVars)) {
          process.env[key] = value;
        }
        
        if (config.settings.logRuleMatches) {
          logger.info(`Applied action: ${matchResult.action}`);
        }
        
        return {
          forceBrowser: true,
          action: matchResult.action,
          reason: matchResult.reason,
          envVars: actionConfig.setEnvVars
        };
      }
    }

    return {
      forceBrowser: config.settings.defaultForceBrowser,
      reason: matchResult.reason,
      envVars: {}
    };
  }
}