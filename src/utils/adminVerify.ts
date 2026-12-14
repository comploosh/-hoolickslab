/**
 * Constant-time UTF-8 password verification against configured server secret.
 * Never accepts empty strings or unconfigured placeholder values.
 */
export function verifyAdminPassword(candidate: unknown, expected: unknown): boolean {
  if (typeof candidate !== 'string' || typeof expected !== 'string') {
    return false;
  }
  if (
    !expected ||
    expected === 'MY_ADMIN_PASSWORD' ||
    expected === 'MY_ADMIN_PASSWORD_2' ||
    !candidate
  ) {
    return false;
  }

  const encoder = new TextEncoder();
  const candidateBytes = encoder.encode(candidate);
  const expectedBytes = encoder.encode(expected);
  const maxLen = Math.max(candidateBytes.length, expectedBytes.length);

  let diff = candidateBytes.length ^ expectedBytes.length;
  for (let i = 0; i < maxLen; i++) {
    diff |= (candidateBytes[i] ?? 0) ^ (expectedBytes[i] ?? 0);
  }
  return diff === 0;
}

/**
 * Verifies two independent admin passwords in constant time without short-circuiting.
 */
export function verifyTwoAdminPasswords(
  candidate1: unknown,
  candidate2: unknown,
  expected1: unknown,
  expected2: unknown
): boolean {
  const ok1 = verifyAdminPassword(candidate1, expected1);
  const ok2 = verifyAdminPassword(candidate2, expected2);
  return ok1 && ok2;
}
