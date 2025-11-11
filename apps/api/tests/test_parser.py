"""
Unit tests for parser functions.
"""
import pytest
from app.parser import (
    normalize_amount_fi,
    date_from_ddmm,
    parse_period,
    parse_rows_regex,
)


def test_normalize_amount_fi():
    """Test amount normalization."""
    assert normalize_amount_fi('20,00') == 20.0
    assert normalize_amount_fi('123,45') == 123.45
    assert normalize_amount_fi('1 234,56') == 1234.56
    assert normalize_amount_fi('20,00+') == 20.0
    assert normalize_amount_fi('20,00-') == -20.0
    assert normalize_amount_fi('1 234,56-') == -1234.56


def test_date_from_ddmm():
    """Test date conversion."""
    assert date_from_ddmm('0306', 2023) == '2023-06-03'
    assert date_from_ddmm('1501', 2023) == '2023-01-15'
    assert date_from_ddmm('3112', 2023) == '2023-12-31'

    with pytest.raises(ValueError):
        date_from_ddmm('306', 2023)

    with pytest.raises(ValueError):
        date_from_ddmm('3201', 2023)  # Invalid day


def test_parse_period():
    """Test period parsing."""
    result = parse_period('1.6.2023 - 30.6.2023')
    assert result == {'start': '2023-06-01', 'end': '2023-06-30'}

    result = parse_period('5.1.2023 - 15.1.2023')
    assert result == {'start': '2023-01-05', 'end': '2023-01-15'}

    assert parse_period('invalid') is None


def test_parse_rows_regex():
    """Test regex row parsing."""
    # Example S-Pankki row
    line = '230605390000707561 A 0306 Kavishwa Bhashitha 20,00+'
    transactions = parse_rows_regex(line)

    assert len(transactions) == 1
    tx = transactions[0]
    assert tx['txid'] == '230605390000707561'
    assert tx['ddmm'] == '0306'
    assert tx['name'] == 'Kavishwa Bhashitha'
    assert tx['amount_str'] == '20,00'
    assert tx['sign'] == '+'

