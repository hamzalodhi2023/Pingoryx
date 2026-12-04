# Pingoryx — API Monitoring SaaS

## Backend Foundation (Phase 1)

### Overview
Pingoryx is a professional API Monitoring SaaS built with a secure backend foundation.

### Stack
- **Database**: Supabase PostgreSQL
- **Authentication**: Clerk (third-party auth integration with Supabase)
- **Edge Functions**: Supabase Edge Functions (Deno)
- **Scheduled Jobs**: Supabase Cron + pg_net
- **Frontend**: React + TypeScript + Vite (Phase 2+)

### Project Structure
```
Pingoryx/
├── migrations/          # SQL migration files
│   ├── 20240101_001_users_profiles.sql
│   ├── 20240101_002_organizations.sql
│   ├── 20240101_003_workspace_memberships.sql
│   ├── 20240101_004_api_monitors.sql
│   ├── 20240101_005_monitor_check_history.sql
│   ├── 20240101_006_incidents.sql
│   ├── 20240101_007_notification_preferences.sql
│   ├── 20240101_008_rls_policies.sql
│   ├── 20240101_009_clerk_integration.sql
│   ├── 20240101_010_updated_at_triggers.sql
│   └── 20240101_011_security_constraints.sql
├── src/
│   ├── database-types.ts     # TypeScript database types
│   ├── validation/
│   │   └── schemas.ts       # Zod validation schemas
│   └── tests/
│       ├── validation-tests.test.ts
│       └── database-tests.test.ts
├── package.json
└── README.md
```

### Database Tables

| Table | Description |
|-------|-------------|
| `user_profiles` | Extended user profile data linked to Supabase auth.users |
| `organizations` | Organizations/workspaces that users belong to |
| `workspace_memberships` | Membership links between users and organizations with roles |
| `api_monitors` | API endpoints being monitored |
| `monitor_check_history` | Historical record of each monitor check execution |
| `incidents` | Incidents arising from monitor downtime or failures |
| `notification_preferences` | User notification preferences |
| `audit_logs` | Security audit trail |

### Security Features

1. **Row Level Security (RLS)**: Enabled on every user-accessible table
2. **Workspace Isolation**: Users can only access data within their organization
3. **Role-Based Access Control**: Owner, Admin, Member, Viewer roles with different permissions
4. **Clerk Integration**: Uses Supabase's third-party auth integration with Clerk JWTs
5. **Data Integrity**: Foreign keys, check constraints, unique constraints
6. **Audit Logging**: Tracks security-relevant changes
7. **Deletion Protection**: Prevents deletion of resources with active dependencies

### Setup Instructions

#### 1. Create a Supabase Project
- Go to [supabase.com](https://supabase.com)
- Create a new project (free tier available)
- Note your project URL and API keys

#### 2. Apply Migrations
```bash
# Using Supabase CLI
supabase db push

# Or apply manually via Supabase Dashboard SQL Editor
```

#### 3. Configure Clerk Integration
1. In Supabase Dashboard: Authentication > Providers > Third-party Auth
2. Add Clerk as a third-party provider
3. Configure Clerk Frontend API URL and Secret Key
4. Set JWT issuer to your Clerk instance URL

#### 4. Environment Variables
```env
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-key
CLERK_PUBLISHABLE_KEY=pk_test_xxx
CLERK_SECRET_KEY=sk_test_xxx
```

⚠️ **Never commit `.env` files to version control!**

### Free-Tier Limitations

- **Supabase Free Tier**: 500MB database, 50MB file storage, 2GB bandwidth/month
- **Clerk Free Tier**: 10,000 MAU (Monthly Active Users)
- **Edge Functions**: 500K invocations/month
- **Cron Jobs**: Limited to 1 job per minute minimum interval

### Security Notes

1. Never expose Supabase service-role key to frontend
2. Always use RLS policies for access control
3. Use Clerk JWTs for authentication, never trust client-supplied user IDs
4. API keys and secrets should be stored in Supabase Vault or environment variables
5. All database functions use SECURITY DEFINER with proper validation

### Testing

```bash
# Run validation tests
bun test

# Run with Supabase credentials (requires .env file)
VITE_SUPABASE_URL=https://xxx.supabase.co VITE_SUPABASE_ANON_KEY=xxx bun test
```

### Next Phase

Phase 2: Frontend implementation with React + TypeScript + Vite
Phase 3: Monitoring worker implementation with Supabase Edge Functions
Phase 4: Notification system implementation