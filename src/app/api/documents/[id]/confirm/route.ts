import { auth } from "@/auth";
import { getDocumentForUser } from "@/lib/getDocument";
import { inngest } from "@/lib/inngest";
import { prisma } from "@/lib/prisma";
import { BUCKET_NAME, r2Client } from "@/lib/r2";
import { HeadObjectCommand } from "@aws-sdk/client-s3";
import { NextRequest, NextResponse } from "next/server";

export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {

    try {
        const { id } = await params;

        const session = await auth();
        if (!session?.user?.id) {
            return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
        }
        const documents = await getDocumentForUser(id, session.user.id, {
            id: true, uploadedStatus: true, r2Key: true
        });
        if (!documents) {
            return NextResponse.json({ error: "Document not Found" }, { status: 404 });
        }
        if (documents.uploadedStatus == "UPLOADED") {
            return NextResponse.json({ status: "UPLOADED" });
        }
        let head;
        try {
            head = await r2Client.send(new HeadObjectCommand({ Bucket: BUCKET_NAME, Key: documents.r2Key }));
        }
        catch (err) {
            console.error("R2 head check failed : ", err);
            return NextResponse.json({ error: "Could not verify the file. Try again." }, { status: 503 });
        }
        if ((head.ContentLength ?? 0) > 1024 * 1024) {
            return NextResponse.json({ error: "File too large" }, { status: 413 });
        }
        await inngest.send({ id: `doc-uploaded-${id}`, name: "document/uploaded", data: { documentId: id } });
        await prisma.document.update({ where: { id }, data: { uploadedStatus: "UPLOADED" } });
        return NextResponse.json({ status: "UPLOADED" }, { status: 202 });
    }
    catch (er) {
        console.error("confirmation failed : ", er)
        return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
    }
}