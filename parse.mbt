// Parsing: turn the many ways a number is written into a PhoneNumber.
//
// Three shapes are accepted, in this order of certainty:
//   * E.164 / international — a leading `+` and the calling code, e.g. `+81 90-1234-5678`
//   * international prefix — a region's dial-out prefix then the calling code,
//     e.g. `011 44 20 7946 0958` from inside the NANP
//   * national — a number as dialled inside one region, e.g. `090-1234-5678` in Japan
//
// The last two need a region hint; only the first is self-describing.

///|
/// Split a trailing extension off a written number.
///
/// Recognises the RFC 3966 `;ext=` form and the common `x123`, `X123`, `#123`
/// and `ext. 123` suffixes. Returns the number part and the extension's digits
/// (empty when there was none). The marker must be followed by digits, so an
/// `x` inside ordinary text is not mistaken for an extension.
fn split_extension(input : String) -> (String, String) {
  let s = trim(input)
  let lower = StringBuilder()
  for c in s {
    lower.write_char(lower_ascii(c))
  }
  match index_of_sub(lower.to_string(), ";ext=") {
    Some(i) => {
      let digits = match canonical_extension(drop(s, i + 5).unwrap()) {
        Some(v) => v
        None => return ("", "")
      }
      return (trim(slice(chars_of(s), 0, i)), digits)
    }
    None => ()
  }
  let cs = chars_of(s)
  let n = cs.length()
  let mut e = n
  while e > 0 && is_digit(cs[e - 1]) {
    e = e - 1
  }
  // No trailing digits, or the whole string is digits: no extension.
  if e == n || e == 0 {
    return (trim(s), "")
  }
  let mut marker_end = e
  while marker_end > 0 && cs[marker_end - 1] == ' ' {
    marker_end = marker_end - 1
  }
  if marker_end > 0 &&
    (
      cs[marker_end - 1] == 'x' ||
      cs[marker_end - 1] == 'X' ||
      cs[marker_end - 1] == '#'
    ) {
    return (trim(slice(cs, 0, marker_end - 1)), slice(cs, e, n - e))
  }
  // Published extension display markers, optionally followed by punctuation.
  let mut m = e
  while m > 0 && (cs[m - 1] == '.' || cs[m - 1] == ':' || cs[m - 1] == ' ') {
    m = m - 1
  }
  for marker in ["ext", "anexo", "int"] {
    if m >= marker.length() &&
      starts_with_ci(slice(cs, m - marker.length(), marker.length()), marker) {
      return (trim(slice(cs, 0, m - marker.length())), slice(cs, e, n - e))
    }
  }
  (trim(s), "")
}

///|
/// International input commonly includes a redundant national trunk prefix.
/// Normalize only when the original is invalid and the candidate is valid;
/// significant zeros (Italy) and valid NSNs are never discarded.
fn normalize_international_nsn(cc : Int32, nsn : String) -> String {
  if is_valid(PhoneNumber::new(cc, nsn)) {
    return nsn
  }
  match region_by_calling_code(cc) {
    Some(code) =>
      match find_region(code) {
        Some(r) => {
          let candidate = strip_national_prefix(r, nsn)
          if candidate != nsn && is_valid(PhoneNumber::new(cc, candidate)) {
            candidate
          } else {
            nsn
          }
        }
        None => nsn
      }
    None => nsn
  }
}

///|
/// Find an assigned calling code at the head of ASCII digits. A calling code
/// has one to three digits and its first digit is non-zero.
fn country_code_prefix(digits : String) -> Int32? {
  if starts_with(digits, "0") {
    return None
  }
  let mut n = 3
  while n >= 1 {
    match take(digits, n) {
      Some(head) =>
        match int_of_digits(head) {
          Some(cc) => if region_exists_at_code(cc) { return Some(cc) }
          None => ()
        }
      None => ()
    }
    n = n - 1
  }
  None
}

///|
/// Split already canonical global digits without normalizing the subscriber.
fn split_global_digits(digits : String) -> (Int32, String)? {
  let cc = match country_code_prefix(digits) {
    None => return None
    Some(v) => v
  }
  match drop(digits, cc.to_string().length()) {
    Some(nsn) if nsn != "" => Some((cc, nsn))
    _ => None
  }
}

///|
/// True when some region uses this calling code.
fn region_exists_at_code(cc : Int32) -> Bool {
  region_by_calling_code(cc) is Some(_) || find_non_geo(cc) is Some(_)
}

///|
/// Apply the plan's prefix pattern and capture replacement. A viable original
/// number is never replaced by a nonviable candidate; too-short candidates are
/// also retained in their original form, as in the reference parser.
fn strip_national_prefix(r : Region, digits : String) -> String {
  let pattern = if r.prefix_parsing == "" {
    r.national_prefix
  } else {
    r.prefix_parsing
  }
  if pattern == "" {
    return digits
  }
  let matched = match
    match_national_prefix(pattern, digits, cached=Some(r.prefix_rule)) {
    None => return digits
    Some(v) => v
  }
  let last = matched.captures.length() - 1
  let candidate = if r.prefix_transform != "" &&
    last > 0 &&
    matched.captures[last] is Some(_) {
    replace_prefix(r.prefix_transform, matched, digits)
  } else {
    drop(digits, matched.end).unwrap()
  }
  if candidate == "" {
    return digits
  }
  if region_general_matches(r, digits) && !region_general_matches(r, candidate) {
    return digits
  }
  let mut min_length = 1000
  for t in r.types {
    for n in t.national {
      if n < min_length {
        min_length = n
      }
    }
  }
  if candidate.length() < min_length {
    return digits
  }
  candidate
}

///|
/// Resolve a domestic subscriber within its calling plan. A complete valid
/// NSN takes precedence over changes meant for an incomplete local spelling.
fn domestic_nsn(region : Region, digits : String) -> String {
  let cc = region.calling_code
  if is_valid(PhoneNumber::new(cc, digits)) {
    return digits
  }
  let calling_code = cc.to_string()
  if starts_with(digits, calling_code) {
    let rest = drop(digits, calling_code.length()).unwrap()
    let candidate = strip_national_prefix(region, rest)
    if is_valid(PhoneNumber::new(cc, candidate)) {
      return candidate
    }
  }
  let candidate = strip_national_prefix(region, digits)
  if candidate != digits && is_valid(PhoneNumber::new(cc, candidate)) {
    return candidate
  }
  // A hint may refer to a territory that shares its plan. A shorter local
  // number can use territory rules. A full number can use the primary trunk
  // rule when the territory's own length guard rejects it.
  if region_by_calling_code(cc) is Some(code) &&
    code != region.code &&
    find_region(code) is Some(primary) {
    let shared = strip_national_prefix(primary, digits)
    if shared != digits &&
      shared != candidate &&
      is_valid(PhoneNumber::new(cc, shared)) {
      return shared
    }
  }
  candidate
}

///|
fn parse_global_digits(digits : String, extension : String) -> PhoneNumber? {
  guard split_global_digits(digits) is Some((cc, nsn)) else { return None }
  Some({
    country_code: cc,
    national_number: normalize_international_nsn(cc, nsn),
    extension,
  })
}

///|
fn international_dialout(
  region : Region,
  digits : String,
  extension : String,
) -> PhoneNumber? {
  if region.idd_pattern == "" {
    return None
  }
  match
    match_national_prefix(
      region.idd_pattern,
      digits,
      cached=Some(region.idd_rule),
    ) {
    Some(prefix) if prefix.end > 0 =>
      parse_global_digits(drop(digits, prefix.end).unwrap(), extension)
    _ => None
  }
}

///|
/// Parse a number written in any of the accepted shapes.
///
/// `default_region` is the ISO 3166-1 alpha-2 code the number should be read in
/// when it does not carry a `+` or an international prefix. Pass `""` to accept
/// only self-describing numbers. Returns None when the input cannot be read.
/// Raw input is limited to 250 UTF-16 code units, before trimming, matching
/// the original reference parser's input limit.
pub fn parse(input : String, default_region : String) -> PhoneNumber? {
  if input.length() > 250 {
    return None
  }
  let (main, ext) = split_extension(input)
  let cs = chars_of(trim(main))
  if cs.length() == 0 {
    return None
  }
  let international = cs[0] == '+'
  let start = if international { 1 } else { 0 }
  let body_text = slice(cs, start, cs.length() - start)
  if !digits_and_separators(body_text) {
    return None
  }
  let body = digits_of(body_text)
  if body == "" {
    return None
  }
  if international {
    return parse_global_digits(body, ext)
  }
  guard find_region(default_region) is Some(region) else { return None }
  let dialout = international_dialout(region, body, ext)
  if dialout is Some(number) && is_valid(number) {
    return dialout
  }
  let domestic : PhoneNumber = {
    country_code: region.calling_code,
    national_number: domestic_nsn(region, body),
    extension: ext,
  }
  // Some published national service ranges start with an international
  // dial-out prefix. Never replace a valid one with an invalid destination.
  match dialout {
    Some(_) if !is_valid(domestic) => dialout
    _ => Some(domestic)
  }
}

///|
/// Parse a self-describing number: one that starts with `+`. The region hint is
/// empty, so anything else returns None.
pub fn parse_e164(input : String) -> PhoneNumber? {
  parse(input, "")
}

///|
/// Parse a number that is written the way it is dialled inside `region`.
pub fn parse_national(input : String, region : String) -> PhoneNumber? {
  parse(input, region)
}
