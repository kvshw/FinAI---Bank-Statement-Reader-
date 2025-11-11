from fastapi import FastAPI, UploadFile, File, HTTPException, Query, Form
from fastapi.responses import FileResponse, JSONResponse
from fastapi.middleware.cors import CORSMiddleware
import os
from typing import Optional

from app.parser import parse_statement, render_page_to_png

app = FastAPI(title='Bank Statement Parser API', version='0.1.0')

# CORS middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=['*'],  # In production, restrict to your frontend domain
    allow_credentials=True,
    allow_methods=['*'],
    allow_headers=['*'],
)


@app.get('/')
async def root():
    return {'message': 'Bank Statement Parser API', 'version': '0.1.0'}


@app.post('/parse/statement')
async def parse_statement_endpoint(
    file: UploadFile = File(...),
    bank: str = Form('S-Pankki'),
):
    """
    Parse a PDF bank statement.
    Returns period and transactions array.
    """
    if not file.filename or not file.filename.lower().endswith('.pdf'):
        raise HTTPException(status_code=400, detail='File must be a PDF')

    try:
        # Read PDF bytes
        pdf_bytes = await file.read()

        # Parse statement with bank-specific logic
        result = parse_statement(pdf_bytes, bank=bank)

        return JSONResponse(content=result)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f'Parsing failed: {str(e)}')


@app.get('/page-image')
async def get_page_image(
    pdf_path: str = Query(..., description='Path to PDF file'),
    page: int = Query(..., ge=0, description='Page number (0-indexed)'),
):
    """
    Render a PDF page to PNG.
    """
    if not os.path.exists(pdf_path):
        raise HTTPException(status_code=404, detail='PDF file not found')

    try:
        png_path = render_page_to_png(pdf_path, page)
        if not os.path.exists(png_path):
            raise HTTPException(status_code=500, detail='Failed to render page')

        return FileResponse(
            png_path,
            media_type='image/png',
            filename=f'page_{page}.png',
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f'Rendering failed: {str(e)}')


@app.get('/health')
async def health():
    return {'status': 'ok'}

