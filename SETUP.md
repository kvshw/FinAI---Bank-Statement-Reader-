# Quick Setup Guide

## Prerequisites Checklist

- [ ] Node.js 18+ installed
- [ ] pnpm 8+ installed (`npm install -g pnpm`)
- [ ] Python 3.11+ installed
- [ ] Supabase account created

## Step-by-Step Setup

### 1. Install Dependencies

```bash
# From project root
pnpm install

# Python dependencies
cd apps/api
python -m venv venv
source venv/bin/activate  # Windows: venv\Scripts\activate
pip install -r requirements.txt
```

### 2. Supabase Configuration

1. Go to https://supabase.com and create a new project
2. Wait for project to initialize
3. Go to SQL Editor
4. Copy and paste contents of `supabase/migrations/001_initial_schema.sql`
5. Run the migration
6. Go to Settings > API
7. Copy your:
   - Project URL
   - `anon` public key
   - `service_role` secret key (keep this secret!)

### 3. Create Environment File

Create `.env.local` in the project root:

```bash
# Supabase
NEXT_PUBLIC_SUPABASE_URL=https://xxxxxxxxxxxxx.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
SUPABASE_SERVICE_ROLE_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...

# Parser API (defaults shown)
NEXT_PUBLIC_PARSER_API_URL=http://localhost:8000
PARSER_API_URL=http://localhost:8000
```

### 4. Start Development Servers

**Terminal 1 - API Server:**
```bash
cd apps/api
source venv/bin/activate  # Windows: venv\Scripts\activate
uvicorn app.main:app --reload --port 8000
```

You should see:
```
INFO:     Uvicorn running on http://127.0.0.1:8000
```

**Terminal 2 - Web App:**
```bash
cd apps/web
pnpm dev
```

You should see:
```
✓ Ready in 2.3s
○ Local:        http://localhost:3000
```

### 5. Test the Setup

1. Open http://localhost:3000
2. Click "Sign Up"
3. Create an account
4. Upload a test S-Pankki PDF (or use the test endpoint)

### 6. (Optional) MCP Server Setup for Cursor

1. Install MCP dependencies:
```bash
cd tools/mcp-s-pankki
pnpm install
```

2. Add to Cursor settings (Cursor > Settings > Features > Model Context Protocol):

```json
{
  "mcpServers": {
    "s-pankki-parser": {
      "command": "node",
      "args": ["tools/mcp-s-pankki/index.js"],
      "env": {
        "PARSER_API_URL": "http://localhost:8000"
      }
    }
  }
}
```

3. Restart Cursor

## Troubleshooting

### API server won't start
- Check Python version: `python --version` (should be 3.11+)
- Verify venv is activated
- Try: `pip install --upgrade -r requirements.txt`

### Web app won't start
- Check Node version: `node --version` (should be 18+)
- Try: `pnpm install` again
- Check for port 3000 conflicts

### Supabase connection errors
- Verify `.env.local` has correct values
- Check Supabase project is active
- Verify RLS policies are applied (run migration again)

### PDF parsing fails
- Check API server is running on port 8000
- Verify PDF is valid S-Pankki format
- Check API logs for errors

## Next Steps

- See `README.md` for full documentation
- See `docs/donut-fine-tuning.md` for ML training setup
- Check `.cursorrules` for MCP integration details

