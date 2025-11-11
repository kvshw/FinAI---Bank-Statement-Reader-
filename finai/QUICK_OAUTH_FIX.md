# Quick Fix: redirect_uri_mismatch Error

## ⚠️ The Missing Redirect URI

You need to add this **exact** URL in Google Cloud Console:

```
https://cwmoyvrvcehpwmsxzysa.supabase.co/auth/v1/callback
```

## 🔧 How to Fix (2 minutes)

1. **Open Google Cloud Console**
   - https://console.cloud.google.com/apis/credentials

2. **Find Your OAuth Client**
   - Make sure you're using the **correct** project (not CareerTrail)
   - Click on your OAuth 2.0 Client ID

3. **Add the Supabase Callback URL**
   - Scroll to "Authorized redirect URIs"
   - Click "+ ADD URI"
   - Paste: `https://cwmoyvrvcehpwmsxzysa.supabase.co/auth/v1/callback`
   - Click "SAVE"

4. **Also Add Local Development URL**
   - Add: `http://localhost:3000/auth/callback`

5. **Wait 2-5 minutes** for Google to update

6. **Try again** - Clear browser cache if needed

## ✅ Verification Checklist

- [ ] Added `https://cwmoyvrvcehpwmsxzysa.supabase.co/auth/v1/callback` in Google Console
- [ ] Added `http://localhost:3000/auth/callback` in Google Console  
- [ ] Google OAuth Client ID and Secret are in Supabase Dashboard
- [ ] Google provider is enabled in Supabase
- [ ] Waited 2-5 minutes after saving

## 🎯 Why This Happens

When you click "Continue with Google":
- Google redirects to Supabase's callback URL first
- Supabase then redirects to your app
- Google must have Supabase's callback URL in its allowed list

The Supabase callback URL is: `https://[project-ref].supabase.co/auth/v1/callback`

