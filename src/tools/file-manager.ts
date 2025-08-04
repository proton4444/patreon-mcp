import { Tool } from '@modelcontextprotocol/sdk/types.js';
import * as fs from 'fs-extra';
import * as path from 'path';
import { logger } from '../utils/logger.js';

export const fileManagerTool: Tool = {
  name: 'file_manager',
  description: 'Manage files and directories for Patreon content creation',
  inputSchema: {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        enum: ['create', 'read', 'write', 'delete', 'list', 'copy', 'move'],
        description: 'The file operation to perform'
      },
      path: {
        type: 'string',
        description: 'The file or directory path'
      },
      content: {
        type: 'string',
        description: 'Content to write (for write action)'
      },
      destination: {
        type: 'string',
        description: 'Destination path (for copy/move actions)'
      },
      recursive: {
        type: 'boolean',
        description: 'Whether to perform recursive operations',
        default: false
      }
    },
    required: ['action', 'path']
  }
};

export class FileManager {
  static async execute(args: {
    action: string;
    path: string;
    content?: string;
    destination?: string;
    recursive?: boolean;
  }) {
    const { action, path: filePath, content, destination, recursive = false } = args;

    try {
      switch (action) {
        case 'create':
          return await this.createFile(filePath, content || '');
        case 'read':
          return await this.readFile(filePath);
        case 'write':
          return await this.writeFile(filePath, content || '');
        case 'delete':
          return await this.deleteFile(filePath, recursive);
        case 'list':
          return await this.listDirectory(filePath);
        case 'copy':
          return await this.copyFile(filePath, destination!);
        case 'move':
          return await this.moveFile(filePath, destination!);
        default:
          throw new Error(`Unknown action: ${action}`);
      }
    } catch (error) {
      logger.error(`File manager error:`, error);
      throw error;
    }
  }

  private static async createFile(filePath: string, content: string) {
    await fs.ensureDir(path.dirname(filePath));
    await fs.writeFile(filePath, content);
    logger.info(`Created file: ${filePath}`);
    return { success: true, message: `File created: ${filePath}` };
  }

  private static async readFile(filePath: string) {
    const content = await fs.readFile(filePath, 'utf-8');
    logger.info(`Read file: ${filePath}`);
    return { success: true, content };
  }

  private static async writeFile(filePath: string, content: string) {
    await fs.writeFile(filePath, content);
    logger.info(`Wrote to file: ${filePath}`);
    return { success: true, message: `File written: ${filePath}` };
  }

  private static async deleteFile(filePath: string, recursive: boolean) {
    if (recursive) {
      await fs.remove(filePath);
    } else {
      await fs.unlink(filePath);
    }
    logger.info(`Deleted: ${filePath}`);
    return { success: true, message: `Deleted: ${filePath}` };
  }

  private static async listDirectory(dirPath: string) {
    const items = await fs.readdir(dirPath, { withFileTypes: true });
    const result = items.map(item => ({
      name: item.name,
      type: item.isDirectory() ? 'directory' : 'file',
      path: path.join(dirPath, item.name)
    }));
    logger.info(`Listed directory: ${dirPath}`);
    return { success: true, items: result };
  }

  private static async copyFile(source: string, destination: string) {
    await fs.copy(source, destination);
    logger.info(`Copied ${source} to ${destination}`);
    return { success: true, message: `Copied ${source} to ${destination}` };
  }

  private static async moveFile(source: string, destination: string) {
    await fs.move(source, destination);
    logger.info(`Moved ${source} to ${destination}`);
    return { success: true, message: `Moved ${source} to ${destination}` };
  }
}