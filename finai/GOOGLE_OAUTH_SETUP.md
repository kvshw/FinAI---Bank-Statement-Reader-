# Google OAuth Setup Guide

## Authorized Redirect URIs

When setting up Google OAuth in the Google Cloud Console, you need to add these **Authorized redirect URIs**:

### For Development (Local)
```
http://localhost:3000/auth/callback
```

### For Production
Replace `yourdomain.com` with your actual domain:
```
https://yourdomain.com/auth/callback
```

### Supabase Callback URL (Required)
Supabase also needs this callback URL for OAuth:
```
https://cwmoyvrvcehpwmsxzysa.supabase.co/auth/v1/callback
```

## Setup Steps

### 1. Google Cloud Console Setup

1. Go to [Google Cloud Console](https://console.cloud.google.com/)
2. Create a new project or select existing one
3. Navigate to **APIs & Services** → **Credentials**
4. Click **Create Credentials** → **OAuth client ID**
5. Application type: **Web application**
6. Name: `FinAI`
7. **Authorized JavaScript origins:**
   - `http://localhost:3000` (development)
   - `https://yourdomain.com` (production)
8. **Authorized redirect URIs:**
   - `http://localhost:3000/auth/callback` (development)
   - `https://yourdomain.com/auth/callback` (production)
   - `https://cwmoyvrvcehpwmsxzysa.supabase.co/auth/v1/callback` (Supabase callback)
9. Click **Create**
10. Copy the **Client ID** and **Client Secret**

### 2. Supabase Dashboard Setup

1. Go to your Supabase project: https://supabase.com/dashboard/project/cwmoyvrvcehpwmsxzysa
2. Navigate to **Authentication** → **Providers**
3. Find **Google** and click **Enable**
4. Enter your Google OAuth credentials:
   - **Client ID** (from Google Cloud Console)
   - **Client Secret** (from Google Cloud Console)
5. **Redirect URL** will be automatically set to: `https://cwmoyvrvcehpwmsxzysa.supabase.co/auth/v1/callback`
6. Click **Save**

### 3. Verify Redirect URIs Match

Make sure these URIs are added in Google Cloud Console:
- ✅ `http://localhost:3000/auth/callback` (local dev)
- ✅ `https://yourdomain.com/auth/callback` (production)
- ✅ `https://cwmoyvrvcehpwmsxzysa.supabase.co/auth/v1/callback` (Supabase)

## Testing

1. Start your dev server: `pnpm dev`
2. Go to http://localhost:3000/auth
3. Click "Continue with Google"
4. You should be redirected to Google sign-in
5. After signing in, you'll be redirected back to the app

## Troubleshooting

### Error: "redirect_uri_mismatch"
- Make sure all redirect URIs are added in Google Cloud Console
- Check that the URIs match exactly (including http vs https, trailing slashes, etc.)

### Error: "Invalid client"
- Verify Client ID and Client Secret in Supabase dashboard
- Make sure Google OAuth is enabled in Supabase

### Not redirecting after sign-in
- Check that the callback route is set up correctly
- Verify the redirect URL in Supabase matches your domain

## Security Notes

- Never commit OAuth secrets to git
- Use environment variables for sensitive data
- Enable HTTPS in production
- Regularly rotate OAuth credentials

