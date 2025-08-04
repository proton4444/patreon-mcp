import { Tool } from '@modelcontextprotocol/sdk/types.js';
import { PatreonCollection, PatreonPost } from '../types/patreon.js';
import { logger } from '../utils/logger.js';
import { FileManager } from './file-manager.js';

export const collectionManagerTool: Tool = {
  name: 'collection_manager',
  description: 'Manage collections and series of Patreon posts',
  inputSchema: {
    type: 'object',
    properties: {
      action: {
        type: 'string',
        enum: ['create_collection', 'add_to_collection', 'remove_from_collection', 'list_collections', 'get_collection', 'update_collection', 'delete_collection'],
        description: 'The collection action to perform'
      },
      collection_id: {
        type: 'string',
        description: 'Collection ID for operations'
      },
      name: {
        type: 'string',
        description: 'Collection name'
      },
      description: {
        type: 'string',
        description: 'Collection description'
      },
      post_ids: {
        type: 'array',
        items: { type: 'string' },
        description: 'Post IDs to add/remove from collection'
      },
      tags: {
        type: 'array',
        items: { type: 'string' },
        description: 'Collection tags'
      },
      is_series: {
        type: 'boolean',
        description: 'Whether this is an ordered series',
        default: false
      },
      cover_image: {
        type: 'string',
        description: 'Path to cover image for the collection'
      }
    },
    required: ['action']
  }
};

export class CollectionManager {
  static async execute(args: {
    action: string;
    collection_id?: string;
    name?: string;
    description?: string;
    post_ids?: string[];
    tags?: string[];
    is_series?: boolean;
    cover_image?: string;
  }) {
    const {
      action,
      collection_id,
      name,
      description,
      post_ids = [],
      tags = [],
      is_series = false,
      cover_image
    } = args;

    try {
      switch (action) {
        case 'create_collection':
          return await this.createCollection({ name, description, tags, is_series, cover_image });
        case 'add_to_collection':
          return await this.addToCollection(collection_id!, post_ids);
        case 'remove_from_collection':
          return await this.removeFromCollection(collection_id!, post_ids);
        case 'list_collections':
          return await this.listCollections();
        case 'get_collection':
          return await this.getCollection(collection_id!);
        case 'update_collection':
          return await this.updateCollection({ collection_id, name, description, tags, is_series, cover_image });
        case 'delete_collection':
          return await this.deleteCollection(collection_id!);
        default:
          throw new Error(`Unknown action: ${action}`);
      }
    } catch (error) {
      logger.error(`Collection manager error:`, error);
      throw error;
    }
  }

  private static async createCollection(collectionData: {
    name?: string;
    description?: string;
    tags: string[];
    is_series: boolean;
    cover_image?: string;
  }) {
    if (!collectionData.name) {
      throw new Error('Collection name is required');
    }

    const collection: PatreonCollection = {
      id: this.generateId(),
      name: collectionData.name,
      description: collectionData.description || '',
      post_ids: [],
      tags: collectionData.tags,
      is_series: collectionData.is_series,
      cover_image: collectionData.cover_image,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      post_count: 0
    };

    await this.saveCollection(collection);

    logger.info(`Created collection: ${collection.id}`);
    return {
      success: true,
      message: `Collection created: ${collection.name}`,
      collection_id: collection.id,
      collection
    };
  }

  private static async addToCollection(collectionId: string, postIds: string[]) {
    const collection = await this.loadCollection(collectionId);
    if (!collection) {
      throw new Error(`Collection not found: ${collectionId}`);
    }

    // Validate that posts exist
    const validPostIds: string[] = [];
    for (const postId of postIds) {
      const postExists = await this.postExists(postId);
      if (postExists) {
        validPostIds.push(postId);
      } else {
        logger.warn(`Post not found, skipping: ${postId}`);
      }
    }

    // Add posts to collection (avoid duplicates)
    const newPostIds = validPostIds.filter(id => !collection.post_ids.includes(id));
    collection.post_ids.push(...newPostIds);
    collection.post_count = collection.post_ids.length;
    collection.updated_at = new Date().toISOString();

    await this.saveCollection(collection);

    logger.info(`Added ${newPostIds.length} posts to collection: ${collectionId}`);
    return {
      success: true,
      message: `Added ${newPostIds.length} posts to collection`,
      added_posts: newPostIds,
      collection
    };
  }

  private static async removeFromCollection(collectionId: string, postIds: string[]) {
    const collection = await this.loadCollection(collectionId);
    if (!collection) {
      throw new Error(`Collection not found: ${collectionId}`);
    }

    const removedPosts: string[] = [];
    for (const postId of postIds) {
      const index = collection.post_ids.indexOf(postId);
      if (index > -1) {
        collection.post_ids.splice(index, 1);
        removedPosts.push(postId);
      }
    }

    collection.post_count = collection.post_ids.length;
    collection.updated_at = new Date().toISOString();

    await this.saveCollection(collection);

    logger.info(`Removed ${removedPosts.length} posts from collection: ${collectionId}`);
    return {
      success: true,
      message: `Removed ${removedPosts.length} posts from collection`,
      removed_posts: removedPosts,
      collection
    };
  }

  private static async listCollections() {
    try {
      const collectionsDir = './collections';
      const result = await FileManager.execute({ action: 'list', path: collectionsDir });
      
      if (!result.success) {
        return {
          success: true,
          collections: [],
          message: 'No collections found'
        };
      }

      const collections: any[] = [];
      for (const item of ('items' in result ? result.items : []) || []) {
        if (item.type === 'file' && item.name.endsWith('.json')) {
          const collection = await this.loadCollection(item.name.replace('.json', ''));
          if (collection) {
            collections.push({
              id: collection.id,
              name: collection.name,
              description: collection.description,
              post_count: collection.post_count,
              is_series: collection.is_series,
              created_at: collection.created_at,
              updated_at: collection.updated_at
            });
          }
        }
      }

      logger.info(`Listed ${collections.length} collections`);
      return {
        success: true,
        collections,
        count: collections.length
      };
    } catch (error) {
      return {
        success: true,
        collections: [],
        message: 'No collections directory found'
      };
    }
  }

  private static async getCollection(collectionId: string) {
    const collection = await this.loadCollection(collectionId);
    if (!collection) {
      throw new Error(`Collection not found: ${collectionId}`);
    }

    // Load post details for each post in the collection
    const posts: any[] = [];
    for (const postId of collection.post_ids) {
      const post = await this.loadPost(postId);
      if (post) {
        posts.push({
          id: post.id,
          title: post.title,
          type: post.type,
          status: post.status,
          created_at: post.created_at,
          updated_at: post.updated_at
        });
      }
    }

    logger.info(`Retrieved collection: ${collectionId}`);
    return {
      success: true,
      collection: {
        ...collection,
        posts
      }
    };
  }

  private static async updateCollection(updateData: {
    collection_id?: string;
    name?: string;
    description?: string;
    tags?: string[];
    is_series?: boolean;
    cover_image?: string;
  }) {
    if (!updateData.collection_id) {
      throw new Error('Collection ID is required for updates');
    }

    const collection = await this.loadCollection(updateData.collection_id);
    if (!collection) {
      throw new Error(`Collection not found: ${updateData.collection_id}`);
    }

    // Update fields
    if (updateData.name) collection.name = updateData.name;
    if (updateData.description !== undefined) collection.description = updateData.description;
    if (updateData.tags) collection.tags = updateData.tags;
    if (updateData.is_series !== undefined) collection.is_series = updateData.is_series;
    if (updateData.cover_image !== undefined) collection.cover_image = updateData.cover_image;
    
    collection.updated_at = new Date().toISOString();

    await this.saveCollection(collection);

    logger.info(`Updated collection: ${updateData.collection_id}`);
    return {
      success: true,
      message: `Collection updated: ${collection.name}`,
      collection
    };
  }

  private static async deleteCollection(collectionId: string) {
    const collectionPath = `./collections/${collectionId}.json`;
    
    try {
      await FileManager.execute({ action: 'delete', path: collectionPath });
      logger.info(`Deleted collection: ${collectionId}`);
      return {
        success: true,
        message: `Collection deleted: ${collectionId}`
      };
    } catch (error) {
      throw new Error(`Failed to delete collection: ${collectionId}`);
    }
  }

  private static async saveCollection(collection: PatreonCollection) {
    const collectionPath = `./collections/${collection.id}.json`;
    await FileManager.execute({
      action: 'create',
      path: collectionPath,
      content: JSON.stringify(collection, null, 2)
    });
  }

  private static async loadCollection(collectionId: string): Promise<PatreonCollection | null> {
    const collectionPath = `./collections/${collectionId}.json`;
    
    try {
      const result = await FileManager.execute({ action: 'read', path: collectionPath });
      if (result.success && 'content' in result && result.content) {
        return JSON.parse(result.content);
      }
    } catch (error) {
      logger.warn(`Failed to load collection: ${collectionId}`, error);
    }
    
    return null;
  }

  private static async loadPost(postId: string): Promise<PatreonPost | null> {
    const postPath = `./drafts/${postId}.json`;
    
    try {
      const result = await FileManager.execute({ action: 'read', path: postPath });
      if (result.success && 'content' in result && result.content) {
        return JSON.parse(result.content);
      }
    } catch (error) {
      logger.warn(`Failed to load post: ${postId}`, error);
    }
    
    return null;
  }

  private static async postExists(postId: string): Promise<boolean> {
    const post = await this.loadPost(postId);
    return post !== null;
  }

  private static generateId(): string {
    return `collection_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }
}