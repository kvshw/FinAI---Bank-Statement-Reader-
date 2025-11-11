# FinAI Database Setup Complete ✅

## Supabase Project Details

- **Project Name**: finai
- **Project ID**: cwmoyvrvcehpwmsxzysa
- **Region**: eu-north-1
- **Status**: Active
- **URL**: https://cwmoyvrvcehpwmsxzysa.supabase.co

## Database Schema

All required tables have been created and configured:

✅ **profiles** - User profiles with currency/locale settings
✅ **statements** - Bank statement metadata
✅ **transactions** - Transaction data with categorization
✅ **subscriptions** - Stripe subscription management

### Additional Features (Already in Database)

The database also includes advanced features:
- **organizations** - Multi-tenant support
- **categories** - Custom category management
- **budgets** - Budget tracking
- **insights** - AI insights storage
- **planned_payments** - Recurring payment tracking

## Security

✅ **Row Level Security (RLS)** enabled on all tables
✅ **Policies** configured for user-scoped access
✅ **Automatic profile creation** trigger on user signup

## Storage

✅ **statements bucket** created in Supabase Storage
✅ **Storage policies** configured for user file access
- Max file size: 50MB
- Allowed types: PDF, CSV

## Next Steps

1. **Get Service Role Key**:
   - Go to Supabase Dashboard: https://supabase.com/dashboard/project/cwmoyvrvcehpwmsxzysa
   - Settings → API → Copy "service_role" key
   - Add to `.env` as `SUPABASE_SERVICE_ROLE_KEY`

2. **Get Database Password**:
   - Settings → Database → Connection string
   - Copy the connection string and update `DATABASE_URL` in `.env`

3. **Configure Other Services**:
   - Add OpenAI API key for AI features
   - Add Stripe keys for payment processing

4. **Test the Setup**:
   ```bash
   cd apps/api
   python -m venv venv
   source venv/bin/activate
   pip install -r requirements.txt
   uvicorn app.main:app --reload
   ```

## Environment Variables

See `.env.example` for the Supabase URL and anon key. You still need to add:
- `SUPABASE_SERVICE_ROLE_KEY` (from dashboard)
- `DATABASE_URL` (with password from dashboard)
- `OPENAI_API_KEY` (optional, for AI features)
- `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` (for payments)

## Database Access

- **Dashboard**: https://supabase.com/dashboard/project/cwmoyvrvcehpwmsxzysa
- **SQL Editor**: Available in dashboard
- **API Docs**: https://cwmoyvrvcehpwmsxzysa.supabase.co/rest/v1/

