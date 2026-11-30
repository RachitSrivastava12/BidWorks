"use server";
import { AuthError } from "next-auth";
import { signIn } from "@/auth";

export async function loginAction(
  _prev: { error?: string } | null,
  fd: FormData,
): Promise<{ error?: string }> {
  const callbackUrl = String(fd.get("callbackUrl") ?? "/app");
  const safeCallback = callbackUrl.startsWith("/app") ? callbackUrl : "/app";
  try {
    await signIn("credentials", {
      email: fd.get("email"),
      password: fd.get("password"),
      redirectTo: safeCallback,
    });
    return {};
  } catch (err) {
    if (err instanceof AuthError) {
      return {
        error:
          (err as AuthError & { code?: string }).code === "rate_limited"
            ? "Too many attempts. Try again in 15 minutes."
            : "Invalid email or password.",
      };
    }
    throw err; // redirect
  }
}
