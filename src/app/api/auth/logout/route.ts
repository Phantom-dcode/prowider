import { cookies } from "next/headers";
import { ok, withErrors } from "@/lib/http";
import { logout, SESSION_COOKIE } from "@/services/auth.service";

export const POST = withErrors("POST /api/auth/logout", async () => {
  const store = await cookies();
  await logout(store.get(SESSION_COOKIE)?.value);
  store.delete(SESSION_COOKIE);
  return ok({ loggedOut: true });
});
