export type Verdict =
  | { kind: 'empty' }
  | { kind: 'scientific' }
  | { kind: 'not-digits' }
  | { kind: 'repeated' }
  | { kind: 'bad-length'; length: number; withCheckDigit?: string }
  | { kind: 'bad-check'; format: string; expected: string }
  | { kind: 'restored'; code: string }
  | { kind: 'valid'; format: string; code: string }

export type Conversion = { upc: string | null; text: string }

export declare const PAD_FORMULA: string
export declare const CHECK_DIGIT_FORMULA: string

export declare function checkDigit(body: string): number
export declare function withCheckDigit(body: string): string
export declare function expandUpcE(code: string): string
export declare function analyze(raw: string | number): Verdict
export declare function describe(verdict: Verdict): string
export declare function toUpc(raw: string | number): Conversion
