import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";

export async function requireAuthSession() {
    const session = await auth();

    if (!session?.user?.id) {
        return { userId: null, errorResponse: Response.json({ error: "Unauthorized" }, { status: 401 }) };
    }
    const userId = session.user.id;

    // Automatically bind the user ID to Postgres RLS session
    await prisma.$executeRaw`SELECT set_config('app.current_user_id', ${userId}, true)`;
    return { userId, errorResponse: null };
}