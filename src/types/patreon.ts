// Patreon-specific type definitions

export type PostType = 'text' | 'image' | 'video' | 'audio' | 'poll';
export type PostTier = 'public' | 'patron_only' | 'tier_1' | 'tier_2' | 'tier_3';
export type PostStatus = 'draft' | 'published' | 'scheduled' | 'archived';
export type MediaType = 'image' | 'video' | 'audio' | 'file';

export interface PatreonPost {
  id: string;
  title: string;
  content: string;
  type: PostType;
  tier: PostTier;
  status: PostStatus;
  tags: string[];
  media_attachments: MediaAttachment[];
  created_at: string;
  updated_at: string;
  published_at?: string;
  scheduled_at?: string;
  view_count?: number;
  like_count?: number;
  comment_count?: number;
  patron_count?: number;
}

export interface MediaAttachment {
  id: string;
  type: MediaType;
  filename: string;
  path: string;
  size: number;
  url?: string;
  thumbnail_url?: string;
  duration?: number; // for video/audio
  width?: number; // for images/video
  height?: number; // for images/video
}

export interface PatreonCollection {
  id: string;
  name: string;
  description: string;
  post_ids: string[];
  tags: string[];
  is_series: boolean;
  cover_image?: string;
  created_at: string;
  updated_at: string;
  post_count: number;
}

export interface PatreonTier {
  id: string;
  name: string;
  description: string;
  price_cents: number;
  currency: string;
  patron_count: number;
  benefits: string[];
  is_published: boolean;
  created_at: string;
  updated_at: string;
}

export interface PatreonPatron {
  id: string;
  full_name: string;
  email: string;
  tier_id?: string;
  pledge_amount_cents: number;
  currency: string;
  status: 'active' | 'declined' | 'pending' | 'cancelled';
  joined_at: string;
  last_charge_date?: string;
  next_charge_date?: string;
}

export interface PatreonCampaign {
  id: string;
  name: string;
  summary: string;
  description: string;
  patron_count: number;
  pledge_sum_cents: number;
  currency: string;
  is_published: boolean;
  is_monthly: boolean;
  main_video_url?: string;
  avatar_photo_url?: string;
  cover_photo_url?: string;
  created_at: string;
  updated_at: string;
}

export interface PatreonGoal {
  id: string;
  title: string;
  description: string;
  amount_cents: number;
  currency: string;
  reached_at?: string;
  created_at: string;
  completed_percentage: number;
}

export interface PatreonAnalytics {
  period: 'day' | 'week' | 'month' | 'year';
  start_date: string;
  end_date: string;
  metrics: {
    new_patrons: number;
    lost_patrons: number;
    total_patrons: number;
    pledge_sum_cents: number;
    post_views: number;
    post_likes: number;
    post_comments: number;
    earnings_cents: number;
  };
}

export interface PatreonWebhookEvent {
  id: string;
  type: 'members:pledge:create' | 'members:pledge:update' | 'members:pledge:delete' | 'posts:publish';
  data: any;
  included: any[];
  timestamp: string;
}

// API Response types
export interface PatreonApiResponse<T> {
  data: T;
  included?: any[];
  links?: {
    first?: string;
    next?: string;
    prev?: string;
    last?: string;
  };
  meta?: {
    pagination?: {
      cursors?: {
        next?: string;
        prev?: string;
      };
      total?: number;
    };
  };
}

// Configuration types
export interface PatreonConfig {
  client_id: string;
  client_secret: string;
  access_token?: string;
  refresh_token?: string;
  campaign_id?: string;
  webhook_secret?: string;
  api_base_url: string;
  oauth_base_url: string;
}

// Browser automation types
export interface BrowserConfig {
  headless: boolean;
  browser_type: 'chromium' | 'firefox' | 'webkit';
  viewport: {
    width: number;
    height: number;
  };
  timeout: number;
  user_agent?: string;
}

// File management types
export interface FileOperation {
  action: 'create' | 'read' | 'write' | 'delete' | 'list' | 'copy' | 'move';
  path: string;
  content?: string;
  destination?: string;
  recursive?: boolean;
}

export interface FileResult {
  success: boolean;
  message?: string;
  content?: string;
  items?: Array<{
    name: string;
    type: 'file' | 'directory';
    path: string;
    size?: number;
    modified?: string;
  }>;
}

// Error types
export interface PatreonError {
  code: string;
  message: string;
  details?: any;
  timestamp: string;
}

// Utility types
export type Partial<T> = {
  [P in keyof T]?: T[P];
};

export type Required<T> = {
  [P in keyof T]-?: T[P];
};

export type Pick<T, K extends keyof T> = {
  [P in K]: T[P];
};

export type Omit<T, K extends keyof T> = Pick<T, Exclude<keyof T, K>>;