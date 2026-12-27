import { requireAuthSession } from "@/lib/auth-db";
import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";

export async function GET() {
    const { userId, errorResponse } = await requireAuthSession();
    if (errorResponse) return errorResponse;

    const documents = await prisma.document.findMany({
        where: {
            userId,
        },
        orderBy: {
            createdAt: "desc",
        },
        select: {
            id: true,
            fileName: true,
            size: true,
            mimetype: true,
            createdAt: true,
            uploadedStatus: true,
            extractedStatus: true,
            embeddingStatus: true,

            extractionError: true,
            embeddingError: true
        },
    });

    return NextResponse.json({ documents });
}