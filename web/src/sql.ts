/**
 * The statement rule, the same one harness/q.py applies to the models: exactly one statement, and it is a
 * SELECT or a WITH. Anything else gets a plain message and does not run. The page and the model harness apply the same statement rule.
 */

/** Removes leading whitespace and comments, as q.py's strip_leading_comments does. */
export function stripLeadingComments(sql: string): string {
  let s = sql.trimStart();
  for (;;) {
    if (s.startsWith('--')) {
      const nl = s.indexOf('\n');
      s = nl < 0 ? '' : s.slice(nl + 1).trimStart();
    } else if (s.startsWith('/*')) {
      const end = s.indexOf('*/');
      s = end < 0 ? '' : s.slice(end + 2).trimStart();
    } else return s;
  }
}

/** True when anything but whitespace and comments follows a statement-ending semicolon. */
export function hasSecondStatement(sql: string): boolean {
  let i = 0;
  let ended = false;
  const n = sql.length;
  while (i < n) {
    const c = sql[i]!;
    const two = sql.slice(i, i + 2);
    if (two === '--') {
      const nl = sql.indexOf('\n', i);
      i = nl < 0 ? n : nl + 1;
      continue;
    }
    if (two === '/*') {
      const end = sql.indexOf('*/', i + 2);
      i = end < 0 ? n : end + 2;
      continue;
    }
    if (c === "'" || c === '"' || c === '`' || c === '[') {
      if (ended) return true;
      const close = c === '[' ? ']' : c;
      i++;
      while (i < n) {
        if (sql[i] === close) {
          if (close !== ']' && sql[i + 1] === close) {
            i += 2;
            continue;
          }
          break;
        }
        i++;
      }
      i++;
      continue;
    }
    if (c === ';') ended = true;
    else if (ended && !/\s/.test(c)) return true;
    i++;
  }
  return false;
}

export type StatementCheck = { ok: true } | { ok: false; message: string };

export function checkStatement(sql: string, messages: { empty: string; only: string }): StatementCheck {
  const body = stripLeadingComments(sql);
  if (body === '') return { ok: false, message: messages.empty };
  if (!/^(select|with)\b/i.test(body)) return { ok: false, message: messages.only };
  if (hasSecondStatement(body)) return { ok: false, message: messages.only };
  return { ok: true };
}
