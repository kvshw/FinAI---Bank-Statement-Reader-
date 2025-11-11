# Donut Fine-Tuning Guide

This document outlines how to use the ground truth data collected from user corrections to fine-tune Donut or LayoutLMv3 models for improved S-Pankki statement parsing.

## Overview

The system stores ground truth corrections in the `ground_truth_pages` table:
- `page_image_path`: PNG image of the page (1200px)
- `target_json`: Curated JSON structure for that page
- `statement_id`: Links back to the original statement

## Dataset Preparation

### 1. Export Ground Truth Data

```sql
-- Export all ground truth pages with their images
SELECT 
  gt.id,
  gt.statement_id,
  gt.page_num,
  gt.page_image_path,
  gt.target_json,
  s.file_name
FROM ground_truth_pages gt
JOIN statements s ON gt.statement_id = s.id
WHERE gt.target_json IS NOT NULL
ORDER BY gt.created_at;
```

### 2. Dataset Structure

Create a dataset folder:

```
dataset/
├── train/
│   ├── image_001.png
│   ├── image_001.json
│   ├── image_002.png
│   ├── image_002.json
│   └── ...
├── val/
│   └── ...
└── test/
    └── ...
```

Each JSON file should follow Donut format:

```json
{
  "gt_parse": {
    "period": {
      "start": "2023-06-01",
      "end": "2023-06-30"
    },
    "transactions": [
      {
        "txid": "230605390000707561",
        "date": "2023-06-03",
        "name": "Kavishwa Bhashitha",
        "amount_eur": 20.00,
        "currency": "EUR"
      }
    ]
  }
}
```

### 3. Export Script

Create `scripts/export-ground-truth.py`:

```python
"""
Export ground truth pages to dataset format.
"""
import json
import shutil
from pathlib import Path
from supabase import create_client

SUPABASE_URL = os.getenv('NEXT_PUBLIC_SUPABASE_URL')
SUPABASE_KEY = os.getenv('SUPABASE_SERVICE_ROLE_KEY')
OUTPUT_DIR = Path('dataset')

def export_ground_truth():
    supabase = create_client(SUPABASE_URL, SUPABASE_KEY)
    
    # Fetch all ground truth pages
    response = supabase.table('ground_truth_pages').select('*').execute()
    
    # Split into train/val/test (80/10/10)
    pages = response.data
    n = len(pages)
    train_end = int(n * 0.8)
    val_end = int(n * 0.9)
    
    train = pages[:train_end]
    val = pages[train_end:val_end]
    test = pages[val_end:]
    
    # Export each split
    for split, data in [('train', train), ('val', val), ('test', test)]:
        split_dir = OUTPUT_DIR / split
        split_dir.mkdir(parents=True, exist_ok=True)
        
        for idx, page in enumerate(data):
            # Copy image
            img_src = Path(page['page_image_path'])
            img_dst = split_dir / f'image_{idx:03d}.png'
            if img_src.exists():
                shutil.copy(img_src, img_dst)
            
            # Save JSON
            json_dst = split_dir / f'image_{idx:03d}.json'
            with open(json_dst, 'w') as f:
                json.dump(page['target_json'], f, indent=2)
    
    print(f'Exported {len(train)} train, {len(val)} val, {len(test)} test samples')

if __name__ == '__main__':
    export_ground_truth()
```

## Training Setup

### Option 1: Donut Fine-Tuning

1. Install dependencies:

```bash
pip install transformers torch datasets
```

2. Training script (`scripts/train-donut.py`):

```python
"""
Fine-tune Donut on S-Pankki statements.
"""
from transformers import DonutProcessor, VisionEncoderDecoderModel
from datasets import load_dataset
import torch

# Load model
processor = DonutProcessor.from_pretrained("naver-clova-ix/donut-base")
model = VisionEncoderDecoderModel.from_pretrained("naver-clova-ix/donut-base")

# Load dataset
dataset = load_dataset("imagefolder", data_dir="dataset")

# Fine-tune (simplified example)
# See HuggingFace docs for full training loop
```

### Option 2: LayoutLMv3

1. Install dependencies:

```bash
pip install transformers torch datasets
```

2. Training script (`scripts/train-layoutlm.py`):

```python
"""
Fine-tune LayoutLMv3 on S-Pankki statements.
"""
from transformers import LayoutLMv3Processor, LayoutLMv3ForTokenClassification
import torch

# Load model
processor = LayoutLMv3Processor.from_pretrained("microsoft/layoutlmv3-base")
model = LayoutLMv3ForTokenClassification.from_pretrained(
    "microsoft/layoutlmv3-base",
    num_labels=5  # Adjust based on your label scheme
)

# Fine-tune (simplified example)
```

## Integration

After training, update the parser:

1. Save model to `apps/api/models/`
2. Update `apps/api/app/parser.py`:

```python
from transformers import pipeline

# Load fine-tuned model
parser_pipeline = pipeline(
    "document-question-answering",
    model="./models/s-pankki-donut",
    device=0 if torch.cuda.is_available() else -1
)

def parse_statement_with_model(pdf_bytes: bytes) -> dict:
    # Convert PDF to image
    # Run through model
    # Post-process results
    pass
```

3. Add fallback chain:
   - Try fine-tuned model first
   - Fall back to pdfplumber
   - Fall back to regex

## Monitoring

Track model performance:

- Compare extraction accuracy before/after
- Monitor confidence scores
- Collect failure cases for retraining

## Next Steps

1. Collect at least 100-200 ground truth pages
2. Run export script
3. Fine-tune model
4. Evaluate on test set
5. Deploy and A/B test against current parser

