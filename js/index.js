const SCIENTIFIC = /^[0-9]*\.?[0-9]+[eE][+-]?[0-9]+$/;
const TEXT_WRAPPER = /^=?["']+|["']+$/g;
function checkDigit(body) {
  let sum = 0;
  for (let i = 0; i < body.length; i++) {
    sum += Number(body[i]) * ((body.length - i) % 2 === 1 ? 3 : 1);
  }
  return (10 - sum % 10) % 10;
}
function withCheckDigit(body) {
  return body + checkDigit(body);
}
function hasValidCheckDigit(digits) {
  return checkDigit(digits.slice(0, -1)) === Number(digits[digits.length - 1]);
}
function isRepeated(digits) {
  return new Set(digits).size === 1;
}
function expandUpcE(code) {
  const body = code.slice(1, 7);
  const last = body[5];
  let expanded;
  if (last === "0" || last === "1" || last === "2") {
    expanded = body.slice(0, 2) + last + "0000" + body.slice(2, 5);
  } else if (last === "3") {
    expanded = body.slice(0, 3) + "00000" + body.slice(3, 5);
  } else if (last === "4") {
    expanded = body.slice(0, 4) + "00000" + body[4];
  } else {
    expanded = body.slice(0, 5) + "0000" + last;
  }
  return code[0] + expanded + code[7];
}
function formatName(length) {
  return { 8: "EAN-8", 12: "UPC-A", 13: "EAN-13", 14: "GTIN-14" }[length] ?? `${length}-digit code`;
}
function analyze(raw) {
  const value = String(raw).trim().replace(TEXT_WRAPPER, "");
  if (value === "") {
    return { kind: "empty" };
  }
  if (SCIENTIFIC.test(value)) {
    return { kind: "scientific" };
  }
  const digits = value.replace(/\.0+$/, "").replace(/[ -]/g, "");
  if (!/^[0-9]+$/.test(digits)) {
    return { kind: "not-digits" };
  }
  if (digits.length === 10 || digits.length === 11) {
    const restored = digits.padStart(12, "0");
    if (!isRepeated(restored) && hasValidCheckDigit(restored)) {
      return { kind: "restored", code: restored };
    }
    return {
      kind: "bad-length",
      length: digits.length,
      withCheckDigit: digits.length === 11 ? withCheckDigit(digits) : void 0
    };
  }
  if (![8, 12, 13, 14].includes(digits.length)) {
    return { kind: "bad-length", length: digits.length };
  }
  if (isRepeated(digits)) {
    return { kind: "repeated" };
  }
  if (hasValidCheckDigit(digits)) {
    return { kind: "valid", format: formatName(digits.length), code: digits };
  }
  if (digits.length === 8 && (digits[0] === "0" || digits[0] === "1") && hasValidCheckDigit(expandUpcE(digits))) {
    return { kind: "valid", format: "UPC-E", code: digits };
  }
  return { kind: "bad-check", format: formatName(digits.length), expected: withCheckDigit(digits.slice(0, -1)) };
}
function describe(verdict) {
  switch (verdict.kind) {
    case "empty":
      return "Empty";
    case "scientific":
      return "Scientific notation: Excel has already lost digits, take the code from the original source";
    case "not-digits":
      return "Contains characters other than digits";
    case "repeated":
      return "Not a real code: all digits are the same";
    case "bad-length":
      return verdict.withCheckDigit ? `11 digits: not a UPC with lost zeros. If the check digit is missing, the full code is ${verdict.withCheckDigit}` : `${verdict.length} digits: a UPC has 12, an EAN 13, a GTIN-14 14 and an EAN-8 or UPC-E 8`;
    case "bad-check":
      return `Wrong check digit for a ${verdict.format}. With the right check digit it would be ${verdict.expected}`;
    case "restored":
      return `Leading zeros were lost. The full UPC is ${verdict.code}`;
    case "valid":
      return `Valid ${verdict.format}`;
  }
}
const PAD_FORMULA = '=TEXT(A2,"000000000000")';
const CHECK_DIGIT_FORMULA = "=MOD(10-MOD(SUMPRODUCT(MID(B2,{1,3,5,7,9,11},1)*3)+SUMPRODUCT(MID(B2,{2,4,6,8,10},1)*1),10),10)=VALUE(RIGHT(B2,1))";
function toUpc(raw) {
  const verdict = analyze(raw);
  if (verdict.kind !== "valid") {
    return { upc: null, text: describe(verdict) };
  }
  const code = verdict.code;
  if (verdict.format === "UPC-E") {
    return { upc: expandUpcE(code), text: "UPC-E, the short form of this UPC-A" };
  }
  if (code.length === 8) {
    return { upc: null, text: "EAN-8: a short code that has no UPC-A form" };
  }
  if (code.length === 12) {
    return { upc: code, text: "Already a UPC-A" };
  }
  if (code.length === 13) {
    return code[0] === "0" ? { upc: code.slice(1), text: "EAN-13 that starts with 0: the same code as this UPC-A" } : { upc: null, text: "EAN-13 that does not start with 0: it has no UPC-A form" };
  }
  if (code.startsWith("00")) {
    return { upc: code.slice(2), text: "GTIN-14 that starts with 00: the same code as this UPC-A" };
  }
  if (code[0] === "0") {
    return { upc: null, text: "GTIN-14 of an EAN-13 code that does not start with 0: it has no UPC-A form" };
  }
  if (code[0] === "9") {
    return { upc: null, text: "GTIN-14 that starts with 9 marks a variable measure item: it has no UPC-A form" };
  }
  if (code[1] === "0") {
    return {
      upc: null,
      text: `GTIN-14 of a case or pack, not of a single item. If it was built from the item code, the item UPC is ${withCheckDigit(code.slice(2, 13))}. Confirm with the supplier`
    };
  }
  return { upc: null, text: "GTIN-14 of a case or pack whose item code is not a UPC-A" };
}
export {
  CHECK_DIGIT_FORMULA,
  PAD_FORMULA,
  analyze,
  checkDigit,
  describe,
  expandUpcE,
  toUpc,
  withCheckDigit
};
