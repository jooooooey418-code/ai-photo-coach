export function redactSecrets(text: string, secrets: string[]): string {
  let out = text;
  const unique = [...new Set(secrets.map((secret) => secret.trim()).filter((secret) => secret.length >= 4))];
  for (const secret of unique) {
    out = out.split(secret).join('•••');
  }
  return out
    .replace(/([?&]key=)[^&\s]+/gi, '$1•••')
    .replace(/Bearer\s+[A-Za-z0-9._~+/-]+=*/gi, 'Bearer •••');
}

export function clipError(text: string, max = 160): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  if (flat.length <= max) return flat;
  return `${flat.slice(0, max)}…`;
}
