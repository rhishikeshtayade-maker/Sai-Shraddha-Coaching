const BLOCKED_ONBOARDING_ROLES = new Set(["student", "tutor", "parent"]);

/**
 * Mirrors the database-level `create_institute_onboarding` guard:
 * rejects `student`, `tutor`, and `parent` account intents or profile roles,
 * while permitting `pending`, `admin`, or unset intents.
 */
export function canUserCreateInstitute(params: {
  accountIntent?: unknown;
  profileRole?: string | null;
}): { allowed: true } | { allowed: false; reason: string } {
  const intent =
    typeof params.accountIntent === "string"
      ? params.accountIntent.trim().toLowerCase()
      : "";
  if (BLOCKED_ONBOARDING_ROLES.has(intent)) {
    return {
      allowed: false,
      reason:
        "Only pending or admin accounts can create an institute. Please join using an institute-issued enrollment code.",
    };
  }

  const role =
    typeof params.profileRole === "string"
      ? params.profileRole.trim().toLowerCase()
      : "";
  if (BLOCKED_ONBOARDING_ROLES.has(role)) {
    return {
      allowed: false,
      reason:
        "Only pending or admin accounts can create an institute. Please join using an institute-issued enrollment code.",
    };
  }

  return { allowed: true };
}
