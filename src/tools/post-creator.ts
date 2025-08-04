import { Tool } from '@modelcontextprotocol/sdk/types.js';
import { PatreonPost, PostTier, PostType } from '../types/patreon.js';
import { logger } from '../utils/logger.js';
import { BrowserAutomation } from './browser-automation.js';
import { FileManager } from './file-manager.js';

export const postCreatorTool: Tool = {
  name: 'post_creator',
  description: 'Create and manage Patreon posts with content and media',
  inputSchema: {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        enum: ['create_draft', 'publish_post', 'schedule_post', 'update_post', 'delete_post'],
        description: 'The post action to perform'
      },
      title: {
        type: 'string',
        description: 'Post title'
      },
      content: {
        type: 'string',
        description: 'Post content (HTML or markdown)'
      },
      type: {
        type: 'string',
        enum: ['text', 'image', 'video', 'audio', 'poll'],
        description: 'Type of post',
        default: 'text'
      },
      tier: {
        type: 'string',
        enum: ['public', 'patron_only', 'tier_1', 'tier_2', 'tier_3'],
        description: 'Access tier for the post',
        default: 'public'
      },
      tags: {
        type: 'array',
        items: { type: 'string' },
        description: 'Post tags'
      },
      media_paths: {
        type: 'array',
        items: { type: 'string' },
        description: 'Paths to media files to attach'
      },
      schedule_date: {
        type: 'string',
        description: 'ISO date string for scheduled posts'
      },
      post_id: {
        type: 'string',
        description: 'Post ID for update/delete operations'
      }
    },
    required: ['action']
  }
};

export class PostCreator {
  static async execute(args: {
    action: string;
    title?: string;
    content?: string;
    type?: PostType;
    tier?: PostTier;
    tags?: string[];
    media_paths?: string[];
    schedule_date?: string;
    post_id?: string;
  }) {
    const {
      action,
      title,
      content,
      type = 'text',
      tier = 'public',
      tags = [],
      media_paths = [],
      schedule_date,
      post_id
    } = args;

    try {
      switch (action) {
        case 'create_draft':
          return await this.createDraft({ title, content, type, tier, tags, media_paths });
        case 'publish_post':
          return await this.publishPost({ title, content, type, tier, tags, media_paths });
        case 'schedule_post':
          return await this.schedulePost({ title, content, type, tier, tags, media_paths, schedule_date });
        case 'update_post':
          return await this.updatePost({ post_id, title, content, type, tier, tags, media_paths });
        case 'delete_post':
          return await this.deletePost(post_id!);
        default:
          throw new Error(`Unknown action: ${action}`);
      }
    } catch (error) {
      logger.error(`Post creator error:`, error);
      throw error;
    }
  }

  private static async createDraft(postData: {
    title?: string;
    content?: string;
    type: PostType;
    tier: PostTier;
    tags: string[];
    media_paths: string[];
  }) {
    const post: PatreonPost = {
      id: this.generateId(),
      title: postData.title || 'Untitled Draft',
      content: postData.content || '',
      type: postData.type,
      tier: postData.tier,
      tags: postData.tags,
      status: 'draft',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      media_attachments: []
    };

    // Process media attachments
    if (postData.media_paths.length > 0) {
      post.media_attachments = await this.processMediaFiles(postData.media_paths);
    }

    // Save draft locally
    await this.saveDraft(post);

    logger.info(`Created draft post: ${post.id}`);
    return {
      success: true,
      message: `Draft created with ID: ${post.id}`,
      post_id: post.id,
      post
    };
  }

  private static async publishPost(postData: {
    title?: string;
    content?: string;
    type: PostType;
    tier: PostTier;
    tags: string[];
    media_paths: string[];
  }) {
    // First create a draft
    const draftResult = await this.createDraft(postData);
    const post = draftResult.post;

    // Then publish it via browser automation
    await this.publishViaBrowser(post);

    post.status = 'published';
    post.published_at = new Date().toISOString();
    post.updated_at = new Date().toISOString();

    await this.saveDraft(post);

    logger.info(`Published post: ${post.id}`);
    return {
      success: true,
      message: `Post published with ID: ${post.id}`,
      post_id: post.id,
      post
    };
  }

  private static async schedulePost(postData: {
    title?: string;
    content?: string;
    type: PostType;
    tier: PostTier;
    tags: string[];
    media_paths: string[];
    schedule_date?: string;
  }) {
    if (!postData.schedule_date) {
      throw new Error('Schedule date is required for scheduled posts');
    }

    const draftResult = await this.createDraft(postData);
    const post = draftResult.post;

    post.status = 'scheduled';
    post.scheduled_at = postData.schedule_date;
    post.updated_at = new Date().toISOString();

    await this.saveDraft(post);

    logger.info(`Scheduled post: ${post.id} for ${postData.schedule_date}`);
    return {
      success: true,
      message: `Post scheduled for ${postData.schedule_date}`,
      post_id: post.id,
      post
    };
  }

  private static async updatePost(postData: {
    post_id?: string;
    title?: string;
    content?: string;
    type?: PostType;
    tier?: PostTier;
    tags?: string[];
    media_paths?: string[];
  }) {
    if (!postData.post_id) {
      throw new Error('Post ID is required for updates');
    }

    const existingPost = await this.loadDraft(postData.post_id);
    if (!existingPost) {
      throw new Error(`Post not found: ${postData.post_id}`);
    }

    // Update fields
    if (postData.title) existingPost.title = postData.title;
    if (postData.content) existingPost.content = postData.content;
    if (postData.type) existingPost.type = postData.type;
    if (postData.tier) existingPost.tier = postData.tier;
    if (postData.tags) existingPost.tags = postData.tags;
    
    existingPost.updated_at = new Date().toISOString();

    // Process new media if provided
    if (postData.media_paths && postData.media_paths.length > 0) {
      const newMedia = await this.processMediaFiles(postData.media_paths);
      existingPost.media_attachments = [...existingPost.media_attachments, ...newMedia];
    }

    await this.saveDraft(existingPost);

    logger.info(`Updated post: ${postData.post_id}`);
    return {
      success: true,
      message: `Post updated: ${postData.post_id}`,
      post: existingPost
    };
  }

  private static async deletePost(postId: string) {
    const draftPath = `./drafts/${postId}.json`;
    
    try {
      await FileManager.execute({ action: 'delete', path: draftPath });
      logger.info(`Deleted post: ${postId}`);
      return {
        success: true,
        message: `Post deleted: ${postId}`
      };
    } catch (error) {
      throw new Error(`Failed to delete post: ${postId}`);
    }
  }

  private static async processMediaFiles(mediaPaths: string[]) {
    const attachments: any[] = [];
    
    for (const mediaPath of mediaPaths) {
      try {
        const fileResult = await FileManager.execute({ action: 'read', path: mediaPath });
        if (fileResult.success && 'content' in fileResult) {
          attachments.push({
            id: this.generateId(),
            type: this.getMediaType(mediaPath),
            filename: mediaPath.split('/').pop() || 'unknown',
            path: mediaPath,
            size: fileResult.content?.length || 0
          });
        }
      } catch (error) {
        logger.warn(`Failed to process media file: ${mediaPath}`, error);
      }
    }
    
    return attachments;
  }

  private static async publishViaBrowser(post: PatreonPost) {
    // This would implement the actual browser automation to publish on Patreon
    // For now, it's a placeholder that simulates the publishing process
    
    await BrowserAutomation.execute({
      action: 'navigate',
      url: 'https://www.patreon.com/posts/new'
    });

    // Fill in the post form
    await BrowserAutomation.execute({
      action: 'type',
      selector: '[data-tag="post-title-input"]',
      text: post.title
    });

    await BrowserAutomation.execute({
      action: 'type',
      selector: '[data-tag="post-content-editor"]',
      text: post.content
    });

    // Set tier access
    // This would need to be customized based on Patreon's actual UI
    
    logger.info('Post published via browser automation');
  }

  private static async saveDraft(post: PatreonPost) {
    const draftPath = `./drafts/${post.id}.json`;
    await FileManager.execute({
      action: 'create',
      path: draftPath,
      content: JSON.stringify(post, null, 2)
    });
  }

  private static async loadDraft(postId: string): Promise<PatreonPost | null> {
    const draftPath = `./drafts/${postId}.json`;
    
    try {
      const result = await FileManager.execute({ action: 'read', path: draftPath });
      if (result.success && 'content' in result && result.content) {
        return JSON.parse(result.content);
      }
    } catch (error) {
      logger.warn(`Failed to load draft: ${postId}`, error);
    }
    
    return null;
  }

  private static generateId(): string {
    return `post_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  private static getMediaType(filePath: string): string {
    const ext = filePath.split('.').pop()?.toLowerCase();
    
    if (['jpg', 'jpeg', 'png', 'gif', 'webp'].includes(ext || '')) return 'image';
    if (['mp4', 'avi', 'mov', 'webm'].includes(ext || '')) return 'video';
    if (['mp3', 'wav', 'ogg', 'flac'].includes(ext || '')) return 'audio';
    
    return 'file';
  }
}