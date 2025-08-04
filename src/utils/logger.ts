import * as fs from 'fs-extra';
import * as path from 'path';

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface LogEntry {
  timestamp: string;
  level: LogLevel;
  message: string;
  data?: any;
  source?: string;
}

export class Logger {
  private logLevel: LogLevel;
  private logToFile: boolean;
  private logFilePath: string;
  private maxLogFileSize: number;
  private maxLogFiles: number;

  constructor(options: {
    level?: LogLevel;
    logToFile?: boolean;
    logFilePath?: string;
    maxLogFileSize?: number;
    maxLogFiles?: number;
  } = {}) {
    this.logLevel = options.level || 'info';
    this.logToFile = options.logToFile || true;
    this.logFilePath = options.logFilePath || './logs/patreon-mcp.log';
    this.maxLogFileSize = options.maxLogFileSize || 10 * 1024 * 1024; // 10MB
    this.maxLogFiles = options.maxLogFiles || 5;

    if (this.logToFile) {
      this.ensureLogDirectory();
    }
  }

  private ensureLogDirectory(): void {
    const logDir = path.dirname(this.logFilePath);
    if (!fs.existsSync(logDir)) {
      fs.ensureDirSync(logDir);
    }
  }

  private shouldLog(level: LogLevel): boolean {
    const levels: LogLevel[] = ['debug', 'info', 'warn', 'error'];
    const currentLevelIndex = levels.indexOf(this.logLevel);
    const messageLevelIndex = levels.indexOf(level);
    return messageLevelIndex >= currentLevelIndex;
  }

  private formatMessage(entry: LogEntry): string {
    const timestamp = entry.timestamp;
    const level = entry.level.toUpperCase().padEnd(5);
    const source = entry.source ? `[${entry.source}] ` : '';
    const data = entry.data ? ` ${JSON.stringify(entry.data)}` : '';
    
    return `${timestamp} ${level} ${source}${entry.message}${data}`;
  }

  private async writeToFile(message: string): Promise<void> {
    if (!this.logToFile) return;

    try {
      // Check if log rotation is needed
      if (fs.existsSync(this.logFilePath)) {
        const stats = await fs.stat(this.logFilePath);
        if (stats.size >= this.maxLogFileSize) {
          await this.rotateLogFiles();
        }
      }

      await fs.appendFile(this.logFilePath, message + '\n');
    } catch (error) {
      console.error('Failed to write to log file:', error);
    }
  }

  private async rotateLogFiles(): Promise<void> {
    try {
      const logDir = path.dirname(this.logFilePath);
      const logFileName = path.basename(this.logFilePath, '.log');
      const logExt = '.log';

      // Remove oldest log file if we've reached the limit
      const oldestLogFile = path.join(logDir, `${logFileName}.${this.maxLogFiles}${logExt}`);
      if (fs.existsSync(oldestLogFile)) {
        await fs.remove(oldestLogFile);
      }

      // Rotate existing log files
      for (let i = this.maxLogFiles - 1; i >= 1; i--) {
        const currentFile = path.join(logDir, `${logFileName}.${i}${logExt}`);
        const nextFile = path.join(logDir, `${logFileName}.${i + 1}${logExt}`);
        
        if (fs.existsSync(currentFile)) {
          await fs.move(currentFile, nextFile);
        }
      }

      // Move current log file to .1
      const firstRotatedFile = path.join(logDir, `${logFileName}.1${logExt}`);
      await fs.move(this.logFilePath, firstRotatedFile);
    } catch (error) {
      console.error('Failed to rotate log files:', error);
    }
  }

  private log(level: LogLevel, message: string, data?: any, source?: string): void {
    if (!this.shouldLog(level)) return;

    const entry: LogEntry = {
      timestamp: new Date().toISOString(),
      level,
      message,
      data,
      source
    };

    const formattedMessage = this.formatMessage(entry);

    // Console output with colors
    const colors = {
      debug: '\x1b[36m', // Cyan
      info: '\x1b[32m',  // Green
      warn: '\x1b[33m',  // Yellow
      error: '\x1b[31m'  // Red
    };
    const reset = '\x1b[0m';
    
    console.log(`${colors[level]}${formattedMessage}${reset}`);

    // File output
    this.writeToFile(formattedMessage);
  }

  debug(message: string, data?: any, source?: string): void {
    this.log('debug', message, data, source);
  }

  info(message: string, data?: any, source?: string): void {
    this.log('info', message, data, source);
  }

  warn(message: string, data?: any, source?: string): void {
    this.log('warn', message, data, source);
  }

  error(message: string, data?: any, source?: string): void {
    this.log('error', message, data, source);
  }

  // Convenience methods for common logging patterns
  apiCall(method: string, url: string, status?: number): void {
    this.info(`API ${method} ${url}${status ? ` - ${status}` : ''}`, undefined, 'API');
  }

  browserAction(action: string, details?: string): void {
    this.info(`Browser: ${action}${details ? ` - ${details}` : ''}`, undefined, 'BROWSER');
  }

  fileOperation(operation: string, path: string, success: boolean): void {
    const level = success ? 'info' : 'error';
    this.log(level, `File ${operation}: ${path}`, undefined, 'FILE');
  }

  toolExecution(toolName: string, action: string, duration?: number): void {
    const message = `Tool ${toolName}: ${action}${duration ? ` (${duration}ms)` : ''}`;
    this.info(message, undefined, 'TOOL');
  }

  // Method to change log level at runtime
  setLogLevel(level: LogLevel): void {
    this.logLevel = level;
    this.info(`Log level changed to: ${level}`);
  }

  // Method to get current log level
  getLogLevel(): LogLevel {
    return this.logLevel;
  }

  // Method to clear log files
  async clearLogs(): Promise<void> {
    try {
      const logDir = path.dirname(this.logFilePath);
      const files = await fs.readdir(logDir);
      
      for (const file of files) {
        if (file.endsWith('.log')) {
          await fs.remove(path.join(logDir, file));
        }
      }
      
      this.info('Log files cleared');
    } catch (error) {
      this.error('Failed to clear log files', error);
    }
  }

  // Method to get recent log entries
  async getRecentLogs(lines: number = 100): Promise<string[]> {
    try {
      if (!fs.existsSync(this.logFilePath)) {
        return [];
      }

      const content = await fs.readFile(this.logFilePath, 'utf-8');
      const allLines = content.split('\n').filter(line => line.trim());
      
      return allLines.slice(-lines);
    } catch (error) {
      this.error('Failed to read log file', error);
      return [];
    }
  }
}

// Create and export a default logger instance
export const logger = new Logger({
  level: (process.env.LOG_LEVEL as LogLevel) || 'info',
  logToFile: process.env.LOG_TO_FILE !== 'false',
  logFilePath: process.env.LOG_FILE_PATH || './logs/patreon-mcp.log'
});

// Export the Logger class for custom instances
export default Logger;