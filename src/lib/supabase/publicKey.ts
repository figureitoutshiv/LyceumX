function jwtRole(key: string): string | undefined {
  try {
    const payload = key.split(".")[1];
    if (!payload) return undefined;
    const decoded: unknown = JSON.parse(
      atob(payload.replace(/-/g, "+").replace(/_/g, "/")),
    );
    if (
      decoded &&
      typeof decoded === "object" &&
      "role" in decoded &&
      typeof decoded.role === "string"
    ) {
      return decoded.role;
    }
  } catch {
    return undefined;
  }
}

export function isPublicSupabaseKey(key: string): boolean {
  return key.startsWith("sb_publishable_") || jwtRole(key) === "anon";
}

export function isPrivilegedSupabaseKey(key: string): boolean {
  return key.startsWith("sb_secret_") || jwtRole(key) === "service_role";
}
