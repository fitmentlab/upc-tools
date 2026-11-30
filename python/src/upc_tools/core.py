import re
from dataclasses import dataclass
from typing import Optional

SCIENTIFIC = re.compile(r"^[0-9]*\.?[0-9]+[eE][+-]?[0-9]+$")
TEXT_WRAPPER = re.compile(r"^=?[\"']+|[\"']+$")
FORMATS = {8: "EAN-8", 12: "UPC-A", 13: "EAN-13", 14: "GTIN-14"}

PAD_FORMULA = '=TEXT(A2,"000000000000")'
CHECK_DIGIT_FORMULA = (
    "=MOD(10-MOD(SUMPRODUCT(MID(B2,{1,3,5,7,9,11},1)*3)"
    "+SUMPRODUCT(MID(B2,{2,4,6,8,10},1)*1),10),10)=VALUE(RIGHT(B2,1))"
)


@dataclass(frozen=True)
class Verdict:
    kind: str
    format: Optional[str] = None
    code: Optional[str] = None
    expected: Optional[str] = None
    length: Optional[int] = None
    with_check_digit: Optional[str] = None


@dataclass(frozen=True)
class Conversion:
    upc: Optional[str]
    text: str


def check_digit(body: str) -> int:
    total = 0
    for i, digit in enumerate(body):
        total += int(digit) * (3 if (len(body) - i) % 2 == 1 else 1)
    return (10 - total % 10) % 10


def with_check_digit(body: str) -> str:
    return body + str(check_digit(body))


def _has_valid_check_digit(digits: str) -> bool:
    return check_digit(digits[:-1]) == int(digits[-1])


def _is_repeated(digits: str) -> bool:
    return len(set(digits)) == 1


def expand_upc_e(code: str) -> str:
    body = code[1:7]
    last = body[5]
    if last in "012":
        expanded = body[0:2] + last + "0000" + body[2:5]
    elif last == "3":
        expanded = body[0:3] + "00000" + body[3:5]
    elif last == "4":
        expanded = body[0:4] + "00000" + body[4]
    else:
        expanded = body[0:5] + "0000" + last
    return code[0] + expanded + code[7]


def _format_name(length: int) -> str:
    return FORMATS.get(length, f"{length}-digit code")


def analyze(raw) -> Verdict:
    value = TEXT_WRAPPER.sub("", str(raw).strip())
    if value == "":
        return Verdict("empty")
    if SCIENTIFIC.match(value):
        return Verdict("scientific")
    digits = re.sub(r"[ -]", "", re.sub(r"\.0+$", "", value))
    if not re.fullmatch(r"[0-9]+", digits):
        return Verdict("not-digits")
    if len(digits) in (10, 11):
        restored = digits.zfill(12)
        if not _is_repeated(restored) and _has_valid_check_digit(restored):
            return Verdict("restored", code=restored)
        return Verdict(
            "bad-length",
            length=len(digits),
            with_check_digit=with_check_digit(digits) if len(digits) == 11 else None,
        )
    if len(digits) not in (8, 12, 13, 14):
        return Verdict("bad-length", length=len(digits))
    if _is_repeated(digits):
        return Verdict("repeated")
    if _has_valid_check_digit(digits):
        return Verdict("valid", format=_format_name(len(digits)), code=digits)
    if len(digits) == 8 and digits[0] in "01" and _has_valid_check_digit(expand_upc_e(digits)):
        return Verdict("valid", format="UPC-E", code=digits)
    return Verdict(
        "bad-check",
        format=_format_name(len(digits)),
        expected=with_check_digit(digits[:-1]),
    )


def describe(verdict: Verdict) -> str:
    kind = verdict.kind
    if kind == "empty":
        return "Empty"
    if kind == "scientific":
        return "Scientific notation: Excel has already lost digits, take the code from the original source"
    if kind == "not-digits":
        return "Contains characters other than digits"
    if kind == "repeated":
        return "Not a real code: all digits are the same"
    if kind == "bad-length":
        if verdict.with_check_digit:
            return (
                "11 digits: not a UPC with lost zeros. If the check digit is missing, "
                f"the full code is {verdict.with_check_digit}"
            )
        return (
            f"{verdict.length} digits: a UPC has 12, an EAN 13, a GTIN-14 14 "
            "and an EAN-8 or UPC-E 8"
        )
    if kind == "bad-check":
        return (
            f"Wrong check digit for a {verdict.format}. "
            f"With the right check digit it would be {verdict.expected}"
        )
    if kind == "restored":
        return f"Leading zeros were lost. The full UPC is {verdict.code}"
    return f"Valid {verdict.format}"


def to_upc(raw) -> Conversion:
    verdict = analyze(raw)
    if verdict.kind != "valid":
        return Conversion(None, describe(verdict))
    code = verdict.code
    if verdict.format == "UPC-E":
        return Conversion(expand_upc_e(code), "UPC-E, the short form of this UPC-A")
    if len(code) == 8:
        return Conversion(None, "EAN-8: a short code that has no UPC-A form")
    if len(code) == 12:
        return Conversion(code, "Already a UPC-A")
    if len(code) == 13:
        if code[0] == "0":
            return Conversion(code[1:], "EAN-13 that starts with 0: the same code as this UPC-A")
        return Conversion(None, "EAN-13 that does not start with 0: it has no UPC-A form")
    if code.startswith("00"):
        return Conversion(code[2:], "GTIN-14 that starts with 00: the same code as this UPC-A")
    if code[0] == "0":
        return Conversion(None, "GTIN-14 of an EAN-13 code that does not start with 0: it has no UPC-A form")
    if code[0] == "9":
        return Conversion(None, "GTIN-14 that starts with 9 marks a variable measure item: it has no UPC-A form")
    if code[1] == "0":
        return Conversion(
            None,
            "GTIN-14 of a case or pack, not of a single item. If it was built from the item code, "
            f"the item UPC is {with_check_digit(code[2:13])}. Confirm with the supplier",
        )
    return Conversion(None, "GTIN-14 of a case or pack whose item code is not a UPC-A")
