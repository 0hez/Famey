-- CreatorHub database schema. Safe to run repeatedly; the server runs it on every start.

create table if not exists auth_users (
  id text primary key,
  email text not null unique,
  encrypted_password text not null,
  user_metadata jsonb not null default '{}',
  app_metadata jsonb not null default '{}',
  created_at timestamptz not null default now()
);

create table if not exists auth_sessions (
  id text primary key,
  user_id text not null references auth_users(id) on delete cascade,
  refresh_hash text not null unique,
  created_at timestamptz not null default now(),
  last_used_at timestamptz not null default now()
);
create index if not exists auth_sessions_user_idx on auth_sessions (user_id);

create table if not exists ch_users (
  id text primary key,
  auth_user_id text unique,
  username text not null unique,
  profile jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists ch_posts (
  id text primary key,
  author_username text not null,
  post_data jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists ch_posts_created_idx on ch_posts (created_at desc);
create index if not exists ch_posts_author_idx on ch_posts (author_username, created_at desc);

create table if not exists ch_stories (
  id text primary key,
  username text not null,
  story_data jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index if not exists ch_stories_created_idx on ch_stories (created_at desc);

create table if not exists ch_follows (
  follower_username text not null,
  followed_username text not null,
  follow_data jsonb not null default '{}',
  created_at timestamptz not null default now(),
  primary key (follower_username, followed_username)
);
create index if not exists ch_follows_followed_idx on ch_follows (followed_username);

create table if not exists ch_notifications (
  id text primary key,
  recipient_username text not null,
  notification_data jsonb not null default '{}',
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index if not exists ch_notifications_recipient_idx on ch_notifications (recipient_username, created_at desc);

create table if not exists ch_conversations (
  id text primary key,
  participants jsonb not null default '[]',
  conversation_data jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists ch_conversations_updated_idx on ch_conversations (updated_at desc);

create table if not exists ch_messages (
  id text primary key,
  conversation_id text not null,
  sender_username text not null,
  message_data jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index if not exists ch_messages_conv_idx on ch_messages (conversation_id, created_at);

create table if not exists ch_media_assets (
  id text primary key,
  owner_username text not null,
  object_path text not null,
  media_type text,
  metadata jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index if not exists ch_media_assets_owner_idx on ch_media_assets (owner_username);

create table if not exists ch_typing_status (
  sender_username text not null,
  recipient_username text not null,
  is_typing boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (sender_username, recipient_username)
);

create table if not exists ch_live_rooms (
  id text primary key,
  host_username text not null,
  room_data jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists ch_live_rooms_host_idx on ch_live_rooms (host_username);

-- Uploaded photos and videos are stored right in the database (bucket + path, like a file store).
create table if not exists storage_objects (
  bucket text not null,
  path text not null,
  content_type text not null default 'application/octet-stream',
  size bigint not null default 0,
  data bytea not null,
  created_at timestamptz not null default now(),
  primary key (bucket, path)
);
