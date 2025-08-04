import { Tool } from '@modelcontextprotocol/sdk/types.js';
import { chromium, firefox, webkit, Browser, Page, BrowserContext } from 'playwright';
import { logger } from '../utils/logger.js';

export const browserAutomationTool: Tool = {
  name: 'browser_automation',
  description: 'Automate browser interactions for Patreon content management',
  inputSchema: {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        enum: ['navigate', 'click', 'type', 'screenshot', 'extract_text', 'wait_for_element', 'scroll'],
        description: 'The browser action to perform'
      },
      url: {
        type: 'string',
        description: 'URL to navigate to (for navigate action)'
      },
      selector: {
        type: 'string',
        description: 'CSS selector for element interactions'
      },
      text: {
        type: 'string',
        description: 'Text to type (for type action)'
      },
      browser: {
        type: 'string',
        enum: ['chromium', 'firefox', 'webkit'],
        description: 'Browser engine to use',
        default: 'chromium'
      },
      headless: {
        type: 'boolean',
        description: 'Run browser in headless mode',
        default: true
      },
      timeout: {
        type: 'number',
        description: 'Timeout in milliseconds',
        default: 30000
      }
    },
    required: ['action']
  }
};

export class BrowserAutomation {
  private static browser: Browser | null = null;
  private static context: BrowserContext | null = null;
  private static page: Page | null = null;

  static async execute(args: {
    action: string;
    url?: string;
    selector?: string;
    text?: string;
    browser?: string;
    headless?: boolean;
    timeout?: number;
  }) {
    const {
      action,
      url,
      selector,
      text,
      browser = 'chromium',
      headless = true,
      timeout = 30000
    } = args;

    try {
      await this.ensureBrowser(browser, headless);

      switch (action) {
        case 'navigate':
          return await this.navigate(url!, timeout);
        case 'click':
          return await this.click(selector!, timeout);
        case 'type':
          return await this.type(selector!, text!, timeout);
        case 'screenshot':
          return await this.screenshot();
        case 'extract_text':
          return await this.extractText(selector);
        case 'wait_for_element':
          return await this.waitForElement(selector!, timeout);
        case 'scroll':
          return await this.scroll(selector);
        default:
          throw new Error(`Unknown action: ${action}`);
      }
    } catch (error) {
      logger.error(`Browser automation error:`, error);
      throw error;
    }
  }

  private static async ensureBrowser(browserType: string, headless: boolean) {
    if (!this.browser) {
      switch (browserType) {
        case 'chromium':
          this.browser = await chromium.launch({ headless });
          break;
        case 'firefox':
          this.browser = await firefox.launch({ headless });
          break;
        case 'webkit':
          this.browser = await webkit.launch({ headless });
          break;
        default:
          throw new Error(`Unknown browser: ${browserType}`);
      }
      this.context = await this.browser.newContext();
      this.page = await this.context.newPage();
      logger.info(`Launched ${browserType} browser`);
    }
  }

  private static async navigate(url: string, timeout: number) {
    if (!this.page) throw new Error('Browser not initialized');
    
    await this.page.goto(url, { timeout });
    logger.info(`Navigated to: ${url}`);
    return { success: true, message: `Navigated to ${url}` };
  }

  private static async click(selector: string, timeout: number) {
    if (!this.page) throw new Error('Browser not initialized');
    
    await this.page.click(selector, { timeout });
    logger.info(`Clicked element: ${selector}`);
    return { success: true, message: `Clicked ${selector}` };
  }

  private static async type(selector: string, text: string, timeout: number) {
    if (!this.page) throw new Error('Browser not initialized');
    
    await this.page.fill(selector, text, { timeout });
    logger.info(`Typed text into: ${selector}`);
    return { success: true, message: `Typed text into ${selector}` };
  }

  private static async screenshot() {
    if (!this.page) throw new Error('Browser not initialized');
    
    const screenshot = await this.page.screenshot({ type: 'png' });
    logger.info('Took screenshot');
    return { success: true, screenshot: screenshot.toString('base64') };
  }

  private static async extractText(selector?: string) {
    if (!this.page) throw new Error('Browser not initialized');
    
    const text = selector 
      ? await this.page.textContent(selector)
      : await this.page.textContent('body');
    
    logger.info(`Extracted text from: ${selector || 'body'}`);
    return { success: true, text };
  }

  private static async waitForElement(selector: string, timeout: number) {
    if (!this.page) throw new Error('Browser not initialized');
    
    await this.page.waitForSelector(selector, { timeout });
    logger.info(`Element appeared: ${selector}`);
    return { success: true, message: `Element ${selector} is visible` };
  }

  private static async scroll(selector?: string) {
    if (!this.page) throw new Error('Browser not initialized');
    
    if (selector) {
      await this.page.locator(selector).scrollIntoViewIfNeeded();
      logger.info(`Scrolled to element: ${selector}`);
    } else {
      await this.page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      logger.info('Scrolled to bottom of page');
    }
    return { success: true, message: 'Scroll completed' };
  }

  static async close() {
    if (this.browser) {
      await this.browser.close();
      this.browser = null;
      this.context = null;
      this.page = null;
      logger.info('Browser closed');
    }
  }
}

// Cleanup on process exit
process.on('exit', () => {
  BrowserAutomation.close();
});

process.on('SIGINT', () => {
  BrowserAutomation.close();
  process.exit(0);
});