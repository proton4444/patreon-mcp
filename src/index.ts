#!/usr/bin/env node

import 'dotenv/config';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ErrorCode,
  ListToolsRequestSchema,
  McpError,
  Tool,
} from '@modelcontextprotocol/sdk/types.js';
import * as fs from 'fs-extra';
import * as path from 'path';
import { chromium, type Browser, type Page } from 'playwright';
import { Logger } from './utils/logger';
import { RulesManager } from './rules/rules-manager';

const logger = new Logger({
  level: (process.env.LOG_LEVEL as any) || 'info',
  logToFile: process.env.LOG_TO_FILE === 'true',
  logFilePath: process.env.LOG_FILE_PATH || './logs/patreon-mcp.log'
});

// Tool definitions
const TOOLS: Tool[] = [
  {
    name: 'patreon_create_post',
    description: 'Create and publish a Patreon post with images from directory',
    inputSchema: {
      type: 'object',
      properties: {
        title: {
          type: 'string',
          description: 'Post title'
        },
        content: {
          type: 'string', 
          description: 'Post content/description'
        },
        imageDirectory: {
          type: 'string',
          description: 'Path to directory containing images'
        },
        tags: {
          type: 'array',
          items: { type: 'string' },
          description: 'Array of tags for the post'
        },
        collectionName: {
          type: 'string',
          description: 'Name of collection to create/assign'
        },
        collectionDescription: {
          type: 'string',
          description: 'Description for the collection'
        },
        tierName: {
          type: 'string',
          description: 'Name of tier to restrict access to'
        },
        price: {
          type: 'number',
          description: 'Price for post purchase'
        }
      },
      required: ['title', 'content', 'imageDirectory']
    }
  },
  {
    name: 'patreon_list_files',
    description: 'List image files in a directory',
    inputSchema: {
      type: 'object',
      properties: {
        directory: {
          type: 'string',
          description: 'Directory path to scan'
        },
        extensions: {
          type: 'array',
          items: { type: 'string' },
          description: 'File extensions to include (default: png,jpg,jpeg,gif,webp)'
        }
      },
      required: ['directory']
    }
  },
  {
    name: 'patreon_manage_collection',
    description: 'Create or manage Patreon collections',
    inputSchema: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['create', 'list', 'update', 'delete'],
          description: 'Action to perform'
        },
        name: {
          type: 'string',
          description: 'Collection name'
        },
        description: {
          type: 'string',
          description: 'Collection description'
        }
      },
      required: ['action']
    }
  }
];

class PatreonMCPServer {
  private server: Server;
  private browser: Browser | null = null;
  private page: Page | null = null;

  constructor() {
    this.server = new Server({
      name: 'patreon-mcp',
      version: '1.0.0'
    }, {
      capabilities: {
        tools: {}
      }
    });

    this.setupHandlers();
  }

  private setupHandlers() {
    // List available tools
    this.server.setRequestHandler(ListToolsRequestSchema, async () => ({
      tools: TOOLS
    }));

    // Handle tool calls
    this.server.setRequestHandler(CallToolRequestSchema, async (request) => {
      const { name, arguments: args } = request.params;

      try {
        // Check if user input contains browser rules
        const userInput = JSON.stringify(args);
        const ruleResult = await RulesManager.applyRule(userInput);
        
        if (ruleResult.forceBrowser) {
          logger.info(`Forcing browser usage: ${ruleResult.reason}`);
          for (const [key, value] of Object.entries(ruleResult.envVars)) {
            process.env[key] = value;
          }
        }

        switch (name) {
          case 'patreon_list_files':
            return await this.listFiles(args);
          
          case 'patreon_create_post':
            return await this.createPost(args);
            
          case 'patreon_manage_collection':
            return await this.manageCollection(args);
            
          default:
            throw new Error(`Unknown tool: ${name}`);
        }
      } catch (error) {
        return {
          content: [{
            type: 'text',
            text: `Error: ${error instanceof Error ? error.message : String(error)}`
          }],
          isError: true
        };
      }
    });
  }

  private async listFiles(args: any) {
    const { directory, extensions = ['png', 'jpg', 'jpeg', 'gif', 'webp'] } = args;
    
    if (!await fs.pathExists(directory)) {
      throw new Error(`Directory does not exist: ${directory}`);
    }

    const files = await fs.readdir(directory);
    const imageFiles = files.filter(file => {
      const ext = path.extname(file).toLowerCase().slice(1);
      return extensions.includes(ext);
    });

    const fileDetails = await Promise.all(
      imageFiles.map(async (file) => {
        const filePath = path.join(directory, file);
        const stats = await fs.stat(filePath);
        return {
          name: file,
          path: filePath,
          size: stats.size,
          modified: stats.mtime
        };
      })
    );

    return {
      content: [{
        type: 'text',
        text: JSON.stringify({
          directory,
          totalFiles: fileDetails.length,
          files: fileDetails
        }, null, 2)
      }]
    };
  }

  private async createPost(args: any) {
    const {
      title,
      content,
      imageDirectory,
      tags = [],
      collectionName,
      collectionDescription,
      tierName,
      price
    } = args;

    // Validate image directory exists
    if (!await fs.pathExists(imageDirectory)) {
      throw new Error(`Image directory does not exist: ${imageDirectory}`);
    }

    // Get image files
    const files = await fs.readdir(imageDirectory);
    const imageFiles = files.filter(file => {
      const ext = path.extname(file).toLowerCase();
      return ['.png', '.jpg', '.jpeg', '.gif', '.webp'].includes(ext);
    });

    if (imageFiles.length === 0) {
      throw new Error(`No image files found in directory: ${imageDirectory}`);
    }

    const imagePaths = imageFiles.map(file => path.join(imageDirectory, file));

    // Initialize browser for automation
    await this.initBrowser();

    try {
      // Navigate to Patreon and create post
      await this.page!.goto('https://www.patreon.com');
      
      // Check if login is needed
      const loginButton = await this.page!.locator('a[href*="login"], button[data-tag*="login"], [data-testid*="login"]').first();
      if (await loginButton.count() > 0) {
        await this.loginToPatreon();
      }

      // Navigate to create post
      await this.page!.goto('https://www.patreon.com/posts/new');
      
      // Wait for the page to load
      await this.page!.waitForLoadState('networkidle');

      // Upload images
      await this.uploadImages(imagePaths);

      // Fill post details
      await this.fillPostDetails(title, content, tags, tierName, price);

      // Publish the post
      await this.publishPost();

      return {
        content: [{
          type: 'text',
          text: JSON.stringify({
            success: true,
            title,
            imagesUploaded: imageFiles.length,
            message: 'Post successfully created and published on Patreon'
          }, null, 2)
        }]
      };
    } catch (error) {
      logger.error('Error during post creation:', error);
      throw new Error(`Failed to create post: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      await this.closeBrowser();
    }
  }

  private async manageCollection(args: any) {
    const { action, name, description } = args;

    await this.initBrowser();

    try {
      switch (action) {
        case 'create':
          return await this.createCollection(name, description);
        case 'list':
          return await this.listCollections();
        case 'update':
          return await this.updateCollection(name, description);
        case 'delete':
          return await this.deleteCollection(name);
        default:
          throw new Error(`Unknown collection action: ${action}`);
      }
    } catch (error) {
      logger.error('Error during collection management:', error);
      throw new Error(`Failed to manage collection: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      await this.closeBrowser();
    }
  }

  private async createCollection(name: string, description?: string) {
    logger.info(`Creating collection: ${name}`);

    // Navigate to collections page
    await this.page!.goto('https://www.patreon.com/collections');
    await this.page!.waitForLoadState('networkidle');

    // Click create collection button
    await this.page!.click('button[data-testid*="create-collection"], button[data-tag*="create-collection"]');

    // Fill collection details
    await this.page!.fill('[data-testid*="collection-name"], input[name="collection-name"]', name);
    
    if (description) {
      await this.page!.fill('[data-testid*="collection-description"], textarea[name="collection-description"]', description);
    }

    // Save collection
    await this.page!.click('button[data-testid*="save-collection"], button[type="submit"]');

    // Wait for confirmation
    await this.page!.waitForSelector('[data-testid*="success"], .success-message', { timeout: 10000 });

    return {
      content: [{
        type: 'text',
        text: JSON.stringify({
          action: 'create',
          name,
          description,
          message: 'Collection created successfully'
        }, null, 2)
      }]
    };
  }

  private async listCollections() {
    logger.info('Listing collections...');

    // Navigate to collections page
    await this.page!.goto('https://www.patreon.com/collections');
    await this.page!.waitForLoadState('networkidle');

    // Extract collection information
    const collections = await this.page!.evaluate(() => {
      const collectionElements = document.querySelectorAll('[data-testid*="collection"], .collection-item');
      return Array.from(collectionElements).map(el => ({
        name: el.textContent?.trim() || 'Unknown',
        url: (el as HTMLAnchorElement).href || ''
      }));
    });

    return {
      content: [{
        type: 'text',
        text: JSON.stringify({
          action: 'list',
          collections,
          message: 'Collections retrieved successfully'
        }, null, 2)
      }]
    };
  }

  private async updateCollection(name: string, description: string) {
    logger.info(`Updating collection: ${name}`);

    // Navigate to collections page
    await this.page!.goto('https://www.patreon.com/collections');
    await this.page!.waitForLoadState('networkidle');

    // Find and click the collection to edit
    await this.page!.click(`text="${name}"`);

    // Click edit button
    await this.page!.click('button[data-testid*="edit-collection"], button[data-tag*="edit"]');

    // Update description
    await this.page!.fill('[data-testid*="collection-description"], textarea[name="collection-description"]', description);

    // Save changes
    await this.page!.click('button[data-testid*="save-collection"], button[type="submit"]');

    // Wait for confirmation
    await this.page!.waitForSelector('[data-testid*="success"], .success-message', { timeout: 10000 });

    return {
      content: [{
        type: 'text',
        text: JSON.stringify({
          action: 'update',
          name,
          description,
          message: 'Collection updated successfully'
        }, null, 2)
      }]
    };
  }

  private async deleteCollection(name: string) {
    logger.info(`Deleting collection: ${name}`);

    // Navigate to collections page
    await this.page!.goto('https://www.patreon.com/collections');
    await this.page!.waitForLoadState('networkidle');

    // Find and click the collection to delete
    await this.page!.click(`text="${name}"`);

    // Click delete button
    await this.page!.click('button[data-testid*="delete-collection"], button[data-tag*="delete"]');

    // Confirm deletion
    await this.page!.click('button[data-testid*="confirm-delete"], button[data-tag*="confirm"]');

    // Wait for confirmation
    await this.page!.waitForSelector('[data-testid*="success"], .success-message', { timeout: 10000 });

    return {
      content: [{
        type: 'text',
        text: JSON.stringify({
          action: 'delete',
          name,
          message: 'Collection deleted successfully'
        }, null, 2)
      }]
    };
  }

  private async initBrowser() {
    const forceUsage = process.env.FORCE_BROWSER_USAGE === 'true';
    
    if (!this.browser || forceUsage) {
      logger.info('Launching browser with forced Playwright usage...');
      
      // Always force headless:false when FORCE_BROWSER_USAGE is enabled
      const headlessMode = forceUsage ? false : (process.env.BROWSER_HEADLESS === 'true');
      
      this.browser = await chromium.launch({
        headless: headlessMode,
        // Force browser to always open regardless of conditions
        args: [
          '--disable-blink-features=AutomationControlled',
          '--disable-features=IsolateOrigins,site-per-process',
          '--no-sandbox',
          '--disable-setuid-sandbox',
          '--disable-dev-shm-usage',
          '--disable-accelerated-2d-canvas',
          '--no-first-run',
          '--no-zygote',
          '--disable-gpu',
          '--disable-web-security',
          '--disable-features=VizDisplayCompositor',
          '--enable-automation',
          '--disable-background-timer-throttling',
          '--disable-backgrounding-occluded-windows',
          '--disable-renderer-backgrounding'
        ]
      });
    }
    
    if (!this.page || process.env.FORCE_BROWSER_USAGE === 'true') {
      logger.info('Creating new browser context with forced Playwright settings...');
      
      // Force create new context and page
      if (this.page) {
        await this.page.close();
      }
      
      const context = await this.browser.newContext({
        userAgent: process.env.BROWSER_USER_AGENT || 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        viewport: { 
          width: parseInt(process.env.BROWSER_WIDTH || '1366'), 
          height: parseInt(process.env.BROWSER_HEIGHT || '768') 
        },
        locale: 'en-US',
        timezoneId: 'America/New_York',
        // Force visible browser
        recordVideo: process.env.FORCE_BROWSER_USAGE === 'true' ? { dir: './logs/videos' } : undefined
      });
      
      this.page = await context.newPage();
      
      // Enhanced anti-detection measures
      await this.page.addInitScript(() => {
        // Remove webdriver property
        Object.defineProperty(navigator, 'webdriver', {
          get: () => undefined,
        });
        
        // Override plugins
        Object.defineProperty(navigator, 'plugins', {
          get: () => [1, 2, 3, 4, 5],
        });
        
        // Override languages
        Object.defineProperty(navigator, 'languages', {
          get: () => ['en-US', 'en'],
        });
        
        // Mock screen resolution
        Object.defineProperty(screen, 'width', {
          get: () => 1366,
        });
        Object.defineProperty(screen, 'height', {
          get: () => 768,
        });
        
        // Mock additional properties to appear more human
        Object.defineProperty(navigator, 'platform', {
          get: () => 'Win32',
        });
        
        Object.defineProperty(navigator, 'hardwareConcurrency', {
          get: () => 8,
        });
        
        Object.defineProperty(navigator, 'deviceMemory', {
          get: () => 8,
        });
      });
      
      // Force navigation to Patreon on initialization
      if (process.env.FORCE_BROWSER_USAGE === 'true') {
        logger.info('Force navigation to Patreon for immediate usage...');
        await this.page.goto('https://www.patreon.com', { waitUntil: 'networkidle' });
      }
    }
  }

  private async closeBrowser() {
    if (this.page) {
      // Clear browser data/cookies between attempts
      try {
        const client = await this.page.context().newCDPSession(this.page);
        await client.send('Network.clearBrowserCookies');
        await client.send('Network.clearBrowserCache');
        await client.send('Storage.clearDataForOrigin', {
          origin: '*',
          storageTypes: 'cookies,localStorage,sessionStorage,indexeddb'
        });
      } catch (e) {
        logger.debug('Could not clear browser data:', e);
      }
      
      await this.page.close();
      this.page = null;
    }
    
    if (this.browser) {
      await this.browser.close();
      this.browser = null;
    }
  }

  private async loginToPatreon() {
    const email = process.env.PATREON_EMAIL;
    const password = process.env.PATREON_PASSWORD;

    if (!email || !password) {
      throw new Error('PATREON_EMAIL and PATREON_PASSWORD must be set in environment variables');
    }

    logger.info('Logging into Patreon...');

    // Rate limiting - wait between attempts
    const lastLoginAttempt = process.env.LAST_LOGIN_ATTEMPT;
    if (lastLoginAttempt) {
      const timeSinceLastAttempt = Date.now() - parseInt(lastLoginAttempt);
      const minDelay = 5000; // 5 seconds minimum between attempts
      if (timeSinceLastAttempt < minDelay) {
        const waitTime = minDelay - timeSinceLastAttempt;
        logger.info(`Rate limiting: waiting ${waitTime}ms before next attempt`);
        await this.page!.waitForTimeout(waitTime);
      }
    }
    process.env.LAST_LOGIN_ATTEMPT = Date.now().toString();

    try {
      // Navigate directly to login page
      logger.debug('Navigating to Patreon login page...');
      await this.page!.goto('https://www.patreon.com/login', { waitUntil: 'networkidle' });
      
      // Take screenshot for debugging
      if (process.env.BROWSER_HEADLESS === 'false') {
        await this.page!.screenshot({ path: './logs/patreon-login-page.png', fullPage: true });
      }

      // Handle cookie popup if it appears
      try {
        // Try multiple cookie acceptance strategies
        const cookieButtonSelectors = [
          'button[data-testid="accept-cookies"]',
          'button[data-testid="accept-all-cookies"]',
          'button[id*="accept"]',
          'button[class*="cookie-accept"]',
          'button[class*="accept-cookies"]'
        ];
        
        // First try exact text matching
        const acceptTexts = ['Accept', 'I Agree', 'Accept All', 'Accept Cookies', 'OK', 'Got it'];
        
        for (const text of acceptTexts) {
          try {
            const button = await this.page!.getByRole('button', { name: new RegExp(text, 'i') }).first();
            if (await button.isVisible({ timeout: 3000 })) {
              await button.click();
              logger.debug(`Cookie popup accepted via text: ${text}`);
              await this.page!.waitForTimeout(1000);
              break;
            }
          } catch (e) {
            // Continue to next text option
          }
        }
        
        // Fallback to CSS selectors
        for (const selector of cookieButtonSelectors) {
          try {
            const cookieButton = await this.page!.waitForSelector(selector, { timeout: 3000 });
            if (cookieButton) {
              await cookieButton.click();
              logger.debug(`Cookie popup accepted via selector: ${selector}`);
              await this.page!.waitForTimeout(1000);
              break;
            }
          } catch (e) {
            // Continue to next selector
          }
        }
      } catch (e) {
        logger.debug('No cookie popup found or already accepted');
      }
      
      // Take screenshot after handling cookie popup
      if (process.env.BROWSER_HEADLESS === 'false') {
        await this.page!.screenshot({ path: './logs/login_page_after_cookies.png', fullPage: true });
      }

      // Wait for login form with more specific selectors
      logger.debug('Waiting for login form...');
      await this.page!.waitForSelector('input[data-testid="email-input"], input[type="email"], #email, [name="email"]', { timeout: 30000 });

      // Fill login credentials with proper state checking
      const emailSelector = this.page!.locator('input[data-testid="email-input"], input[type="email"], #email, [name="email"]').first();
      const passwordSelector = this.page!.locator('input[data-testid="password-input"], input[type="password"], #password, [name="password"], input[name="current-password"]').first();
      
      logger.debug('Filling email...');
      await emailSelector.waitFor({ state: 'visible', timeout: 10000 });
      await emailSelector.click();
      await emailSelector.clear();
      await emailSelector.pressSequentially(email);
      
      // Verify email was filled correctly
      const emailValue = await emailSelector.inputValue();
      if (emailValue !== email) {
        throw new Error(`Email field not filled correctly. Expected: ${email}, Got: ${emailValue}`);
      }
      
      // Take screenshot after email filling
      if (process.env.BROWSER_HEADLESS === 'false') {
        await this.page!.screenshot({ path: './logs/login_after_email.png', fullPage: true });
      }
      
      // Small delay to ensure page is ready
      await this.page!.waitForTimeout(1000);
      
      logger.debug('Filling password...');
      await passwordSelector.waitFor({ state: 'visible', timeout: 10000 });
      
      // Ensure password field is enabled and not disabled
      const isDisabled = await passwordSelector.evaluate(el => (el as HTMLInputElement).disabled);
      if (isDisabled) {
        logger.debug('Password field is disabled, waiting...');
        await this.page!.waitForTimeout(2000);
      }
      
      // Check for and close any overlays or modals
      const overlaySelectors = [
        '[data-testid="close-button"]',
        '.close',
        '[aria-label="Close"]',
        '.modal-close',
        '.overlay-close'
      ];
      
      for (const overlaySelector of overlaySelectors) {
        const overlay = this.page!.locator(overlaySelector).first();
        if (await overlay.count() > 0 && await overlay.isVisible()) {
          logger.debug('Found overlay, closing...');
          await overlay.click();
          await this.page!.waitForTimeout(500);
          break;
        }
      }
      
      // Scroll element into view if needed
      await passwordSelector.scrollIntoViewIfNeeded();
      
      // Retry mechanism for password field with force interaction
      let attempts = 0;
      const maxAttempts = 3;
      
      while (attempts < maxAttempts) {
        try {
          // Ensure element is ready
          await passwordSelector.waitFor({ state: 'attached', timeout: 5000 });
          await passwordSelector.waitFor({ state: 'visible', timeout: 5000 });
          
          // Force focus using JavaScript
          const passwordElement = await passwordSelector.elementHandle();
          if (passwordElement) {
            await this.page!.evaluate((element) => {
              const input = element as HTMLInputElement;
              input.focus();
              input.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }, passwordElement);
          }
          
          // Try multiple interaction methods
          await passwordSelector.clear();
          await passwordSelector.pressSequentially(password);
          break;
        } catch (error) {
          attempts++;
          if (attempts >= maxAttempts) {
        // Specific password field handling with debugging
      // Wait for password field to be visible and interactive
      await this.page!.waitForSelector('input[name="current-password"]', { state: 'visible', timeout: 10000 });
      await this.page!.click('input[name="current-password"]');
      await this.page!.waitForTimeout(1000);
      
      // Force visibility if needed
      await this.page!.evaluate(() => {
        const pwd = document.querySelector('input[name="current-password"]');
        if (pwd) (pwd as HTMLElement).style.display = 'block';
      });
      
      // Take screenshot before password entry
      if (process.env.BROWSER_HEADLESS === 'false') {
        await this.page!.screenshot({ path: './logs/login_before_password.png', fullPage: true });
      }
      
      // Fill password with specific approach
      const passwordField = await this.page!.locator('input[name="current-password"]');
      await passwordField.clear();
      await passwordField.fill(password);
      
      // Verify password was filled correctly
      const passwordValue = await passwordField.inputValue();
      if (passwordValue !== password) {
        throw new Error(`Password field not filled correctly. Expected: ${password}, Got: ${passwordValue}`);
      }
          }
          logger.debug(`Password fill attempt ${attempts} failed, retrying...`);
          await this.page!.waitForTimeout(2000);
        }
      }

      // Submit login form with specific selector}
      
      // Verify both fields are filled correctly
      const finalEmailValue = await emailSelector.inputValue();
      const finalPasswordValue = await passwordSelector.inputValue();
      
      if (finalEmailValue !== email || finalPasswordValue !== password) {
        throw new Error(`Fields not filled correctly. Email: ${finalEmailValue}, Password: ${finalPasswordValue ? '[HIDDEN]' : '[EMPTY]'}`);
      }
      
      logger.debug('All fields filled successfully');
      
      // Take screenshot after both fields are filled
      if (process.env.BROWSER_HEADLESS === 'false') {
        await this.page!.screenshot({ path: './logs/login_form_complete.png', fullPage: true });
      }
      
      logger.debug('Submitting login form...');
      const submitButton = await this.page!.locator('button[data-testid="login-submit"], button[type="submit"], [data-tag="login-submit"]').first();
      await submitButton.waitFor({ state: 'visible', timeout: 10000 });
      await submitButton.click();

      // Wait a moment for any CAPTCHA or security checks to appear
      await this.page!.waitForTimeout(2000);
      
      // Check for CAPTCHA or bot detection immediately after submit
      logger.debug('Checking for CAPTCHA or bot detection...');
      const captchaIndicators = [
        'iframe[src*="recaptcha"]',
        '[data-testid="captcha"]',
        '.g-recaptcha',
        '[class*="captcha"]',
        '[id*="captcha"]',
        'h1:has-text("Security Check")',
        'h1:has-text("Are you a robot")',
        'h2:has-text("Verify you are human")',
        '[data-testid="challenge"]',
        '.challenge-container',
        'text="I am not a robot"',
        'text="Complete the challenge"'
      ];
      
      for (const indicator of captchaIndicators) {
        try {
          const captchaElement = await this.page!.locator(indicator).first();
          if (await captchaElement.count() > 0 && await captchaElement.isVisible({ timeout: 3000 })) {
            logger.warn('CAPTCHA or bot detection detected');
            
            // Take screenshot of CAPTCHA
            if (process.env.BROWSER_HEADLESS === 'false') {
              await this.page!.screenshot({ path: './logs/patreon-captcha-detected.png', fullPage: true });
            }
            
            throw new Error('CAPTCHA or bot detection challenge detected. Please complete the verification manually or try again later.');
          }
        } catch (e) {
          // Continue checking other indicators
        }
      }
      
      // Check for suspicious activity warnings
      const warningSelectors = [
        'text="suspicious activity"',
        'text="unusual activity"',
        'text="security check"',
        'text="verify your identity"',
        'text="too many attempts"',
        'text="temporarily blocked"',
        'text="rate limit"',
        'text="try again later"'
      ];
      
      for (const warning of warningSelectors) {
        try {
          const warningElement = await this.page!.locator(warning).first();
          if (await warningElement.count() > 0 && await warningElement.isVisible({ timeout: 3000 })) {
            const warningText = await warningElement.textContent();
            logger.warn(`Suspicious activity warning: ${warningText}`);
            
            if (process.env.BROWSER_HEADLESS === 'false') {
              await this.page!.screenshot({ path: './logs/patreon-warning-detected.png', fullPage: true });
            }
            
            throw new Error(`Suspicious activity detected: ${warningText}. Please wait and try again later.`);
          }
        } catch (e) {
          // Continue checking other warnings
        }
      }

      // Wait for successful login with multiple possible success indicators
      logger.debug('Waiting for login completion...');
      await this.page!.waitForLoadState('networkidle');
      
      // Take screenshot after login attempt
      if (process.env.BROWSER_HEADLESS === 'false') {
        await this.page!.screenshot({ path: './logs/patreon-after-login.png', fullPage: true });
      }

      // Check for successful login indicators
      await this.page!.waitForSelector('[data-testid="user-menu"], [data-testid="dashboard"], .sc-gswNZR, nav[role="navigation"], [href*="/posts"]',
        { timeout: 60000 });
      
      // Verify we're on the correct page
      const currentUrl = this.page!.url();
      if (currentUrl.includes('login') || currentUrl.includes('signin')) {
        throw new Error('Still on login page - login may have failed');
      }
      
      logger.info('Successfully logged into Patreon');
      
      // Take final screenshot
      if (process.env.BROWSER_HEADLESS === 'false') {
        await this.page!.screenshot({ path: './logs/patreon-logged-in.png', fullPage: true });
      }
      
    } catch (error) {
      // Take error screenshot for debugging
      if (process.env.BROWSER_HEADLESS === 'false') {
        await this.page!.screenshot({ path: './logs/patreon-login-error.png', fullPage: true }).catch(() => {});
      }
      
      const currentUrl = this.page!.url();
      
      // Check for specific error conditions
      if (currentUrl.includes('challenge') || currentUrl.includes('captcha') || currentUrl.includes('security')) {
        logger.warn('Login may require additional verification (2FA/captcha/security check)');
        throw new Error('Login requires additional verification. Please check the browser window and complete any required steps.');
      }
      
      // Check for error messages
      const errorSelectors = [
        '[data-testid="error-message"]',
        '.error',
        '.alert-danger',
        '[class*="error"]',
        '[role="alert"]'
      ];
      
      for (const selector of errorSelectors) {
        const errorElement = await this.page!.locator(selector).first();
        if (await errorElement.count() > 0) {
          const errorText = await errorElement.textContent();
          if (errorText && errorText.trim()) {
            throw new Error(`Login failed: ${errorText.trim()}`);
          }
        }
      }
      
      // Check if we're stuck on login page
      if (currentUrl.includes('login') || currentUrl.includes('signin')) {
        throw new Error(`Login failed - still on login page. Current URL: ${currentUrl}`);
      }
      
      throw new Error(`Login error: ${error}`);
    }
  }

  private async uploadImages(imagePaths: string[]) {
    logger.info(`Uploading ${imagePaths.length} images...`);

    // Look for file upload input
    const fileInput = await this.page!.locator('input[type="file"], [data-testid*="file-upload"], [data-tag*="upload"]');
    
    if (await fileInput.count() === 0) {
      // Try clicking upload button first
      await this.page!.click('button[data-testid*="upload"], button[data-tag*="upload"]');
      await this.page!.waitForSelector('input[type="file"]', { timeout: 5000 });
    }

    // Upload each image
    for (const imagePath of imagePaths) {
      await this.page!.setInputFiles('input[type="file"]', imagePath);
      
      // Wait for upload to complete
      await this.page!.waitForSelector('[data-testid*="uploaded"], .upload-success', { timeout: 30000 });
    }

    logger.info('All images uploaded successfully');
  }

  private async fillPostDetails(title: string, content: string, tags: string[], tierName?: string, price?: number) {
    logger.info('Filling post details...');

    // Fill title
    await this.page!.fill('[data-testid*="title"], input[name="title"], textarea[name="title"]', title);

    // Fill content
    await this.page!.fill('[data-testid*="content"], textarea[name="content"], [contenteditable="true"]', content);

    // Add tags if provided
    if (tags.length > 0) {
      for (const tag of tags) {
        await this.page!.fill('[data-testid*="tag"], input[name="tag"], [placeholder*="tag"]', tag);
        await this.page!.keyboard.press('Enter');
      }
    }

    // Configure tier/pricing if provided
    if (tierName || price) {
      await this.page!.click('[data-testid*="tier"], button[data-tag*="tier"]');
      
      if (tierName) {
        await this.page!.fill('[data-testid*="tier-name"], input[name="tier"]', tierName);
      }
      
      if (price) {
        await this.page!.fill('[data-testid*="price"], input[name="price"]', price.toString());
      }
    }

    logger.info('Post details filled successfully');
  }

  private async publishPost() {
    logger.info('Publishing post...');

    // Click publish button
    await this.page!.click('button[data-testid*="publish"], button[data-tag*="publish"], [type="submit"]');

    // Wait for confirmation
    await this.page!.waitForSelector('[data-testid*="success"], .success-message, [data-tag*="success"]', { timeout: 30000 });

    logger.info('Post published successfully');
  }

  async run() {
    const transport = new StdioServerTransport();
    await this.server.connect(transport);
    console.error('Patreon MCP Server running on stdio');
  }
}

// Start the server
const server = new PatreonMCPServer();
server.run().catch(console.error);