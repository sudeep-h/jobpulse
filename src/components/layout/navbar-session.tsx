import { connection } from "next/server";
import { Navbar } from "@/components/layout/navbar";
import { getOptionalSession } from "@/lib/auth-guard";

export async function NavbarSession() {
  await connection();
  const session = await getOptionalSession();

  return (
    <Navbar
      user={
        session?.user
          ? {
              id: session.user.id,
              name: session.user.name,
              email: session.user.email,
              image: session.user.image,
            }
          : null
      }
    />
  );
}
