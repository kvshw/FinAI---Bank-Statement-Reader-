"""
CLI tool for parsing PDFs.
Usage: python -m app.cli parse /path/to.pdf
"""
import sys
import json
import argparse
from pathlib import Path

from app.parser import parse_statement


def parse_pdf_command(pdf_path: str):
    """Parse a PDF file and output JSON."""
    pdf_path_obj = Path(pdf_path)
    if not pdf_path_obj.exists():
        print(f'Error: File not found: {pdf_path}', file=sys.stderr)
        sys.exit(1)

    with open(pdf_path_obj, 'rb') as f:
        pdf_bytes = f.read()

    try:
        result = parse_statement(pdf_bytes)
        print(json.dumps(result, indent=2, ensure_ascii=False))
    except Exception as e:
        print(f'Error parsing PDF: {e}', file=sys.stderr)
        sys.exit(1)


def main():
    parser = argparse.ArgumentParser(description='Bank Statement Parser CLI')
    subparsers = parser.add_subparsers(dest='command', help='Command')

    parse_parser = subparsers.add_parser('parse', help='Parse a PDF statement')
    parse_parser.add_argument('pdf_path', help='Path to PDF file')

    args = parser.parse_args()

    if args.command == 'parse':
        parse_pdf_command(args.pdf_path)
    else:
        parser.print_help()
        sys.exit(1)


if __name__ == '__main__':
    main()

