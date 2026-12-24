// Recursive descent. Percent is postfix, exponentiation is right-associative.
export function calculate(source: string) {
  const invalid = (): never => {
    throw Error("Invalid arithmetic");
  };
  if (source.length > 160) invalid();
  const tokens =
    source
      .replaceAll("×", "*")
      .replaceAll("÷", "/")
      .match(/(?:\d+(?:\.\d*)?|\.\d+)|\S/g) ?? [];
  if (!tokens.length || tokens.length > 64) invalid();
  let i = 0,
    depth = 0;
  function take(op: string) {
    if (tokens[i] !== op) return false;
    i++;
    return true;
  }
  function bounded(n: number) {
    if (
      !Number.isFinite(n) ||
      Math.abs(n) > 1e12 ||
      (n !== 0 && Math.abs(n) < 1e-12)
    )
      invalid();
    return n;
  }
  function power(): number {
    if (++depth > 16) invalid();
    let n: number;
    if (take("-")) n = -power();
    else if (take("+")) n = power();
    else {
      if (take("(")) {
        n = sum();
        if (!take(")")) invalid();
      } else {
        const raw = tokens[i++];
        if (
          !raw ||
          !/^\d*\.?\d+$/.test(raw) ||
          raw.replace(/^0+|\./g, "").length > 15
        )
          invalid();
        n = bounded(Number(raw));
      }
      if (take("%")) n = bounded(n / 100);
      if (take("^")) {
        const exp = power();
        if (Math.abs(exp) > 100 || (!n && exp === 0)) invalid();
        const result = n ** exp;
        if (n !== 0 && result === 0) invalid();
        n = bounded(result);
      }
    }
    depth--;
    return n;
  }
  function product() {
    let n = power();
    while (true) {
      if (take("*")) n = bounded(n * power());
      else if (take("/")) n = bounded(n / power());
      else return n;
    }
  }
  function sum() {
    let n = product();
    while (true) {
      if (take("+")) n = bounded(n + product());
      else if (take("-")) n = bounded(n - product());
      else return n;
    }
  }
  const result = sum();
  if (i !== tokens.length) invalid();
  return Number(result.toPrecision(15));
}
