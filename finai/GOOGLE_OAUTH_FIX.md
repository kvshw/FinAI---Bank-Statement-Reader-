# Fix Google OAuth redirect_uri_mismatch Error

## The Problem

The error `redirect_uri_mismatch` occurs because Google OAuth requires **exact** matching of redirect URIs. Supabase uses its own callback URL, which must be added to Google Cloud Console.

## Critical Redirect URI

You **MUST** add this exact URL in Google Cloud Console:

```
https://cwmoyvrvcehpwmsxzysa.supabase.co/auth/v1/callback
```

This is the URL that Supabase uses to receive the OAuth callback from Google.

## Complete List of Redirect URIs

Add **ALL** of these in Google Cloud Console:

### 1. Supabase Callback (REQUIRED - This is the one you're missing!)
```
https://cwmoyvrvcehpwmsxzysa.supabase.co/auth/v1/callback
```

### 2. Local Development
```
http://localhost:3000/auth/callback
```

### 3. Production (replace with your domain)
```
https://yourdomain.com/auth/callback
```

## Step-by-Step Fix

### 1. Go to Google Cloud Console
- Visit: https://console.cloud.google.com/
- Select your project (make sure it's the right one, not "CareerTrail")
- Navigate to: **APIs & Services** → **Credentials**

### 2. Find Your OAuth 2.0 Client
- Look for your OAuth 2.0 Client ID
- If you see "CareerTrail" in the name, you might be using the wrong client
- Either create a new one for FinAI or use the correct existing one

### 3. Edit Authorized Redirect URIs
- Click on your OAuth 2.0 Client ID
- Scroll to **Authorized redirect URIs**
- Click **+ ADD URI**
- Add these **one by one** (copy-paste exactly):

```
https://cwmoyvrvcehpwmsxzysa.supabase.co/auth/v1/callback
http://localhost:3000/auth/callback
```

### 4. Save Changes
- Click **SAVE**
- Wait a few minutes for changes to propagate

### 5. Verify in Supabase
- Go to: https://supabase.com/dashboard/project/cwmoyvrvcehpwmsxzysa/auth/providers
- Click on **Google**
- Make sure:
  - ✅ Google is **Enabled**
  - ✅ **Client ID** is entered (from Google Cloud Console)
  - ✅ **Client Secret** is entered (from Google Cloud Console)
  - ✅ **Redirect URL** shows: `https://cwmoyvrvcehpwmsxzysa.supabase.co/auth/v1/callback`

## Common Mistakes

❌ **Wrong Project**: Using "CareerTrail" OAuth client instead of FinAI
- **Fix**: Create a new OAuth client or use the correct one

❌ **Missing Trailing Slash**: `.../callback` vs `.../callback/`
- **Fix**: Use exact match (no trailing slash)

❌ **HTTP vs HTTPS**: Using `http://` instead of `https://` for Supabase
- **Fix**: Supabase callback must be `https://`

❌ **Wrong Domain**: Using wrong Supabase project URL
- **Fix**: Use `cwmoyvrvcehpwmsxzysa.supabase.co` exactly

❌ **Not Waiting**: Changes not propagated yet
- **Fix**: Wait 2-5 minutes after saving

## Testing

After adding the redirect URIs:

1. Wait 2-5 minutes for Google to update
2. Clear your browser cache/cookies for Google
3. Try signing in again at http://localhost:3000/auth
4. Click "Continue with Google"

## OAuth Flow Explained

1. User clicks "Continue with Google" → Supabase redirects to Google
2. Google shows sign-in page
3. User signs in → Google redirects to: `https://cwmoyvrvcehpwmsxzysa.supabase.co/auth/v1/callback`
4. Supabase processes OAuth → Supabase redirects to: `http://localhost:3000/auth/callback`
5. Your app handles callback → User is signed in

**The key**: Google must have the Supabase callback URL in its allowed list!

