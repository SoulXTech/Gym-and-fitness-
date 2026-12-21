import { redirect } from "next/navigation";
import {
  getSessionUser,
  roleHomePath,
  SessionUser,
  UserRole,
} from "./session";

export async function requirePageRole(
  allowedRoles: UserRole[]
): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) {
    redirect("/login");
  }
  if (!allowedRoles.includes(user.role)) {
    redirect(roleHomePath(user.role));
  }
  return user;
}
