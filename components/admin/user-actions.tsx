"use client";

import { useActionState, useId, useRef, useState, useTransition } from "react";
import { deleteUser, removeUserPassword, setUserPassword, updateUserRole, type PasswordState } from "@/app/actions/users";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Trash2 } from "lucide-react";

interface UserActionsProps {
  userId: string;
  currentRole: "ADMIN" | "USER";
  isSelf: boolean;
  hasPassword: boolean;
}

export function UserActions({ userId, currentRole, isSelf, hasPassword }: UserActionsProps) {
  const newRole = currentRole === "ADMIN" ? "USER" : "ADMIN";
  const [showPassword, setShowPassword] = useState(false);

  return (
    <div className="space-y-2 text-left">
      <div className="flex flex-wrap items-center gap-2">
        <form
          action={async () => {
            await updateUserRole(userId, newRole);
          }}
        >
          <Button variant="outline" size="sm" type="submit" disabled={isSelf}>
            Make {newRole === "ADMIN" ? "Admin" : "User"}
          </Button>
        </form>
        <form
          action={async () => {
            if (confirm("Delete this user? This cannot be undone.")) {
              await deleteUser(userId);
            }
          }}
        >
          <Button variant="destructive" size="icon" type="submit" disabled={isSelf} title="Delete user">
            <Trash2 className="h-4 w-4" />
          </Button>
        </form>
        <Button type="button" variant="outline" size="sm" aria-expanded={showPassword} onClick={() => setShowPassword(!showPassword)}>
          Password
        </Button>
      </div>
      {showPassword && <PasswordForm userId={userId} hasPassword={hasPassword} isSelf={isSelf} />}
    </div>
  );
}

function PasswordForm({ userId, hasPassword, isSelf }: Pick<UserActionsProps, "userId" | "hasPassword" | "isSelf">) {
  const prefix = useId();
  const form = useRef<HTMLFormElement>(null);
  const [message, setMessage] = useState<PasswordState>();
  const [removing, startRemove] = useTransition();
  const [, save, saving] = useActionState(async (_previous: PasswordState, data: FormData) => {
    const result = await setUserPassword(userId, data);
    form.current?.reset();
    setMessage(result);
    return result;
  }, undefined);
  const pending = saving || removing;

  function remove() {
    if (!confirm("Remove this password? The user won't be able to sign in again until you set a new one.")) return;
    startRemove(async () => {
      setMessage(await removeUserPassword(userId));
      form.current?.reset();
    });
  }

  return (
    <div className="max-w-sm space-y-2 rounded-md border p-3">
      <p className="text-xs text-muted-foreground">{hasPassword ? "A password is set." : "No password set. Password sign-in is disabled."}</p>
      <p className="text-xs text-muted-foreground">Password changes apply to new sign-ins. Existing sessions stay signed in.</p>
      <form ref={form} action={save} className="space-y-2">
        <Label htmlFor={`${prefix}-new`}>New password</Label>
        <Input id={`${prefix}-new`} name="password" type="password" required minLength={8} autoComplete="new-password" />
        <Label htmlFor={`${prefix}-confirm`}>Confirm new password</Label>
        <Input id={`${prefix}-confirm`} name="confirmation" type="password" required minLength={8} autoComplete="new-password" />
        <div className="flex flex-wrap gap-2">
          <Button type="submit" size="sm" disabled={pending}>Set password</Button>
          {hasPassword && !isSelf && (
            <Button type="button" variant="outline" size="sm" disabled={pending} onClick={remove}>Remove password</Button>
          )}
        </div>
      </form>
      {message?.error && <p role="alert" className="text-xs text-destructive">{message.error}</p>}
      {message?.success && <p role="status" className="text-xs">{message.success}</p>}
    </div>
  );
}
