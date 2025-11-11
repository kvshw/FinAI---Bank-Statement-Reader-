# Email Authentication Setup Guide

## Overview

This project uses Supabase Auth for email/password authentication. Email confirmation is enabled by default for security.

## Configuration Steps

### 1. Supabase Dashboard Settings

1. Go to your Supabase project: https://supabase.com/dashboard/project/kpeaqmznxnakvnkjsvzh
2. Navigate to **Authentication** > **Settings**
3. Verify these settings:
   - ✅ **Enable email confirmations**: Should be ON (recommended for production)
   - ✅ **Email provider**: Configured (SMTP or Supabase default)
   - ✅ **Site URL**: Set to `http://localhost:3000` (development) or your production URL
   - ✅ **Redirect URLs**: Add `http://localhost:3000/auth/callback` (development)

### 2. Email Templates

1. Go to **Authentication** > **Email Templates**
2. Update the **Confirm signup** template:
   - Change `{{ .ConfirmationURL }}` to:
   ```
   {{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=signup
   ```
3. Save the template

### 3. Database Migration

Run the migration to ensure the profile trigger is set up:

```sql
-- The migration is in: supabase/migrations/001_initial_schema.sql
-- Run it in Supabase SQL Editor if you haven't already
```

### 4. Environment Variables

Ensure your `.env.local` in `apps/web/` has:

```bash
NEXT_PUBLIC_SUPABASE_URL=https://kpeaqmznxnakvnkjsvzh.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
```

## How It Works

### Sign Up Flow

1. User enters email and password
2. Supabase creates user account
3. If email confirmation is enabled:
   - User receives confirmation email
   - User clicks link → redirected to `/auth/callback`
   - Callback route verifies token and creates session
   - Profile is automatically created via database trigger
4. If email confirmation is disabled:
   - User is immediately signed in
   - Profile is created automatically

### Sign In Flow

1. User enters email and password
2. Supabase verifies credentials
3. If email is not confirmed:
   - Error: "Please check your email and confirm your account"
4. If email is confirmed:
   - Session created → user redirected to home

## Testing

### Test with Email Confirmation Enabled

1. Sign up with a new email
2. Check email inbox for confirmation link
3. Click the link
4. Should redirect to home page (logged in)

### Test with Email Confirmation Disabled

1. Go to Supabase Dashboard > Auth > Settings
2. Disable "Enable email confirmations"
3. Sign up with new email
4. Should immediately sign in

## Troubleshooting

### "Email not confirmed" error

- Check spam folder for confirmation email
- Verify email template is configured correctly
- Check Supabase logs for email delivery issues

### Callback route not working

- Verify Site URL and Redirect URLs are correct in Supabase settings
- Check that `/auth/callback` route exists
- Verify token_hash and type parameters are in the URL

### Profile not created

- Check database trigger is active: `supabase/migrations/001_initial_schema.sql`
- Verify trigger function has correct permissions
- Check Supabase logs for errors

## Security Notes

- Email confirmation prevents unauthorized account creation
- Database trigger automatically creates profiles (no manual step needed)
- RLS policies ensure users can only access their own data
- Passwords are never stored in plaintext (handled by Supabase)


