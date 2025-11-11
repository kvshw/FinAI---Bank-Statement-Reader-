# Quick Start Guide

## ✅ Setup Complete!

Your FinAI project is ready to run. Here's what's been set up:

### Database
- ✅ Supabase project created and configured
- ✅ All tables, RLS policies, and triggers set up
- ✅ Storage bucket created for file uploads

### Dependencies
- ✅ Frontend dependencies installed
- ✅ Backend dependencies installed (Python 3.11)

## 🚀 Running the App

From the `finai` directory:

```bash
pnpm dev
```

This will start:
- **Frontend**: http://localhost:3000
- **Backend API**: http://localhost:8000

## 📝 Environment Variables

Your `.env` file is already configured with:
- ✅ Supabase URL and anon key
- ✅ Supabase service role key
- ✅ OpenAI API key

Still need (optional):
- Stripe keys (for payment features)

## 🧪 Testing

1. **Start the servers**: `pnpm dev`
2. **Open browser**: http://localhost:3000
3. **Sign up/Sign in**: Create an account
4. **Upload a statement**: Go to `/upload` and upload a PDF or CSV

## 📚 Documentation

- `README.md` - Full project documentation
- `DEPLOY.md` - Deployment instructions
- `SETUP_COMPLETE.md` - Database setup details

## 🔧 Troubleshooting

### Backend won't start
- Make sure you're in the `finai` directory
- Check that Python 3.11 venv is activated: `cd apps/api && source venv/bin/activate`
- Verify `.env` file exists with all required variables

### Frontend won't start
- Make sure you ran `pnpm install` from the root
- Check that contracts package is built: `cd packages/contracts && pnpm build`

### Database connection issues
- Verify Supabase URL and keys in `.env`
- Check Supabase dashboard: https://supabase.com/dashboard/project/cwmoyvrvcehpwmsxzysa

