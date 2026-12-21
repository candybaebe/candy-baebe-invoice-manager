"use client";
import { useActionState } from "react";
import { useSearchParams } from "next/navigation";
import { signIn, type LoginState } from "@/app/auth/actions";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, Input } from "@/components/ui/form";

export function LoginForm() {
  const params = useSearchParams();
  const [state, action, pending] = useActionState<LoginState, FormData>(signIn, undefined);
  const notAuthorised = params.get("error") === "not_authorised";

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="next" value={params.get("next") ?? ""} />
      {state?.error ? (
        <FormMessage kind="error">{state.error}</FormMessage>
      ) : notAuthorised ? (
        <FormMessage kind="error">This account has not been given access to Candy_baebe yet.</FormMessage>
      ) : null}
      <Field label="Email" htmlFor="email" required>
        <Input id="email" name="email" type="email" autoComplete="email" required defaultValue={state?.email} />
      </Field>
      <Field label="Password" htmlFor="password" required>
        <Input id="password" name="password" type="password" autoComplete="current-password" required />
      </Field>
      <Button type="submit" className="w-full" loading={pending}>
        Sign in
      </Button>
    </form>
  );
}
