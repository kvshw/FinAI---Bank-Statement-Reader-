# Project Summary

## Generated File Tree

```
bank-statement-reader/
├── .cursorrules                 # MCP server configuration
├── .editorconfig
├── .env.example                 # Example environment variables
├── .eslintrc.json
├── .gitignore
├── .prettierignore
├── .prettierrc
├── README.md                     # Main documentation
├── SETUP.md                      # Quick setup guide
├── PROJECT_SUMMARY.md           # This file
├── package.json                  # Root workspace config
├── pnpm-workspace.yaml
├── turbo.json
│
├── apps/
│   ├── api/                      # FastAPI parser service
│   │   ├── app/
│   │   │   ├── __init__.py
│   │   │   ├── main.py           # FastAPI app & endpoints
│   │   │   ├── parser.py         # S-Pankki parsing logic
│   │   │   └── cli.py            # CLI tool
│   │   ├── tests/
│   │   │   ├── __init__.py
│   │   │   └── test_parser.py    # Unit tests
│   │   ├── package.json
│   │   ├── requirements.txt      # Python dependencies
│   │   └── pyproject.toml        # Ruff config
│   │
│   └── web/                      # Next.js 14 frontend
│       ├── src/
│       │   ├── app/
│       │   │   ├── actions.ts    # Server actions
│       │   │   ├── auth/page.tsx
│       │   │   ├── globals.css
│       │   │   ├── layout.tsx
│       │   │   ├── page.tsx      # Home page
│       │   │   ├── statements/
│       │   │   │   ├── page.tsx  # List statements
│       │   │   │   ├── new/page.tsx  # Upload
│       │   │   │   └── [id]/page.tsx # Statement detail
│       │   │   └── transactions/page.tsx
│       │   ├── components/
│       │   │   ├── ExtractedTable.tsx
│       │   │   ├── Navigation.tsx
│       │   │   ├── TransactionTable.tsx
│       │   │   └── UploadDropzone.tsx
│       │   └── lib/
│       │       ├── api.ts         # API client
│       │       └── supabase/
│       │           ├── client.ts
│       │           └── server.ts
│       ├── next.config.js
│       ├── package.json
│       ├── tailwind.config.ts
│       └── tsconfig.json
│
├── packages/
│   └── shared/                   # Shared TypeScript package
│       ├── src/
│       │   ├── index.ts
│       │   ├── types.ts           # TypeScript interfaces
│       │   ├── schemas.ts         # Zod schemas
│       │   ├── fi-format.ts       # Finnish format helpers
│       │   └── fi-format.test.ts  # Unit tests
│       ├── package.json
│       ├── tsconfig.json
│       └── vitest.config.ts
│
├── tools/
│   └── mcp-s-pankki/              # MCP server for Cursor
│       ├── index.js
│       └── package.json
│
├── supabase/
│   ├── migrations/
│   │   └── 001_initial_schema.sql  # Database schema
│   ├── config.toml
│   └── seed.sql
│
└── docs/
    └── donut-fine-tuning.md       # ML training guide
```

## Commands to Run

### Initial Setup

```bash
# 1. Install root dependencies
pnpm install

# 2. Set up Python environment
cd apps/api
python -m venv venv
source venv/bin/activate  # Windows: venv\Scripts\activate
pip install -r requirements.txt
cd ../..

# 3. Build shared package
cd packages/shared
pnpm build
cd ../..
```

### Development

**Terminal 1 - API Server:**
```bash
cd apps/api
source venv/bin/activate  # Windows: venv\Scripts\activate
uvicorn app.main:app --reload --port 8000
```

**Terminal 2 - Web App:**
```bash
cd apps/web
pnpm dev
```

**Terminal 3 - MCP Server (optional):**
```bash
cd tools/mcp-s-pankki
pnpm install
node index.js
```

### Testing

```bash
# Shared package tests
cd packages/shared
pnpm test

# API tests
cd apps/api
pytest
```

### CLI Usage

```bash
cd apps/api
source venv/bin/activate
python -m app.cli parse /path/to/statement.pdf
```

## Example .env.local

```bash
# Supabase
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InlvdXItcHJvamVjdCIsInJvbGUiOiJhbm9uIiwiaWF0IjoxNjE2MjM5MDIyfQ.example
SUPABASE_SERVICE_ROLE_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InlvdXItcHJvamVjdCIsInJvbGUiOiJzZXJ2aWNlX3JvbGUiLCJpYXQiOjE2MTYyMzkwMjJ9.example

# Parser API
NEXT_PUBLIC_PARSER_API_URL=http://localhost:8000
PARSER_API_URL=http://localhost:8000

# OCR (optional)
TESSDATA_PREFIX=/usr/local/share/tessdata
```

## Next Steps: Donut Fine-Tuning

The system is designed to collect ground truth corrections for future ML model training. See `docs/donut-fine-tuning.md` for:

1. **Dataset Collection**: Export ground truth pages from `ground_truth_pages` table
2. **Data Preparation**: Format for Donut/LayoutLMv3 training
3. **Training Scripts**: Example fine-tuning code
4. **Integration**: How to integrate trained models into the parser

### Key Features for Training

- **Ground Truth Storage**: `ground_truth_pages` table stores:
  - Page images (PNG, 1200px)
  - Curated JSON targets per page
  - Links to original statements

- **Human Corrections**: User edits are marked with `corrected=true` in transactions

- **Export Script**: Create `scripts/export-ground-truth.py` to generate training dataset

## Architecture Highlights

### Parsing Pipeline

1. **PDF Upload** → FastAPI `/parse/statement`
2. **Text Extraction** → pdfplumber (primary)
3. **Row Extraction** → Table detection → Regex fallback
4. **Normalization**:
   - Finnish amounts: `1 234,56` → `1234.56`
   - Compact dates: `ddmm` → ISO `yyyy-mm-dd`
5. **JSON Output** → Period + transactions array

### Data Flow

```
User → Upload PDF → API Parse → Review/Edit → Save to Supabase
                                              ↓
                                    statements + transactions
                                    (with corrected flags)
```

### Security

- **Row Level Security (RLS)**: All tables protected
- **User Isolation**: Users only see their own data
- **Service Role**: Only used server-side for admin operations

## Acceptance Criteria Status

✅ Sign up / log in (Supabase Auth)
✅ Upload S-Pankki PDF
✅ Extract transactions (date, name, amount)
✅ Review/edit rows inline
✅ Save to Supabase with `corrected` flags
✅ Statement list with counts and periods
✅ Transaction search/filter/export CSV
✅ Ground truth storage infrastructure
✅ MCP integration for Cursor

## Technologies

- **Frontend**: Next.js 14, React, TypeScript, Tailwind CSS
- **Backend**: FastAPI, Python 3.11
- **Database**: Supabase (PostgreSQL)
- **Auth**: Supabase Auth (Email/Password)
- **Parsing**: pdfplumber, regex, pytesseract (fallback)
- **Validation**: Zod schemas
- **Monorepo**: pnpm workspaces, Turbo

## File Count

- **Total Files**: ~50 files
- **TypeScript/TSX**: ~20 files
- **Python**: ~6 files
- **SQL**: ~2 files
- **Config**: ~10 files
- **Documentation**: ~4 files

## Ready to Use

The system is fully scaffolded and ready for:
1. Environment configuration
2. Supabase migration
3. Development server startup
4. First PDF upload

See `SETUP.md` for detailed setup instructions.

