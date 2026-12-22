// The email {{placeholders}}, filled in for previews. Same rules as EmailPlaceholders in the API: only known
// names are replaced, nothing is executed, and the server fills the real values again when the email is queued.

const PATTERN = /\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g

export function renderPlaceholders(text: string, values: Record<string, string>): string {
  return text.replace(PATTERN, (match, key: string) => (key in values ? values[key] : match))
}

/** A subject line: filled in and kept on one line, as the server sends it. */
export function renderSubject(text: string, values: Record<string, string>): string {
  return renderPlaceholders(text, values).replace(/[\r\n\t]+/g, ' ').trim()
}

/** Placeholder names used in the text that are not supported. */
export function unknownPlaceholders(text: string, known: string[]): string[] {
  const names = [...text.matchAll(PATTERN)].map((match) => match[1])
  return [...new Set(names.filter((name) => !known.includes(name)))]
}

/** Insert a placeholder at the cursor of a text field, returning the new text and where the cursor goes. */
export function insertAt(text: string, start: number, end: number, key: string): { text: string; cursor: number } {
  const token = `{{${key}}}`
  return { text: text.slice(0, start) + token + text.slice(end), cursor: start + token.length }
}
