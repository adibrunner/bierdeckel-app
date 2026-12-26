"use server";

import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { revalidatePath } from "next/cache";
import bcrypt from "bcryptjs";
import { z } from "zod";

const passwordSchema = z.string().min(8, "Password must be at least 8 characters.")
  .refine((value) => !bcrypt.truncates(value), "Password must be at most 72 bytes.");

const CreateUserSchema = z.object({
  name: z.string().min(2, "Name must be at least 2 characters.").trim(),
  email: z.string().email("Invalid email address.").trim().toLowerCase(),
  password: passwordSchema,
  role: z.enum(["ADMIN", "USER"]),
});

export type CreateUserState =
  | { errors?: { name?: string[]; email?: string[]; password?: string[]; role?: string[] }; error?: string }
  | undefined;

async function requireAdmin() {
  const session = await auth();
  if (session?.user?.role !== "ADMIN") {
    throw new Error("Unauthorized");
  }
  return session;
}

export async function createUser(
  _prevState: CreateUserState,
  formData: FormData
): Promise<CreateUserState> {
  await requireAdmin();

  const parsed = CreateUserSchema.safeParse({
    name: formData.get("name"),
    email: formData.get("email"),
    password: formData.get("password"),
    role: formData.get("role"),
  });

  if (!parsed.success) {
    return { errors: parsed.error.flatten().fieldErrors };
  }

  const { name, email, password, role } = parsed.data;

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    return { errors: { email: ["A user with this email already exists."] } };
  }

  const passwordHash = await bcrypt.hash(password, 12);

  await prisma.user.create({
    data: { name, email, passwordHash, role },
  });

  revalidatePath("/admin/users");
}

export async function deleteUser(userId: string) {
  await requireAdmin();
  const session = await auth();

  if (session?.user?.id === userId) {
    throw new Error("You cannot delete your own account.");
  }

  await prisma.user.delete({ where: { id: userId } });
  revalidatePath("/admin/users");
}

export async function updateUserRole(userId: string, role: "ADMIN" | "USER") {
  await requireAdmin();
  await prisma.user.update({ where: { id: userId }, data: { role } });
  revalidatePath("/admin/users");
}

export type PasswordState = { error?: string; success?: string } | undefined;

async function requirePasswordAdmin() {
  const session = await requireAdmin();
  const id = session.user?.id;
  const admin = id && await prisma.user.findUnique({ where: { id }, select: { role: true } });
  if (!admin || admin.role !== "ADMIN") throw new Error("Unauthorized");
  return id;
}

export async function setUserPassword(userId: string, formData: FormData): Promise<PasswordState> {
  await requirePasswordAdmin();
  const parsed = passwordSchema.safeParse(formData.get("password"));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  if (parsed.data !== formData.get("confirmation")) return { error: "The passwords do not match." };

  const passwordHash = await bcrypt.hash(parsed.data, 12);
  const { count } = await prisma.user.updateMany({ where: { id: userId }, data: { passwordHash } });
  if (!count) return { error: "User not found." };
  revalidatePath("/admin/users");
  return { success: "Password updated." };
}

export async function removeUserPassword(userId: string): Promise<PasswordState> {
  const adminId = await requirePasswordAdmin();
  if (adminId === userId) return { error: "You cannot remove your own password." };

  const { count } = await prisma.user.updateMany({ where: { id: userId }, data: { passwordHash: null } });
  if (!count) return { error: "User not found." };
  revalidatePath("/admin/users");
  return { success: "Password removed. New sign-ins are disabled until a password is set." };
}
