-- Social profiles on a person's Mehfil profile: Instagram, Snapchat, LinkedIn and X. Optional and
-- public, like the photo and "about me". Only usernames are stored (the app builds the links), and
-- the checks below match lib/socials.ts. Safe to run more than once.
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS social_instagram TEXT;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS social_snapchat TEXT;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS social_linkedin TEXT;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS social_x TEXT;

ALTER TABLE public.users DROP CONSTRAINT IF EXISTS users_social_instagram_format;
ALTER TABLE public.users ADD CONSTRAINT users_social_instagram_format CHECK (social_instagram IS NULL OR (
  social_instagram ~ '^[A-Za-z0-9._]{1,30}$' AND social_instagram !~ '\.\.' AND social_instagram !~ '^\.' AND social_instagram !~ '\.$'));
ALTER TABLE public.users DROP CONSTRAINT IF EXISTS users_social_snapchat_format;
ALTER TABLE public.users ADD CONSTRAINT users_social_snapchat_format CHECK (social_snapchat IS NULL OR
  social_snapchat ~ '^[A-Za-z][A-Za-z0-9._-]{1,13}[A-Za-z0-9]$');
ALTER TABLE public.users DROP CONSTRAINT IF EXISTS users_social_linkedin_format;
ALTER TABLE public.users ADD CONSTRAINT users_social_linkedin_format CHECK (social_linkedin IS NULL OR
  social_linkedin ~ '^[A-Za-z0-9-]{3,100}$');
ALTER TABLE public.users DROP CONSTRAINT IF EXISTS users_social_x_format;
ALTER TABLE public.users ADD CONSTRAINT users_social_x_format CHECK (social_x IS NULL OR
  social_x ~ '^[A-Za-z0-9_]{1,15}$');
