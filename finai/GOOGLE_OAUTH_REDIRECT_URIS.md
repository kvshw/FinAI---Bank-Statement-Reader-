# Google OAuth - Authorized Redirect URIs

## Required Redirect URIs

Add these **exact** URLs in your Google Cloud Console OAuth 2.0 Client:

### Development (Local)
```
http://localhost:3000/auth/callback
```

### Production (Replace with your domain)
```
https://yourdomain.com/auth/callback
```

### Supabase Callback (Required)
```
https://cwmoyvrvcehpwmsxzysa.supabase.co/auth/v1/callback
```

## Quick Setup Checklist

### Google Cloud Console
1. ✅ Create OAuth 2.0 Client ID
2. ✅ Add Authorized JavaScript origins:
   - `http://localhost:3000`
   - `https://yourdomain.com`
3. ✅ Add Authorized redirect URIs (all three above)
4. ✅ Copy Client ID and Client Secret

### Supabase Dashboard
1. ✅ Go to: https://supabase.com/dashboard/project/cwmoyvrvcehpwmsxzysa/auth/providers
2. ✅ Enable Google provider
3. ✅ Enter Google Client ID
4. ✅ Enter Google Client Secret
5. ✅ Save

## How It Works

1. User clicks "Continue with Google"
2. Redirected to Google sign-in
3. Google redirects to: `https://cwmoyvrvcehpwmsxzysa.supabase.co/auth/v1/callback`
4. Supabase processes OAuth
5. Supabase redirects to: `http://localhost:3000/auth/callback` (or your production URL)
6. Your app handles the callback and signs the user in

## Testing

After setup, test the flow:
1. Visit http://localhost:3000/auth
2. Click "Continue with Google"
3. Sign in with Google account
4. Should redirect back to dashboard

