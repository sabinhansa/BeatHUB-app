import { submitDemoSignup } from "@/lib/safety-api";

export type SignupProblem = { field: "name" | "email" | null; text: string };

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export function checkSignup(name: string, email: string): SignupProblem | null {
  if (!name) return { field: "name", text: "What should we call you?" };
  if (!EMAIL.test(email))
    return { field: "email", text: "We need an email that works." };
  return null;
}

/** Stores one person's details and says what went wrong, if anything did. */
export async function sendSignup(
  name: string,
  email: string,
  link: string,
): Promise<SignupProblem | null> {
  try {
    await submitDemoSignup(name, email, link);
    return null;
  } catch (cause) {
    const code = cause instanceof Error ? cause.message : "";
    if (code === "invalid_signup")
      return { field: "email", text: "Something in there doesn’t look right." };
    if (code === "slow_down")
      return {
        field: null,
        text: "Too many people at once. Try again later.",
      };
    return { field: null, text: "That didn’t send. Try again in a moment." };
  }
}
