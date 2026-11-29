# Supabase database setup

The migration sequence is:

1. `migrations/20261106_init.sql` — original schema and fictional demo seed.
2. `migrations/20261123_production_backend.sql` — production reservation functions, access restrictions, host applications, and removal of the fictional seed.

Apply both migrations to a **staging** project first. The second migration removes the original seed accounts and their linked events. It restricts database tables to the server service role; the browser uses Supabase only for phone authentication and sends its access token to the Next.js API.

See [backend operations](../docs/backend-operations.md) for environment variables, host approval, reports, deployment, and verification. Do not use the demo OTP or KYC routes for real users.
