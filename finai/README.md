# FinAI - Finnish Personal Finance App

A privacy-first, Finnish-focused personal finance app where users upload bank statements (PDF/CSV), parse & categorize transactions, view analytics dashboards, get AI insights, and generate PDF reports.

## Features

- 📄 **Bank Statement Upload**: Support for PDF and CSV formats
- 🔍 **Smart Parsing**: Bank-specific parsers (S-Pankki, Nordea, OP, etc.) with AI fallback
- 📊 **Analytics Dashboard**: Income vs expense, category breakdown, cashflow trends, savings rate
- 🤖 **AI Insights**: Monthly financial insights and savings opportunities
- 📈 **Transactions Management**: Filter, search, and edit transactions
- 💳 **Stripe Integration**: Freemium subscriptions (Free, Pro, Premium)
- 🔒 **Privacy First**: GDPR compliant with encryption at rest

## Tech Stack

- **Frontend**: Next.js 14 (App Router) + TypeScript + Tailwind + shadcn/ui + Recharts
- **Backend**: FastAPI (Python) + Pydantic
- **Database**: Supabase (PostgreSQL + Auth + Storage)
- **Payments**: Stripe Checkout + Webhooks
- **AI**: OpenAI (parsing assist + insights generation)
- **File Processing**: pdfplumber, pymupdf, pandas

## Getting Started

### Prerequisites

- Node.js 18+ and pnpm
- Python 3.10+
- Supabase account (cloud or local)
- Stripe account
- OpenAI API key

### Setup

1. Clone and install dependencies:
```bash
pnpm install
cd apps/api
python -m venv venv
source venv/bin/activate  # On Windows: venv\Scripts\activate
pip install -r requirements.txt
```

2. Copy environment variables:
```bash
cp .env.example .env
# Edit .env with your credentials
# Also copy to apps/web/.env.local for Next.js:
cp .env.example apps/web/.env.local
# Edit apps/web/.env.local - only NEXT_PUBLIC_* variables are needed
```

3. Set up Supabase:
```bash
# Apply schema from infra/supabase/schema.sql
# Update DATABASE_URL in .env
```

4. Run development servers:
```bash
pnpm dev
```

- Frontend: http://localhost:3000
- Backend API: http://localhost:8000

## Project Structure

```
finai/
├── apps/
│   ├── web/          # Next.js frontend
│   └── api/          # FastAPI backend
├── packages/
│   └── contracts/    # Shared TypeScript types + Pydantic models + OpenAPI
├── infra/
│   ├── supabase/     # SQL schema
│   └── docker-compose.yml
└── README.md
```

## Development

- `pnpm dev` - Run both frontend and backend
- `pnpm dev:web` - Run frontend only
- `pnpm dev:api` - Run backend only
- `pnpm test` - Run all tests
- `pnpm typecheck` - Type check TypeScript

## Deployment

See [DEPLOY.md](./DEPLOY.md) for deployment instructions.

## License

MIT

