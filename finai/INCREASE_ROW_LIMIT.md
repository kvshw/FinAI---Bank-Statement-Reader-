# How to Increase Supabase PostgREST Row Limit

Supabase PostgREST has a default limit of **1,000 rows** per request. There are several ways to handle this:

## Option 1: Increase Limit in Supabase Dashboard (Cloud Projects)

For Supabase Cloud projects, you can increase the `max_rows` setting:

1. Go to your [Supabase Dashboard](https://supabase.com/dashboard)
2. Select your project (`finai`)
3. Navigate to **Settings** → **API**
4. Look for **"Max Rows"** or **"PostgREST Settings"**
5. Increase the `max_rows` value (e.g., to 10,000 or 50,000)
6. Save the changes

**Note:** There may be a maximum limit imposed by Supabase (typically 10,000-100,000 depending on your plan).

## Option 2: Use Direct PostgreSQL Connection (Recommended for Large Datasets)

If you need to fetch more than the PostgREST limit allows, you can use direct PostgreSQL connections:

1. **Get Database Connection String:**
   - Supabase Dashboard → Settings → Database
   - Copy the "Connection string" (use the Transaction Pooler or Session Pooler)

2. **Install psycopg2:**
   ```bash
   pip install psycopg2-binary
   ```

3. **Use Direct SQL Queries:**
   The backend already supports this approach - you can modify `list_transactions` to use direct SQL when needed.

## Option 3: Use Pagination (Current Implementation)

The current implementation already handles this by making multiple API calls in batches of 1,000 rows. This works automatically and doesn't require any configuration changes.

**Pros:**
- ✅ Works immediately
- ✅ No configuration needed
- ✅ Respects Supabase's default limits
- ✅ Good for large datasets

**Cons:**
- ⚠️ Multiple API calls (slightly slower)
- ⚠️ More network requests

## Current Implementation

The frontend (`apps/web/src/app/page.tsx`) already implements pagination for "all-time" queries:
- Fetches in batches of 1,000
- Combines all batches into a single result
- Automatically handles all 2,215+ transactions

## Recommendation

For your use case (2,215 transactions), **Option 3 (Pagination)** is already working and is the best approach because:
- It's already implemented
- It works with any Supabase plan
- It's scalable (will work even if you have 100,000+ transactions)
- No configuration changes needed

If you want to reduce the number of API calls, use **Option 1** to increase the limit to 10,000 in the Supabase Dashboard.

