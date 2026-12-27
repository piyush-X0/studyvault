import { getDocumentForUser } from "@/lib/getDocument";
import { prisma } from "@/lib/prisma";
import { NextRequest, NextResponse } from "next/server";
import { requireAuthSession } from "@/lib/auth-db";


//fetch messages for a document
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    try {

        const { id } = await params;

        const { userId, errorResponse } = await requireAuthSession();
        if (errorResponse) return errorResponse;

        const document = await getDocumentForUser(id, userId, { id: true });
        if (!document) {
            return NextResponse.json({ error: "Not Found" }, { status: 404 });
        }
        const messages = await prisma.messages.findMany({
            where: { documentId: id },
            orderBy: { createdAt: "asc" },
            select: { id: true, role: true, text: true, fileName: true, createdAt: true }
        });
        return NextResponse.json({ messages });
    } catch (error) {
        console.error("message fetch failed : ", error)
        return NextResponse.json({ error: "Internal Server error" }, { status: 500 });
    }
}