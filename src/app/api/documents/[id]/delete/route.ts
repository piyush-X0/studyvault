import { prisma } from "@/lib/prisma";
import { r2Client, BUCKET_NAME } from "@/lib/r2";
import { DeleteObjectCommand } from "@aws-sdk/client-s3";
import { NextRequest, NextResponse } from "next/server";
import { getDocumentForUser } from "@/lib/getDocument";
import { requireAuthSession } from "@/lib/auth-db";

export async function DELETE(
    req: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const { id } = await params

        const { userId, errorResponse } = await requireAuthSession();
        if (errorResponse) return errorResponse;

        const document = await getDocumentForUser(id, userId, {
            id: true, r2Key: true
        })

        if (!document) {
            return NextResponse.json({ error: "Not found" }, { status: 404 })
        }
        try {
            await r2Client.send(
                new DeleteObjectCommand({
                    Bucket: BUCKET_NAME,
                    Key: document.r2Key,
                })
            );
        } catch (error) {
            console.error("R2 deletion failed:", error);
        }

        await prisma.document.delete({
            where: { id },
        });
        return NextResponse.json({ ok: true })

    } catch (error) {
        console.error(" Deletion failed : ", error)
        return NextResponse.json({ error: "Internal Server Error" }, { status: 500 })
    }
}