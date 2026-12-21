import { redirect } from "next/navigation";
import { getSessionUser, roleHomePath } from "@/lib/auth/session";
import { LoginGatewayClient } from "@/components/LoginGatewayClient";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const user = await getSessionUser();
  if (user) {
    redirect(roleHomePath(user.role));
  }
  return <LoginGatewayClient />;
}
