"""FinAI Backend API"""
from fastapi import FastAPI, UploadFile, File, HTTPException, Query, Depends, Form, Request, Body
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from typing import Optional, List
from datetime import datetime, date
import uuid
from supabase import create_client, Client
from app.config import get_settings
from app.auth import get_current_user
from app.parser import parse_statement as parse_pdf_statement
from app.csv_parser import parse_csv_statement
from app.categorization import categorize_transaction, categorize_with_ai
import os

app = FastAPI(title="FinAI API", version="1.0.0")

settings = get_settings()

# Add exception handler to ensure CORS headers are always included
@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    """Global exception handler to ensure CORS headers are included"""
    from fastapi.responses import JSONResponse
    print(f"Unhandled exception: {type(exc).__name__}: {str(exc)}")
    
    # Get origin from request headers
    origin = request.headers.get("origin", "http://localhost:3000")
    
    return JSONResponse(
        status_code=500,
        content={"detail": f"Internal server error: {str(exc)}"},
        headers={
            "Access-Control-Allow-Origin": origin,
            "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
            "Access-Control-Allow-Headers": "*",
            "Access-Control-Allow-Credentials": "true",
        }
    )

# CORS middleware
origins = settings.cors_origins.split(",") if settings.cors_origins else ["http://localhost:3000"]
# Strip whitespace from origins
origins = [origin.strip() for origin in origins]
# Always include localhost:3000 and 3001 for development
if "http://localhost:3000" not in origins:
    origins.append("http://localhost:3000")
if "http://localhost:3001" not in origins:
    origins.append("http://localhost:3001")

print(f"CORS origins configured: {origins}")

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["*"],
    expose_headers=["*"],
)


def get_supabase() -> Client:
    """Get Supabase client"""
    if not settings.supabase_url:
        raise HTTPException(
            status_code=500,
            detail="SUPABASE_URL is not configured. Please check your .env file."
        )
    if not settings.supabase_service_role_key:
        raise HTTPException(
            status_code=500,
            detail="SUPABASE_SERVICE_ROLE_KEY is not configured. Please check your .env file."
        )
    return create_client(settings.supabase_url, settings.supabase_service_role_key)


@app.get("/health")
async def health():
    """Health check"""
    return {"status": "ok"}


@app.post("/v1/upload")
async def upload_statement(
    file: UploadFile = File(...),
    source_bank: str = Form("S-Pankki"),
    user: dict = Depends(get_current_user),
):
    """
    Upload bank statement file (PDF or CSV).
    Stores file in Supabase Storage and returns statement record.
    """
    supabase = get_supabase()
    user_id = user["user_id"]
    
    # Validate file type
    filename = file.filename or "statement"
    file_ext = filename.lower().split(".")[-1]
    if file_ext not in ["pdf", "csv"]:
        raise HTTPException(status_code=400, detail="File must be PDF or CSV")
    
    try:
        # Read file bytes
        file_bytes = await file.read()
        
        # Upload to Supabase Storage
        storage_path = f"{user_id}/{uuid.uuid4()}.{file_ext}"
        
        supabase.storage.from_(settings.file_bucket).upload(
            storage_path,
            file_bytes,
            file_options={"content-type": f"application/{file_ext}"}
        )
        
        # Create statement record
        statement_data = {
            "user_id": user_id,
            "filename": filename,
            "storage_path": storage_path,
            "source_bank": source_bank,
            "status": "uploaded",
        }
        
        result = supabase.table("statements").insert(statement_data).execute()
        
        if not result.data:
            raise HTTPException(status_code=500, detail="Failed to create statement record")
        
        statement = result.data[0]
        
        return {
            "statement_id": statement["id"],
            "storage_path": storage_path,
        }
        
    except HTTPException:
        raise
    except Exception as e:
        import traceback
        error_details = traceback.format_exc()
        print(f"Upload error: {str(e)}")
        print(f"Traceback: {error_details}")
        raise HTTPException(status_code=500, detail=f"Upload failed: {str(e)}")


@app.post("/v1/upload/batch")
async def upload_statements_batch(
    request: Request,
    source_bank: str = Form("S-Pankki"),
    user: dict = Depends(get_current_user),
):
    """
    Upload multiple bank statement files (PDF or CSV) - up to 50 files.
    Stores files in Supabase Storage and returns statement records.
    """
    # Parse multipart form data
    form = await request.form()
    files_list = []
    
    # Extract all files from form (they come as UploadFile objects)
    for key, value in form.items():
        if key == "files" or (hasattr(value, 'filename') and hasattr(value, 'read')):
            if hasattr(value, 'filename') and hasattr(value, 'read'):
                files_list.append(value)
    
    # Also check form.multi_items() for multiple files with same name
    for key, value in form.multi_items():
        if key == "files" and hasattr(value, 'filename') and hasattr(value, 'read'):
            files_list.append(value)
    
    if len(files_list) > 50:
        raise HTTPException(status_code=400, detail="Maximum 50 files allowed per batch")
    
    if len(files_list) == 0:
        raise HTTPException(status_code=400, detail="No files provided")
    
    supabase = get_supabase()
    user_id = user["user_id"]
    
    uploaded_statements = []
    errors = []
    
    for idx, file in enumerate(files_list):
        try:
            # Validate file type
            filename = file.filename or f"statement_{idx+1}"
            file_ext = filename.lower().split(".")[-1]
            if file_ext not in ["pdf", "csv"]:
                errors.append({"filename": filename, "error": "File must be PDF or CSV"})
                continue
            
            # Read file bytes
            file_bytes = await file.read()
            
            # Upload to Supabase Storage
            storage_path = f"{user_id}/{uuid.uuid4()}.{file_ext}"
            
            supabase.storage.from_(settings.file_bucket).upload(
                storage_path,
                file_bytes,
                file_options={"content-type": f"application/{file_ext}"}
            )
            
            # Create statement record
            statement_data = {
                "user_id": user_id,
                "filename": filename,
                "storage_path": storage_path,
                "source_bank": source_bank,
                "status": "uploaded",
            }
            
            result = supabase.table("statements").insert(statement_data).execute()
            
            if not result.data:
                errors.append({"filename": filename, "error": "Failed to create statement record"})
                continue
            
            uploaded_statements.append({
                "statement_id": result.data[0]["id"],
                "storage_path": storage_path,
                "filename": filename,
            })
            
        except Exception as e:
            errors.append({"filename": file.filename or f"file_{idx+1}", "error": str(e)})
            print(f"Error uploading file {idx+1} ({file.filename}): {str(e)}")
    
    return {
        "uploaded": uploaded_statements,
        "errors": errors,
        "total": len(files_list),
        "successful": len(uploaded_statements),
        "failed": len(errors),
    }


@app.post("/v1/parse")
async def parse_statement(
    storage_path: str = Form(...),
    source_bank: str = Form("S-Pankki"),
    force_duplicate: str = Form("false"),
    user: dict = Depends(get_current_user),
):
    """
    Parse uploaded statement and create transactions.
    Returns statement and transactions.
    
    Args:
        force_duplicate: If True, proceed even if duplicate statement is found
    """
    supabase = get_supabase()
    user_id = user["user_id"]
    
    # Convert force_duplicate string to boolean
    force_duplicate_bool = force_duplicate.lower() in ("true", "1", "yes")
    
    try:
        # Find statement
        statement_result = supabase.table("statements").select("*").eq("storage_path", storage_path).eq("user_id", user_id).execute()
        
        if not statement_result.data:
            raise HTTPException(status_code=404, detail="Statement not found")
        
        statement = statement_result.data[0]
        
        # Update status (only if not already parsed, to allow re-parsing with force_duplicate)
        if statement.get("status") != "parsed" or force_duplicate_bool:
            supabase.table("statements").update({"status": "parsing"}).eq("id", statement["id"]).execute()
        
        # Download file from storage
        file_bytes = supabase.storage.from_(settings.file_bucket).download(storage_path)
        
        # Check if file is empty
        if not file_bytes or len(file_bytes) == 0:
            raise HTTPException(status_code=400, detail="The file is empty or could not be downloaded from storage. Please try uploading again.")
        
        # Determine file type and parse
        file_ext = storage_path.split(".")[-1].lower()
        
        if file_ext == "pdf":
            parse_result = parse_pdf_statement(file_bytes, bank=source_bank)
        elif file_ext == "csv":
            parse_result = parse_csv_statement(file_bytes, source_bank=source_bank)
        else:
            raise HTTPException(status_code=400, detail="Unsupported file type")
        
        if "error" in parse_result:
            supabase.table("statements").update({
                "status": "error",
                "parse_error": parse_result["error"]
            }).eq("id", statement["id"]).execute()
            raise HTTPException(status_code=400, detail=parse_result["error"])
        
        transactions_raw = parse_result.get("transactions", [])
        
        if not transactions_raw:
            supabase.table("statements").update({"status": "error", "parse_error": "No transactions found"}).eq("id", statement["id"]).execute()
            raise HTTPException(status_code=400, detail="No transactions found in statement")
        
        # Check for duplicate statements based on period and bank
        period_start = parse_result.get("period", {}).get("start") if "period" in parse_result else None
        period_end = parse_result.get("period", {}).get("end") if "period" in parse_result else None
        
        duplicate_statement = None
        if period_start and period_end:
            # Check for existing statements with same period and bank
            duplicate_check = supabase.table("statements").select("id, filename, uploaded_at, period_start, period_end").eq("user_id", user_id).eq("source_bank", source_bank).eq("period_start", period_start).eq("period_end", period_end).neq("id", statement["id"]).execute()
            
            if duplicate_check.data and len(duplicate_check.data) > 0:
                duplicate_statement = duplicate_check.data[0]
        
        # If duplicate found, return early with duplicate info (don't insert transactions yet)
        # Unless force_duplicate is True
        if duplicate_statement and not force_duplicate_bool:
            return {
                "statement": statement,
                "transactions": [],
                "is_duplicate": True,
                "duplicate_info": {
                    "id": duplicate_statement["id"],
                    "filename": duplicate_statement.get("filename", "Unknown"),
                    "uploaded_at": duplicate_statement.get("uploaded_at"),
                    "period_start": duplicate_statement.get("period_start"),
                    "period_end": duplicate_statement.get("period_end"),
                },
                "message": f"A statement for the same period ({period_start} to {period_end}) from {source_bank} already exists.",
            }
        
        # Categorize transactions (rule-based first)
        # Always categorize, even if category exists (to ensure proper categorization)
        for idx, tx in enumerate(transactions_raw):
            # Get description from various possible fields
            description = tx.get("description") or tx.get("name", "")
            merchant = tx.get("merchant")
            # Get amount - handle both positive/negative and ensure it's a float
            amount_raw = tx.get("amount") or tx.get("amount_eur", 0)
            try:
                amount = float(amount_raw)
            except (ValueError, TypeError):
                amount = 0.0
            
            # Categorize using rule-based logic
            category = categorize_transaction(
                description,
                merchant,
                amount
            )
            tx["category"] = category
            
            # Log categorization for debugging (only for first few transactions)
            if idx < 5:
                print(f"DEBUG: Categorized transaction {idx+1}: '{description[:50]}' -> {category} (amount: {amount})")
            
            # Set merchant if not present but we can extract it from description
            if not merchant and description:
                # Try to extract merchant name from common patterns
                # This is a simple heuristic - could be improved
                merchant = None
        
        # AI categorization (if enabled and API key available)
        if settings.openai_api_key:
            try:
                transactions_raw = await categorize_with_ai(transactions_raw, settings.openai_api_key)
            except Exception as e:
                error_msg = str(e)
                print(f"AI categorization failed: {error_msg}")
                # Continue without AI categorization - rule-based is already applied
                import traceback
                print(f"AI categorization traceback: {traceback.format_exc()}")
        
        # Insert transactions
        transactions_insert = []
        for tx in transactions_raw:
            transactions_insert.append({
                "user_id": user_id,
                "statement_id": statement["id"],
                "txn_date": tx.get("date") or tx.get("txn_date"),
                "description": tx.get("description") or tx.get("name", ""),
                "amount": tx.get("amount") or tx.get("amount_eur", 0),
                "currency": tx.get("currency", "EUR"),
                "category": tx.get("category", "Uncategorized"),
                "subcategory": tx.get("subcategory"),
                "merchant": tx.get("merchant"),
                "balance_after": tx.get("balance_after"),
                "was_ai_categorized": tx.get("was_ai_categorized", False),
                "txid": tx.get("txid"),
                "source_bank": source_bank,  # Add source bank to transaction
            })
        
        # If force_duplicate is True and statement was already parsed, delete existing transactions first
        if force_duplicate_bool and statement.get("status") == "parsed":
            # Delete existing transactions for this statement
            supabase.table("transactions").delete().eq("statement_id", statement["id"]).execute()
        
        # Insert all transactions
        if transactions_insert:
            supabase.table("transactions").insert(transactions_insert).execute()
        
        # Update statement with period info
        update_data = {"status": "parsed"}
        if "period" in parse_result:
            update_data["period_start"] = parse_result["period"].get("start")
            update_data["period_end"] = parse_result["period"].get("end")
        
        supabase.table("statements").update(update_data).eq("id", statement["id"]).execute()
        
        # Fetch created transactions
        txns_result = supabase.table("transactions").select("*").eq("statement_id", statement["id"]).execute()
        
        return {
            "statement": statement,
            "transactions": txns_result.data or [],
            "is_duplicate": False,
        }
        
    except HTTPException:
        raise
    except Exception as e:
        # Update statement status to error
        try:
            supabase.table("statements").update({
                "status": "error",
                "parse_error": str(e)
            }).eq("id", statement["id"]).execute()
        except:
            pass
        
        raise HTTPException(status_code=500, detail=f"Parsing failed: {str(e)}")


@app.post("/v1/parse/batch")
async def parse_statements_batch(
    storage_paths: List[str] = Body(...),
    source_bank: str = Body("S-Pankki"),
    user: dict = Depends(get_current_user),
):
    """
    Parse multiple uploaded statements in batch.
    Returns results for all statements.
    """
    if len(storage_paths) > 50:
        raise HTTPException(status_code=400, detail="Maximum 50 files allowed per batch")
    
    supabase = get_supabase()
    user_id = user["user_id"]
    
    results = []
    errors = []
    duplicates = []  # Track duplicates separately
    
    for idx, storage_path in enumerate(storage_paths):
        print(f"DEBUG Batch Parse [{idx+1}/{len(storage_paths)}]: Processing {storage_path}")
        try:
            # Find statement
            statement_result = supabase.table("statements").select("*").eq("storage_path", storage_path).eq("user_id", user_id).execute()
            
            if not statement_result.data:
                # Try to extract filename from storage_path
                filename = storage_path.split("/")[-1] if "/" in storage_path else storage_path
                print(f"ERROR: Statement not found for {storage_path}")
                errors.append({
                    "storage_path": storage_path,
                    "filename": filename,
                    "error": "Statement not found"
                })
                continue
            
            statement = statement_result.data[0]
            
            # Check if statement was already parsed (might be from single file path)
            if statement.get("status") == "parsed":
                print(f"WARNING: Statement {storage_path} already parsed, skipping batch processing")
                # Don't add to errors, just skip
                continue
            
            # Update status
            supabase.table("statements").update({"status": "parsing"}).eq("id", statement["id"]).execute()
            
            # Download file from storage
            try:
                file_bytes = supabase.storage.from_(settings.file_bucket).download(storage_path)
            except Exception as download_err:
                filename = statement.get("filename", storage_path.split("/")[-1] if "/" in storage_path else storage_path)
                error_msg = f"Failed to download file from storage: {str(download_err)}"
                print(f"ERROR: {error_msg} for {storage_path}")
                errors.append({
                    "storage_path": storage_path,
                    "filename": filename,
                    "error": error_msg
                })
                continue
            
            # Check if file is empty
            if not file_bytes or len(file_bytes) == 0:
                filename = statement.get("filename", storage_path.split("/")[-1] if "/" in storage_path else storage_path)
                print(f"WARNING: File {storage_path} is empty (0 bytes) after download")
                errors.append({
                    "storage_path": storage_path,
                    "filename": filename,
                    "error": "The file is empty or could not be downloaded from storage. Please try uploading again."
                })
                continue
            
            print(f"DEBUG: Successfully downloaded {storage_path}, size: {len(file_bytes)} bytes")
            
            # Determine file type and parse
            file_ext = storage_path.split(".")[-1].lower()
            
            if file_ext == "pdf":
                parse_result = parse_pdf_statement(file_bytes, bank=source_bank)
            elif file_ext == "csv":
                parse_result = parse_csv_statement(file_bytes, source_bank=source_bank)
            else:
                errors.append({
                    "storage_path": storage_path,
                    "filename": statement.get("filename", storage_path.split("/")[-1] if "/" in storage_path else storage_path),
                    "error": "Unsupported file type"
                })
                continue
            
            if "error" in parse_result:
                supabase.table("statements").update({
                    "status": "error",
                    "parse_error": parse_result["error"]
                }).eq("id", statement["id"]).execute()
                errors.append({
                    "storage_path": storage_path,
                    "filename": statement.get("filename", storage_path.split("/")[-1] if "/" in storage_path else storage_path),
                    "error": parse_result["error"]
                })
                continue
            
            transactions_raw = parse_result.get("transactions", [])
            
            if not transactions_raw:
                supabase.table("statements").update({"status": "error", "parse_error": "No transactions found"}).eq("id", statement["id"]).execute()
                errors.append({
                    "storage_path": storage_path,
                    "filename": statement.get("filename", storage_path.split("/")[-1] if "/" in storage_path else storage_path),
                    "error": "No transactions found"
                })
                continue
            
            # Check for duplicate statements based on period and bank
            period_start = parse_result.get("period", {}).get("start") if "period" in parse_result else None
            period_end = parse_result.get("period", {}).get("end") if "period" in parse_result else None
            
            if period_start and period_end:
                # Check for existing statements with same period and bank
                duplicate_check = supabase.table("statements").select("id, filename, uploaded_at").eq("user_id", user_id).eq("source_bank", source_bank).eq("period_start", period_start).eq("period_end", period_end).neq("id", statement["id"]).execute()
                
                if duplicate_check.data and len(duplicate_check.data) > 0:
                    # Track duplicate separately (don't add to errors yet)
                    duplicates.append({
                        "storage_path": storage_path,
                        "statement_id": statement["id"],
                        "filename": statement.get("filename", "Unknown"),
                        "duplicate_info": {
                            "id": duplicate_check.data[0]["id"],
                            "filename": duplicate_check.data[0].get("filename", "Unknown"),
                            "uploaded_at": duplicate_check.data[0].get("uploaded_at"),
                            "period_start": period_start,
                            "period_end": period_end,
                        },
                        "message": f"A statement for the same period ({period_start} to {period_end}) from {source_bank} already exists (filename: {duplicate_check.data[0].get('filename', 'Unknown')})"
                    })
                    # Don't update status yet - wait for user confirmation
                    continue
            
            # Categorize transactions (rule-based first)
            for tx in transactions_raw:
                description = tx.get("description") or tx.get("name", "")
                merchant = tx.get("merchant")
                amount_raw = tx.get("amount") or tx.get("amount_eur", 0)
                try:
                    amount = float(amount_raw)
                except (ValueError, TypeError):
                    amount = 0.0
                
                category = categorize_transaction(description, merchant, amount)
                tx["category"] = category
            
            # AI categorization (if enabled and API key available) - skip for batch to save time
            # Rule-based categorization is sufficient for batch processing
            
            # Insert transactions
            transactions_insert = []
            for tx in transactions_raw:
                transactions_insert.append({
                    "user_id": user_id,
                    "statement_id": statement["id"],
                    "txn_date": tx.get("date") or tx.get("txn_date"),
                    "description": tx.get("description") or tx.get("name", ""),
                    "amount": tx.get("amount") or tx.get("amount_eur", 0),
                    "currency": tx.get("currency", "EUR"),
                    "category": tx.get("category", "Uncategorized"),
                    "subcategory": tx.get("subcategory"),
                    "merchant": tx.get("merchant"),
                    "balance_after": tx.get("balance_after"),
                    "was_ai_categorized": False,  # Skip AI for batch
                    "txid": tx.get("txid"),
                    "source_bank": source_bank,  # Add source bank to transaction
                })
            
            # Insert all transactions
            if transactions_insert:
                supabase.table("transactions").insert(transactions_insert).execute()
            
            # Update statement with period info
            update_data = {"status": "parsed"}
            if "period" in parse_result:
                update_data["period_start"] = parse_result["period"].get("start")
                update_data["period_end"] = parse_result["period"].get("end")
            
            supabase.table("statements").update(update_data).eq("id", statement["id"]).execute()
            
            # Fetch created transactions count
            txns_result = supabase.table("transactions").select("id").eq("statement_id", statement["id"]).execute()
            
            results.append({
                "statement_id": statement["id"],
                "filename": statement.get("filename"),
                "storage_path": storage_path,
                "transactions_count": len(txns_result.data) if txns_result.data else 0,
                "status": "parsed",
            })
            
        except Exception as e:
            error_msg = str(e)
            filename = statement.get("filename", storage_path.split("/")[-1] if "/" in storage_path else storage_path) if 'statement' in locals() else (storage_path.split("/")[-1] if "/" in storage_path else storage_path)
            errors.append({
                "storage_path": storage_path,
                "filename": filename,
                "error": error_msg
            })
            print(f"Error parsing {storage_path}: {error_msg}")
            # Update statement status to error
            try:
                if 'statement' in locals():
                    supabase.table("statements").update({
                        "status": "error",
                        "parse_error": error_msg
                    }).eq("id", statement["id"]).execute()
                else:
                    supabase.table("statements").update({
                        "status": "error",
                        "parse_error": error_msg
                    }).eq("storage_path", storage_path).eq("user_id", user_id).execute()
            except Exception as update_err:
                print(f"Failed to update statement status: {update_err}")
                pass
    
    return {
        "results": results,
        "errors": errors,
        "duplicates": duplicates,  # Return duplicates separately
        "total": len(storage_paths),
        "successful": len(results),
        "failed": len(errors) + len(duplicates),  # Include duplicates in failed count
    }


@app.get("/v1/transactions")
async def list_transactions(
    from_date: Optional[str] = Query(None, alias="from"),
    to_date: Optional[str] = Query(None, alias="to"),
    category: Optional[str] = Query(None),
    limit: int = Query(100, ge=1, le=10000),  # Max limit - can be increased via Supabase Dashboard
    offset: int = Query(0, ge=0),
    user: dict = Depends(get_current_user),
):
    """List transactions with filters
    
    Note: Supabase PostgREST has a default limit of 1000 rows per request.
    To increase this limit:
    1. Go to Supabase Dashboard > Settings > API
    2. Find "Max Rows" setting and increase it (e.g., to 10000)
    3. The frontend automatically handles pagination for larger datasets
    """
    supabase = get_supabase()
    user_id = user["user_id"]
    
    print(f"DEBUG: Filtering transactions - from: {from_date}, to: {to_date}, category: {category}, limit: {limit}")
    
    # Standard PostgREST query (respects configured max_rows setting)
    query = supabase.table("transactions").select("*", count="exact").eq("user_id", user_id)
    
    if from_date:
        # Ensure date is in YYYY-MM-DD format
        if len(from_date) >= 10:
            from_date = from_date[:10]
        query = query.gte("txn_date", from_date)
        print(f"DEBUG: Applied from_date filter: {from_date}")
    
    if to_date:
        # Ensure date is in YYYY-MM-DD format
        if len(to_date) >= 10:
            to_date = to_date[:10]
        query = query.lte("txn_date", to_date)
        print(f"DEBUG: Applied to_date filter: {to_date}")
    
    if category:
        query = query.eq("category", category)
        print(f"DEBUG: Applied category filter: {category}")
    
    query = query.order("txn_date", desc=True)
    
    # PostgREST respects the configured max_rows setting (default 1000)
    # If limit exceeds max_rows, Supabase will cap it automatically
    # Frontend handles pagination for larger datasets
    actual_limit = min(limit, 1000)  # Default max, but respects configured max_rows if higher
    query = query.range(offset, offset + actual_limit - 1)
    
    result = query.execute()
    total_count = result.count or 0
    
    print(f"DEBUG: Requested limit: {limit}, actual limit used: {actual_limit}, offset: {offset}")
    print(f"DEBUG: Found {len(result.data) if result.data else 0} transactions, total available: {total_count}")
    # Ensure dates are properly formatted as YYYY-MM-DD strings
    transactions = []
    for tx in (result.data or []):
        if tx.get("txn_date"):
            # If it's a date object, convert to string
            if isinstance(tx["txn_date"], date):
                tx["txn_date"] = tx["txn_date"].strftime("%Y-%m-%d")
            elif isinstance(tx["txn_date"], datetime):
                tx["txn_date"] = tx["txn_date"].strftime("%Y-%m-%d")
            # If it's already a string, ensure it's in YYYY-MM-DD format
            elif isinstance(tx["txn_date"], str) and len(tx["txn_date"]) > 10:
                tx["txn_date"] = tx["txn_date"][:10]
        transactions.append(tx)
    
    return {
        "transactions": transactions,
        "total": total_count,
    }


@app.post("/v1/transactions")
async def create_transaction(
    request: Request,
    user: dict = Depends(get_current_user),
):
    """Create a new transaction manually"""
    supabase = get_supabase()
    user_id = user["user_id"]
    
    body = await request.json()
    
    # Validate required fields
    required_fields = ["txn_date", "description", "amount"]
    for field in required_fields:
        if field not in body:
            raise HTTPException(status_code=400, detail=f"Missing required field: {field}")
    
    # Create transaction
    transaction_data = {
        "user_id": user_id,
        "txn_date": body["txn_date"],
        "description": body["description"],
        "amount": float(body["amount"]),
        "currency": body.get("currency", "EUR"),
        "category": body.get("category", "Uncategorized"),
        "merchant": body.get("merchant"),
        "balance_after": body.get("balance_after"),
    }
    
    result = supabase.table("transactions").insert(transaction_data).execute()
    
    if not result.data:
        raise HTTPException(status_code=500, detail="Failed to create transaction")
    
    return result.data[0]


@app.patch("/v1/transactions/{txn_id}")
async def update_transaction(
    txn_id: str,
    request: Request,
    user: dict = Depends(get_current_user),
):
    """Update transaction (full update support)"""
    try:
        supabase = get_supabase()
        user_id = user["user_id"]
        
        # Verify ownership
        txn_result = supabase.table("transactions").select("*").eq("id", txn_id).eq("user_id", user_id).execute()
        
        if not txn_result.data:
            raise HTTPException(status_code=404, detail="Transaction not found")
        
        body = await request.json()
        print(f"DEBUG: Updating transaction {txn_id} with body: {list(body.keys())}")
        
        # Update allowed fields
        update_data = {}
        allowed_fields = ["category", "subcategory", "merchant", "description", "amount", "txn_date", "balance_after", "currency"]
        for field in allowed_fields:
            if field in body:
                if field == "amount":
                    try:
                        update_data[field] = float(body[field])
                    except (ValueError, TypeError):
                        raise HTTPException(status_code=400, detail=f"Invalid amount value: {body[field]}")
                elif field == "txn_date":
                    # Ensure date is in correct format
                    date_str = str(body[field])
                    if len(date_str) >= 10:
                        update_data[field] = date_str[:10]  # Take YYYY-MM-DD part
                    else:
                        update_data[field] = date_str
                elif field == "description":
                    # Truncate description if too long (database might have length limit)
                    desc = str(body[field])
                    if len(desc) > 1000:  # Reasonable limit
                        update_data[field] = desc[:1000]
                        print(f"WARNING: Description truncated from {len(desc)} to 1000 characters")
                    else:
                        update_data[field] = desc
                else:
                    # For other fields, convert to string and limit length if needed
                    value = body[field]
                    if field == "merchant" and value and len(str(value)) > 255:
                        update_data[field] = str(value)[:255]
                    else:
                        update_data[field] = value
        
        if not update_data:
            # No fields to update, return current transaction
            return txn_result.data[0]
        
        # Update the transaction (don't include updated_at if column doesn't exist)
        # Note: updated_at should be handled by database trigger if available
        result = supabase.table("transactions").update(update_data).eq("id", txn_id).eq("user_id", user_id).execute()
        
        if not result.data:
            raise HTTPException(status_code=500, detail="Failed to update transaction")
        
        return result.data[0]
        
    except HTTPException:
        raise
    except Exception as e:
        print(f"Error updating transaction {txn_id}: {str(e)}")
        raise HTTPException(status_code=500, detail=f"Internal server error: {str(e)}")


@app.delete("/v1/transactions/{txn_id}")
async def delete_transaction(
    txn_id: str,
    user: dict = Depends(get_current_user),
):
    """Delete a transaction"""
    supabase = get_supabase()
    user_id = user["user_id"]
    
    # Verify ownership
    txn_result = supabase.table("transactions").select("*").eq("id", txn_id).eq("user_id", user_id).execute()
    
    if not txn_result.data:
        raise HTTPException(status_code=404, detail="Transaction not found")
    
    # Delete transaction
    supabase.table("transactions").delete().eq("id", txn_id).execute()
    
    return {"success": True, "message": "Transaction deleted"}


@app.delete("/v1/data/all")
async def delete_all_user_data(
    user: dict = Depends(get_current_user),
):
    """Delete all user data: transactions, statements, and files"""
    supabase = get_supabase()
    user_id = user["user_id"]
    
    try:
        # Get all statements for the user to delete their files
        statements_result = supabase.table("statements").select("storage_path").eq("user_id", user_id).execute()
        
        # Delete files from storage
        storage_bucket = settings.file_bucket
        if statements_result.data:
            for statement in statements_result.data:
                storage_path = statement.get("storage_path")
                if storage_path:
                    try:
                        supabase.storage.from_(storage_bucket).remove([storage_path])
                    except Exception as e:
                        print(f"Warning: Failed to delete file {storage_path}: {str(e)}")
                        # Continue even if file deletion fails
        
        # Delete all transactions (cascade will handle statement_id references)
        supabase.table("transactions").delete().eq("user_id", user_id).execute()
        
        # Delete all statements
        supabase.table("statements").delete().eq("user_id", user_id).execute()
        
        # Optionally reset profile (keep the profile record but clear data)
        # Or delete profile entirely - for now, we'll keep it but could add an option
        
        return {
            "success": True,
            "message": "All data deleted successfully",
            "deleted": {
                "transactions": "all",
                "statements": "all",
                "files": len(statements_result.data) if statements_result.data else 0
            }
        }
        
    except Exception as e:
        print(f"Error deleting user data: {str(e)}")
        raise HTTPException(status_code=500, detail=f"Failed to delete all data: {str(e)}")


@app.get("/v1/categories")
async def get_categories():
    """Get list of available transaction categories with subcategories"""
    categories_map = {
        "Groceries": ["Supermarket", "Food", "Beverages", "Snacks"],
        "Housing": ["Rent", "Mortgage", "Maintenance", "Insurance", "Property Tax"],
        "Utilities": ["Electricity", "Water", "Gas", "Internet", "Phone", "Heating"],
        "Transport": ["Public Transport", "Fuel", "Parking", "Taxi", "Car Maintenance", "Tolls"],
        "Subscriptions": ["Streaming", "Software", "Gym", "Magazines", "News"],
        "Shopping": ["Electronics", "Clothing", "Furniture", "Home & Garden", "Books"],
        "Healthcare": ["Doctor", "Pharmacy", "Dentist", "Hospital", "Insurance"],
        "Entertainment": ["Restaurants", "Movies", "Concerts", "Sports", "Games"],
        "Salary": [],
        "Income": ["Salary", "Freelance", "Investments", "Rental", "Other"],
        "Transfers": ["Between Accounts", "To Family", "To Friends"],
        "Taxes": ["Income Tax", "VAT", "Property Tax", "Other"],
        "Loans": ["Personal Loan", "Credit Card", "Mortgage Payment"],
        "Fees": ["Bank Fees", "ATM Fees", "Service Charges"],
        "Uncategorized": [],
    }
    
    # Return both flat list and hierarchical structure
    flat_categories = sorted(list(categories_map.keys()))
    
    return {
        "categories": flat_categories,
        "subcategories": categories_map,
    }


@app.get("/v1/insights/monthly")
async def get_monthly_insights(
    month: str = Query(..., regex=r"^\d{4}-\d{2}$"),
    user: dict = Depends(get_current_user),
):
    """Get AI-generated monthly insights"""
    supabase = get_supabase()
    user_id = user["user_id"]
    
    # Calculate month range
    year, month_num = month.split("-")
    from_date = f"{year}-{month_num}-01"
    
    # Get last day of month
    if month_num in ["01", "03", "05", "07", "08", "10", "12"]:
        last_day = "31"
    elif month_num in ["04", "06", "09", "11"]:
        last_day = "30"
    else:
        # February
        last_day = "29" if int(year) % 4 == 0 else "28"
    
    to_date = f"{year}-{month_num}-{last_day}"
    
    # Fetch transactions
    txns_result = supabase.table("transactions").select("*").eq("user_id", user_id).gte("txn_date", from_date).lte("txn_date", to_date).execute()
    
    transactions = txns_result.data or []
    
    if not transactions:
        return {
            "month": month,
            "summary": "No transactions found for this month.",
            "highlights": [],
            "savings_opportunities": [],
        }
    
    # Calculate aggregates
    income = sum(tx.get("amount", 0) for tx in transactions if tx.get("amount", 0) > 0)
    expenses = abs(sum(tx.get("amount", 0) for tx in transactions if tx.get("amount", 0) < 0))
    
    # Group by category
    by_category = {}
    for tx in transactions:
        if tx.get("amount", 0) < 0:  # Only expenses
            cat = tx.get("category", "Uncategorized")
            by_category[cat] = by_category.get(cat, 0) + abs(tx.get("amount", 0))
    
    # Generate AI insights if API key available
    if settings.openai_api_key:
        try:
            from openai import OpenAI
            import os
            
            # Create OpenAI client without proxies to avoid version conflicts
            # Remove any proxy-related environment variables temporarily
            proxy_vars = {}
            for key in ['HTTP_PROXY', 'HTTPS_PROXY', 'http_proxy', 'https_proxy']:
                if key in os.environ:
                    proxy_vars[key] = os.environ.pop(key)
            
            try:
                client = OpenAI(api_key=settings.openai_api_key)
            finally:
                # Restore proxy environment variables
                os.environ.update(proxy_vars)
            
            prompt = f"""Given financial data for {month}:
- Income: €{income:.2f}
- Expenses: €{expenses:.2f}
- Top categories: {', '.join(sorted(by_category.items(), key=lambda x: x[1], reverse=True)[:5])}

Create a concise monthly insight with:
1. Summary (under 80 words)
2. 3-5 highlights (one sentence each)
3. 3-5 savings opportunities (actionable, one sentence each)

Return JSON: {{"summary": "...", "highlights": ["..."], "savings_opportunities": ["..."]}}"""
            
            response = client.chat.completions.create(
                model="gpt-4o-mini",
                messages=[
                    {"role": "system", "content": "You are a helpful financial analyst focused on actionable, non-judgmental advice for Finnish users. Be concise. EUR currency."},
                    {"role": "user", "content": prompt}
                ],
                temperature=0.7,
            )
            
            import json
            import re
            result_text = response.choices[0].message.content
            json_match = re.search(r'\{.*\}', result_text, re.DOTALL)
            if json_match:
                insight_data = json.loads(json_match.group(0))
                return {
                    "month": month,
                    "summary": insight_data.get("summary", ""),
                    "highlights": insight_data.get("highlights", []),
                    "savings_opportunities": insight_data.get("savings_opportunities", []),
                }
        except Exception as e:
            error_msg = str(e)
            print(f"AI insight generation failed: {error_msg}")
            import traceback
            print(f"AI insight traceback: {traceback.format_exc()}")
    
    # Fallback: basic insights
    savings_rate = ((income - expenses) / income * 100) if income > 0 else 0
    
    return {
        "month": month,
        "summary": f"In {month}, you earned €{income:.2f} and spent €{expenses:.2f}. Your savings rate was {savings_rate:.1f}%.",
        "highlights": [
            f"Total income: €{income:.2f}",
            f"Total expenses: €{expenses:.2f}",
            f"Savings rate: {savings_rate:.1f}%",
        ],
        "savings_opportunities": [
            "Review subscriptions and cancel unused services",
            "Compare grocery store prices to save on food",
            "Set up automatic savings transfers",
        ],
    }


@app.get("/v1/insights/custom")
async def get_custom_insights(
    from_date: Optional[str] = Query(None),
    to_date: Optional[str] = Query(None),
    category: Optional[str] = Query(None),
    user: dict = Depends(get_current_user),
):
    """Get AI-generated insights based on custom date range and filters"""
    supabase = get_supabase()
    user_id = user["user_id"]
    
    # Build query
    query = supabase.table("transactions").select("*").eq("user_id", user_id)
    
    if from_date:
        query = query.gte("txn_date", from_date)
    if to_date:
        query = query.lte("txn_date", to_date)
    if category:
        query = query.eq("category", category)
    
    txns_result = query.execute()
    transactions = txns_result.data or []
    
    if not transactions:
        period_label = f"{from_date} to {to_date}" if from_date and to_date else "selected period"
        return {
            "period": period_label,
            "summary": f"No transactions found for {period_label}.",
            "highlights": [],
            "savings_opportunities": [],
        }
    
    # Calculate detailed aggregates
    income = sum(tx.get("amount", 0) for tx in transactions if tx.get("amount", 0) > 0)
    expenses = abs(sum(tx.get("amount", 0) for tx in transactions if tx.get("amount", 0) < 0))
    net = income - expenses
    savings_rate = ((income - expenses) / income * 100) if income > 0 else 0
    
    # Group by category with amounts
    by_category = {}
    category_details = {}
    for tx in transactions:
        if tx.get("amount", 0) < 0:  # Only expenses
            cat = tx.get("category", "Uncategorized")
            amount = abs(tx.get("amount", 0))
            by_category[cat] = by_category.get(cat, 0) + amount
            if cat not in category_details:
                category_details[cat] = {"count": 0, "total": 0, "avg": 0}
            category_details[cat]["count"] += 1
            category_details[cat]["total"] += amount
    
    # Calculate averages
    for cat in category_details:
        if category_details[cat]["count"] > 0:
            category_details[cat]["avg"] = category_details[cat]["total"] / category_details[cat]["count"]
    
    # Top categories (sorted by total amount)
    top_categories = sorted(by_category.items(), key=lambda x: x[1], reverse=True)[:10]
    top_categories_str = ", ".join([f"{cat} (€{amt:.2f})" for cat, amt in top_categories[:5]])
    
    # Top merchants
    by_merchant = {}
    for tx in transactions:
        if tx.get("amount", 0) < 0 and tx.get("merchant"):
            merchant = tx.get("merchant")
            by_merchant[merchant] = by_merchant.get(merchant, 0) + abs(tx.get("amount", 0))
    
    top_merchants = sorted(by_merchant.items(), key=lambda x: x[1], reverse=True)[:10]
    top_merchants_str = ", ".join([f"{merchant} (€{amt:.2f})" for merchant, amt in top_merchants[:5]])
    
    # Spending patterns by day of week
    from datetime import datetime as dt
    day_of_week_spending = {}
    for tx in transactions:
        if tx.get("amount", 0) < 0:
            try:
                tx_date = dt.strptime(tx.get("txn_date"), "%Y-%m-%d")
                day_name = tx_date.strftime("%A")
                day_of_week_spending[day_name] = day_of_week_spending.get(day_name, 0) + abs(tx.get("amount", 0))
            except:
                pass
    
    # Most expensive transactions
    expensive_txns = sorted(
        [tx for tx in transactions if tx.get("amount", 0) < 0],
        key=lambda x: abs(x.get("amount", 0)),
        reverse=True
    )[:5]
    expensive_txns_str = "\n".join([
        f"- {tx.get('description', 'Unknown')[:50]}: €{abs(tx.get('amount', 0)):.2f} ({tx.get('category', 'Uncategorized')})"
        for tx in expensive_txns
    ])
    
    # Transaction count and average transaction size
    expense_txns = [tx for tx in transactions if tx.get("amount", 0) < 0]
    avg_expense = sum(abs(tx.get("amount", 0)) for tx in expense_txns) / len(expense_txns) if expense_txns else 0
    
    # Period label
    if from_date and to_date:
        period_label = f"{from_date} to {to_date}"
    elif from_date:
        period_label = f"from {from_date}"
    elif to_date:
        period_label = f"until {to_date}"
    else:
        period_label = "all time"
    
    # Generate AI insights if API key available
    if settings.openai_api_key:
        try:
            from openai import OpenAI
            import os
            
            # Create OpenAI client without proxies
            proxy_vars = {}
            for key in ['HTTP_PROXY', 'HTTPS_PROXY', 'http_proxy', 'https_proxy']:
                if key in os.environ:
                    proxy_vars[key] = os.environ.pop(key)
            
            try:
                client = OpenAI(api_key=settings.openai_api_key)
            finally:
                os.environ.update(proxy_vars)
            
            # Build comprehensive prompt with all the data
            prompt = f"""Analyze the following financial data for the period: {period_label}

FINANCIAL SUMMARY:
- Total Income: €{income:,.2f}
- Total Expenses: €{expenses:,.2f}
- Net: €{net:,.2f}
- Savings Rate: {savings_rate:.1f}%
- Number of Transactions: {len(transactions)}
- Number of Expense Transactions: {len(expense_txns)}
- Average Expense: €{avg_expense:.2f}

TOP SPENDING CATEGORIES:
{chr(10).join([f"- {cat}: €{amt:,.2f} ({category_details[cat]['count']} transactions, avg €{category_details[cat]['avg']:.2f})" for cat, amt in top_categories[:8]])}

TOP MERCHANTS:
{chr(10).join([f"- {merchant}: €{amt:,.2f}" for merchant, amt in top_merchants[:8]]) if top_merchants else "- No merchant data available"}

MOST EXPENSIVE TRANSACTIONS:
{expensive_txns_str if expensive_txns else "- No transactions found"}

SPENDING BY DAY OF WEEK:
{chr(10).join([f"- {day}: €{amt:,.2f}" for day, amt in sorted(day_of_week_spending.items(), key=lambda x: x[1], reverse=True)]) if day_of_week_spending else "- No day pattern data"}

Create a detailed, personalized financial insight with:
1. Summary (100-150 words): Provide a comprehensive overview of spending patterns, highlighting key trends, notable categories, and overall financial health. Be specific about amounts and percentages. Reference actual categories and merchants when relevant.

2. Highlights (5-7 items): Specific, data-driven insights such as:
   - Which category consumed the most of your budget and by how much
   - Spending patterns (e.g., "You spent €X more on [category] than average")
   - Notable merchants or recurring expenses
   - Day-of-week spending patterns if significant
   - Comparison insights if applicable

3. Savings Opportunities (5-7 items): Actionable, specific recommendations based on the actual data:
   - Reference specific high-spending categories with amounts
   - Suggest alternatives for top merchants if applicable
   - Identify subscription or recurring expense patterns
   - Recommend budget adjustments for specific categories
   - Be specific about potential savings amounts where possible

IMPORTANT: 
- Use actual numbers, categories, and merchant names from the data
- Be specific and avoid generic advice
- Reference the period being analyzed
- Focus on actionable insights based on the user's actual spending patterns
- Write in a friendly, non-judgmental tone

Return JSON: {{"summary": "...", "highlights": ["...", "..."], "savings_opportunities": ["...", "..."]}}"""
            
            response = client.chat.completions.create(
                model="gpt-4o-mini",
                messages=[
                    {"role": "system", "content": "You are a helpful financial analyst focused on actionable, data-driven, non-judgmental advice for Finnish users. Always reference specific amounts, categories, and merchants from the provided data. Be specific and avoid generic statements. Use EUR currency."},
                    {"role": "user", "content": prompt}
                ],
                temperature=0.7,
            )
            
            import json
            import re
            result_text = response.choices[0].message.content
            json_match = re.search(r'\{.*\}', result_text, re.DOTALL)
            if json_match:
                insight_data = json.loads(json_match.group(0))
                return {
                    "period": period_label,
                    "summary": insight_data.get("summary", ""),
                    "highlights": insight_data.get("highlights", []),
                    "savings_opportunities": insight_data.get("savings_opportunities", []),
                }
        except Exception as e:
            error_msg = str(e)
            print(f"AI insight generation failed: {error_msg}")
            import traceback
            print(f"AI insight traceback: {traceback.format_exc()}")
    
    # Fallback: detailed insights
    return {
        "period": period_label,
        "summary": f"For {period_label}, you earned €{income:,.2f} and spent €{expenses:,.2f}. Your savings rate was {savings_rate:.1f}%. Top spending categories were {top_categories_str}.",
        "highlights": [
            f"Total income: €{income:,.2f}",
            f"Total expenses: €{expenses:,.2f}",
            f"Savings rate: {savings_rate:.1f}%",
            f"Top category: {top_categories[0][0]} (€{top_categories[0][1]:,.2f})" if top_categories else "No categories",
        ],
        "savings_opportunities": [
            f"Review spending in {top_categories[0][0]} category (€{top_categories[0][1]:,.2f})" if top_categories else "Review your spending patterns",
            "Compare prices across different merchants",
            "Set up automatic savings transfers",
        ],
    }


@app.post("/v1/report")
async def generate_report(
    from_date: str,
    to_date: str,
    user: dict = Depends(get_current_user),
):
    """Generate PDF report (stub - returns download URL)"""
    # TODO: Implement PDF generation using reportlab
    # For MVP, return a placeholder
    return {
        "download_url": f"/reports/{user['user_id']}/{from_date}_{to_date}.pdf",
        "message": "PDF generation not yet implemented. Use transactions endpoint to export data.",
    }


@app.post("/v1/stripe/webhook")
async def stripe_webhook(
    request: Request,
):
    """Handle Stripe webhooks"""
    import stripe
    
    stripe.api_key = settings.stripe_secret_key
    
    try:
        payload = await request.body()
        stripe_signature = request.headers.get("stripe-signature")
        
        if not stripe_signature:
            raise HTTPException(status_code=400, detail="Missing signature")
        
        # Verify webhook signature
        event = stripe.Webhook.construct_event(
            payload,
            stripe_signature,
            settings.stripe_webhook_secret
        )
        
        supabase = get_supabase()
        
        if event["type"] == "checkout.session.completed":
            session = event["data"]["object"]
            user_id = session.get("metadata", {}).get("user_id")
            
            if user_id:
                # Update subscription
                supabase.table("subscriptions").upsert({
                    "user_id": user_id,
                    "stripe_customer_id": session.get("customer"),
                    "stripe_subscription_id": session.get("subscription"),
                    "status": "active",
                }).execute()
        
        elif event["type"] == "invoice.paid":
            invoice = event["data"]["object"]
            customer_id = invoice.get("customer")
            
            # Find subscription by customer
            sub_result = supabase.table("subscriptions").select("*").eq("stripe_customer_id", customer_id).execute()
            
            if sub_result.data:
                sub = sub_result.data[0]
                supabase.table("subscriptions").update({
                    "status": "active",
                    "current_period_end": datetime.fromtimestamp(invoice.get("period_end", 0)).isoformat(),
                }).eq("user_id", sub["user_id"]).execute()
        
        return {"status": "ok"}
        
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Webhook error: {str(e)}")

