# Bank Statement Reader

A privacy-first system for ingesting, parsing, and managing S-Pankki (Finnish bank) PDF statements.

## Features

- ✅ PDF parsing with pdfplumber + regex fallback
- ✅ User authentication via Supabase Auth
- ✅ Transaction extraction and review/editing
- ✅ Persistent storage in Supabase
- ✅ Human-in-the-loop corrections
- ✅ Ground truth storage for future ML training
- ✅ MCP integration for Cursor editor

## Project Structure

```
.
├── apps/
│   ├── web/          # Next.js 14 frontend
│   └── api/          # FastAPI parser service
├── packages/
│   └── shared/       # Shared TypeScript types & schemas
├── tools/
│   └── mcp-s-pankki/ # MCP server for Cursor
├── supabase/
│   └── migrations/   # Database migrations
└── package.json      # Root pnpm workspace config
```

## Prerequisites

- Node.js 18+
- pnpm 8+
- Python 3.11+
- Supabase account (or local instance)

## Setup

### 1. Install Dependencies

```bash
# Install root dependencies
pnpm install

# Install Python dependencies
cd apps/api
python -m venv venv
source venv/bin/activate  # On Windows: venv\Scripts\activate
pip install -r requirements.txt
```

### 2. Supabase Setup

1. Create a Supabase project at https://supabase.com
2. Run the migration:

```bash
# Using Supabase CLI (recommended)
supabase db push

# Or manually apply the SQL:
# Copy supabase/migrations/001_initial_schema.sql to Supabase SQL Editor
```

3. Get your Supabase credentials:
   - Project URL
   - Anon key
   - Service role key

### 3. Environment Variables

Create `.env.local` in the root:

```bash
# Supabase
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key

# Parser API
NEXT_PUBLIC_PARSER_API_URL=http://localhost:8000
PARSER_API_URL=http://localhost:8000

# OCR (optional)
TESSDATA_PREFIX=/usr/local/share/tessdata
```

### 4. Start Development Servers

**Terminal 1 - API Server:**
```bash
cd apps/api
source venv/bin/activate
uvicorn app.main:app --reload --port 8000
```

**Terminal 2 - Web App:**
```bash
cd apps/web
pnpm dev
```

**Terminal 3 - MCP Server (optional, for Cursor):**
```bash
cd tools/mcp-s-pankki
node index.js
```

## Usage

### Web App

1. Navigate to http://localhost:3000
2. Sign up / Sign in
3. Upload an S-Pankki PDF statement
4. Review and edit extracted transactions
5. Save to database

### API Endpoints

- `POST /parse/statement` - Parse PDF and extract transactions
- `GET /page-image?pdf=...&page=...` - Render PDF page to PNG
- `GET /health` - Health check

### CLI Tool

```bash
cd apps/api
python -m app.cli parse /path/to/statement.pdf
```

### MCP Tools (in Cursor)

Once configured in Cursor settings:

- `parseStatement({ pdfPath })` - Parse a PDF
- `renderPage({ pdfPath, page })` - Render a page
- `toCSV({ statementId })` - Export to CSV

## Testing

```bash
# Shared package tests
cd packages/shared
pnpm test

# API tests
cd apps/api
pytest
```

## Development Commands

```bash
# Root level
pnpm dev          # Run all dev servers (if configured)
pnpm build        # Build all packages
pnpm lint         # Lint all packages
pnpm test         # Run all tests

# Individual apps
cd apps/web && pnpm dev
cd apps/api && uvicorn app.main:app --reload
```

## Next Steps: Donut Fine-Tuning

See `docs/donut-fine-tuning.md` for instructions on:
- Extracting ground truth dataset from `ground_truth_pages` table
- Preparing training data format
- Running Donut/LayoutLMv3 fine-tuning
- Integrating improved models

## Architecture

### Parsing Flow

1. PDF uploaded → FastAPI `/parse/statement`
2. pdfplumber extracts text/tables
3. Regex fallback for transaction rows
4. Normalize Finnish amounts (1 234,56 → 1234.56)
5. Convert compact dates (ddmm → ISO)
6. Return JSON with period + transactions

### Data Flow

1. User uploads PDF
2. Frontend calls API to parse
3. User reviews/edits transactions
4. Server action saves to Supabase:
   - `statements` table (metadata)
   - `transactions` table (rows)
   - `ground_truth_pages` (optional, for training)

### Security

- Row Level Security (RLS) on all tables
- Users can only access their own data
- Service role key only used server-side

## License

MIT

