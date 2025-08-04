import * as dotenv from 'dotenv';
import * as path from 'path';
import { PatreonConfig, BrowserConfig } from '../types/patreon.js';
import { logger } from './logger.js';

// Load environment variables
dotenv.config();

export interface AppConfig {
  patreon: PatreonConfig;
  browser: BrowserConfig;
  server: {
    name: string;
    version: string;
    port?: number;
  };
  paths: {
    drafts: string;
    collections: string;
    media: string;
    logs: string;
    temp: string;
  };
  features: {
    auto_save: boolean;
    backup_enabled: boolean;
    analytics_enabled: boolean;
    webhook_enabled: boolean;
  };
  limits: {
    max_file_size: number;
    max_media_files: number;
    max_posts_per_collection: number;
    request_timeout: number;
  };
}

class ConfigManager {
  private _config: AppConfig;

  constructor() {
    this._config = this.loadConfig();
    this.validateConfig();
  }

  private loadConfig(): AppConfig {
    return {
      patreon: {
        client_id: this.getEnvVar('PATREON_CLIENT_ID', ''),
        client_secret: this.getEnvVar('PATREON_CLIENT_SECRET', ''),
        access_token: this.getEnvVar('PATREON_ACCESS_TOKEN'),
        refresh_token: this.getEnvVar('PATREON_REFRESH_TOKEN'),
        campaign_id: this.getEnvVar('PATREON_CAMPAIGN_ID'),
        webhook_secret: this.getEnvVar('PATREON_WEBHOOK_SECRET'),
        api_base_url: this.getEnvVar('PATREON_API_BASE_URL', 'https://www.patreon.com/api/oauth2/v2'),
        oauth_base_url: this.getEnvVar('PATREON_OAUTH_BASE_URL', 'https://www.patreon.com/oauth2')
      },
      browser: {
        headless: this.getEnvVar('BROWSER_HEADLESS', 'true') === 'true',
        browser_type: this.getEnvVar('BROWSER_TYPE', 'chromium') as 'chromium' | 'firefox' | 'webkit',
        viewport: {
          width: parseInt(this.getEnvVar('BROWSER_WIDTH', '1280')),
          height: parseInt(this.getEnvVar('BROWSER_HEIGHT', '720'))
        },
        timeout: parseInt(this.getEnvVar('BROWSER_TIMEOUT', '30000')),
        user_agent: this.getEnvVar('BROWSER_USER_AGENT')
      },
      server: {
        name: 'patreon-mcp',
        version: '1.0.0',
        port: this.getEnvVar('SERVER_PORT') ? parseInt(this.getEnvVar('SERVER_PORT')!) : undefined
      },
      paths: {
        drafts: this.getEnvVar('DRAFTS_PATH', './drafts'),
        collections: this.getEnvVar('COLLECTIONS_PATH', './collections'),
        media: this.getEnvVar('MEDIA_PATH', './media'),
        logs: this.getEnvVar('LOGS_PATH', './logs'),
        temp: this.getEnvVar('TEMP_PATH', './temp')
      },
      features: {
        auto_save: this.getEnvVar('AUTO_SAVE', 'true') === 'true',
        backup_enabled: this.getEnvVar('BACKUP_ENABLED', 'true') === 'true',
        analytics_enabled: this.getEnvVar('ANALYTICS_ENABLED', 'false') === 'true',
        webhook_enabled: this.getEnvVar('WEBHOOK_ENABLED', 'false') === 'true'
      },
      limits: {// Operational limits
        max_file_size: parseInt(this.getEnvVar('MAX_FILE_SIZE', '52428800')), // 50MB
        max_media_files: parseInt(this.getEnvVar('MAX_MEDIA_FILES', '10')),
        max_posts_per_collection: parseInt(this.getEnvVar('MAX_POSTS_PER_COLLECTION', '100')),
        request_timeout: parseInt(this.getEnvVar('REQUEST_TIMEOUT', '30000'))
      }
    };
  }

  private getEnvVar(key: string, defaultValue: string = ''): string {
    const value = process.env[key];
    if (value !== undefined) {
      return value;
    }
    return defaultValue;
  }

  private validateConfig(): void {
    const errors: string[] = [];

    // Validate required Patreon credentials
    if (!this._config.patreon.client_id) {
      errors.push('PATREON_CLIENT_ID is required');
    }
    if (!this._config.patreon.client_secret) {
      errors.push('PATREON_CLIENT_SECRET is required');
    }

    // Validate browser configuration
    if (!['chromium', 'firefox', 'webkit'].includes(this._config.browser.browser_type)) {
      errors.push('BROWSER_TYPE must be one of: chromium, firefox, webkit');
    }

    if (this._config.browser.viewport.width < 100 || this._config.browser.viewport.width > 4000) {
      errors.push('BROWSER_WIDTH must be between 100 and 4000');
    }

    if (this._config.browser.viewport.height < 100 || this._config.browser.viewport.height > 4000) {
      errors.push('BROWSER_HEIGHT must be between 100 and 4000');
    }

    // Validate limits
    if (this._config.limits.max_file_size < 1024) {
      errors.push('MAX_FILE_SIZE must be at least 1024 bytes');
    }

    if (this._config.limits.max_media_files < 1) {
      errors.push('MAX_MEDIA_FILES must be at least 1');
    }

    if (this._config.limits.request_timeout < 1000) {
      errors.push('REQUEST_TIMEOUT must be at least 1000ms');
    }

    if (errors.length > 0) {
      logger.error('Configuration validation failed:', errors);
      throw new Error(`Configuration errors: ${errors.join(', ')}`);
    }

    logger.info('Configuration loaded and validated successfully');
  }

  // Getters for different config sections
  get patreon(): PatreonConfig {
    return this._config.patreon;
  }

  get browser(): BrowserConfig {
    return this._config.browser;
  }

  get server() {
    return this._config.server;
  }

  get paths() {
    return this._config.paths;
  }

  get features() {
    return this._config.features;
  }

  get limits() {
    return this._config.limits;
  }

  // Get the full config
  get all(): AppConfig {
    return this._config;
  }

  // Method to update configuration at runtime
  updateConfig(updates: Partial<AppConfig>): void {
    this._config = { ...this._config, ...updates };
    this.validateConfig();
    logger.info('Configuration updated');
  }

  // Method to check if required credentials are available
  hasPatreonCredentials(): boolean {
    return !!(this._config.patreon.client_id && this._config.patreon.client_secret);
  }

  hasPatreonTokens(): boolean {
    return !!(this._config.patreon.access_token && this._config.patreon.refresh_token);
  }

  // Method to get environment-specific settings
  isDevelopment(): boolean {
    return process.env.NODE_ENV === 'development';
  }

  isProduction(): boolean {
    return process.env.NODE_ENV === 'production';
  }

  isTest(): boolean {
    return process.env.NODE_ENV === 'test';
  }

  // Method to get absolute paths
  getAbsolutePath(relativePath: string): string {
    return path.resolve(process.cwd(), relativePath);
  }

  getDraftsPath(): string {
    return this.getAbsolutePath(this._config.paths.drafts);
  }

  getCollectionsPath(): string {
    return this.getAbsolutePath(this._config.paths.collections);
  }

  getMediaPath(): string {
    return this.getAbsolutePath(this._config.paths.media);
  }

  getLogsPath(): string {
    return this.getAbsolutePath(this._config.paths.logs);
  }

  getTempPath(): string {
    return this.getAbsolutePath(this._config.paths.temp);
  }

  // Method to export configuration (without sensitive data)
  exportSafeConfig(): Partial<AppConfig> {
    const safeConfig = { ...this._config };
    
    // Remove sensitive information
    safeConfig.patreon = {
      ...safeConfig.patreon,
      client_secret: '[REDACTED]',
      access_token: safeConfig.patreon.access_token ? '[REDACTED]' : undefined,
      refresh_token: safeConfig.patreon.refresh_token ? '[REDACTED]' : undefined,
      webhook_secret: safeConfig.patreon.webhook_secret ? '[REDACTED]' : undefined
    };

    return safeConfig;
  }

  // Method to validate file paths exist and create them if needed
  async ensureDirectories(): Promise<void> {
    const fs = await import('fs-extra');
    const directories = [
      this.getDraftsPath(),
      this.getCollectionsPath(),
      this.getMediaPath(),
      this.getLogsPath(),
      this.getTempPath()
    ];

    for (const dir of directories) {
      try {
        await fs.ensureDir(dir);
        logger.debug(`Ensured directory exists: ${dir}`);
      } catch (error) {
        logger.error(`Failed to create directory: ${dir}`, error);
        throw error;
      }
    }
  }
}

// Create and export a singleton instance
export const config = new ConfigManager();

// Export the ConfigManager class for testing
export default ConfigManager;