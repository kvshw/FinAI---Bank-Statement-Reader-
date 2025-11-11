# Deployment Guide

## Prerequisites

1. **Supabase Project**
   - Create a project at https://supabase.com
   - Run the SQL schema from `infra/supabase/schema.sql`
   - Create a storage bucket named `statements`
   - Get your project URL and service role key

2. **Stripe Account**
   - Create account at https://stripe.com
   - Get API keys from dashboard
   - Set up webhook endpoint (see below)

3. **OpenAI API Key**
   - Get API key from https://platform.openai.com

## Frontend Deployment (Vercel)

1. **Connect Repository**
   ```bash
   # Install Vercel CLI
   npm i -g vercel
   
   # Deploy
   cd apps/web
   vercel
   ```

2. **Environment Variables**
   Set in Vercel dashboard:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `NEXT_PUBLIC_API_URL` (your backend URL)
   - `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`

3. **Build Settings**
   - Root directory: `apps/web`
   - Build command: `pnpm build`
   - Output directory: `.next`

## Backend Deployment (Render/Fly.io)

### Option 1: Render

1. **Create Web Service**
   - Connect GitHub repository
   - Root directory: `apps/api`
   - Build command: `pip install -r requirements.txt`
   - Start command: `uvicorn app.main:app --host 0.0.0.0 --port $PORT`

2. **Environment Variables**
   - `SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `DATABASE_URL`
   - `OPENAI_API_KEY`
   - `STRIPE_SECRET_KEY`
   - `STRIPE_WEBHOOK_SECRET`
   - `FILE_BUCKET=statements`
   - `CORS_ORIGINS` (your frontend URL)

### Option 2: Fly.io

1. **Install Fly CLI**
   ```bash
   curl -L https://fly.io/install.sh | sh
   ```

2. **Create App**
   ```bash
   cd apps/api
   fly launch
   ```

3. **Set Secrets**
   ```bash
   fly secrets set SUPABASE_URL=...
   fly secrets set SUPABASE_SERVICE_ROLE_KEY=...
   # ... etc
   ```

4. **Deploy**
   ```bash
   fly deploy
   ```

## Stripe Webhook Setup

1. **Create Webhook Endpoint**
   - In Stripe Dashboard → Webhooks
   - Endpoint URL: `https://your-api-domain.com/v1/stripe/webhook`
   - Events to listen for:
     - `checkout.session.completed`
     - `invoice.paid`
     - `customer.subscription.deleted`

2. **Get Webhook Secret**
   - Copy the signing secret
   - Set as `STRIPE_WEBHOOK_SECRET` in backend env

## Supabase Storage Setup

1. **Create Bucket**
   ```sql
   -- In Supabase SQL Editor
   INSERT INTO storage.buckets (id, name, public)
   VALUES ('statements', 'statements', false);
   ```

2. **Set Storage Policies**
   ```sql
   -- Allow authenticated users to upload
   CREATE POLICY "Users can upload own files"
   ON storage.objects FOR INSERT
   WITH CHECK (bucket_id = 'statements' AND auth.uid()::text = (storage.foldername(name))[1]);
   
   -- Allow users to read own files
   CREATE POLICY "Users can read own files"
   ON storage.objects FOR SELECT
   USING (bucket_id = 'statements' AND auth.uid()::text = (storage.foldername(name))[1]);
   ```

## CORS Configuration

Update `CORS_ORIGINS` in backend to include your production frontend URL:
```
CORS_ORIGINS=https://yourdomain.com,https://www.yourdomain.com
```

## Database Migrations

Run migrations in Supabase SQL Editor:
```bash
# Copy schema from infra/supabase/schema.sql
# Paste and execute in Supabase SQL Editor
```

## Testing Deployment

1. **Frontend**
   - Visit your Vercel URL
   - Test signup/login flow
   - Verify Supabase connection

2. **Backend**
   - Test health endpoint: `GET /health`
   - Test upload with authenticated request
   - Verify file storage in Supabase

3. **Integration**
   - Upload a statement
   - Verify transactions appear
   - Test dashboard charts

## Monitoring

- **Frontend**: Vercel Analytics
- **Backend**: Render/Fly.io logs
- **Database**: Supabase Dashboard
- **Errors**: Set up Sentry or similar

## Scaling Considerations

- **Database**: Supabase auto-scales
- **Storage**: Supabase Storage scales automatically
- **API**: Consider adding Redis for caching
- **CDN**: Vercel handles frontend CDN

## Security Checklist

- [ ] All API keys in environment variables
- [ ] RLS policies enabled in Supabase
- [ ] CORS restricted to frontend domain
- [ ] HTTPS enabled everywhere
- [ ] Webhook signature verification enabled
- [ ] File upload size limits set
- [ ] Rate limiting (consider adding)

