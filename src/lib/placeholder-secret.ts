/**
 * True for the example secrets this public repository used to ship in
 * `.env.example` and the README. Everybody can read them, so they count as not
 * configured. Checked where a secret is used, not in `env.ts`: a schema failure
 * would also take the public redirects down.
 */
export const isPlaceholderSecret = (value: string) =>
  value.startsWith("replace-with")
