import { streamAnswer } from "@/lib/answers";
import { getAiErrorMessage } from "@/lib/ai-errors";
import { generateEmbeddings } from "@/lib/embedding";
import { getDocumentForUser } from "@/lib/getDocument";
import { queryBodySchema } from "@/lib/schemas/query";
import { findRelevantChunks } from "@/lib/search";
import { parseJsonBody } from "@/lib/validation";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuthSession } from "@/lib/auth-db";

export const maxDuration = 60;
const MAX_CHATS_PER_DOCUMENT = 2;

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {

    let reservedId: string | undefined;

    const refund = async () => {
        if (!reservedId) return;
        await prisma.messages.deleteMany({ where: { id: reservedId } })
            .catch((error) => { console.error("Refund failed :", error) });
    }

    try {
        const { id } = await params;

        const { userId, errorResponse } = await requireAuthSession();
        if (errorResponse) return errorResponse;
        const raw = await req.json();
        const { question } = parseJsonBody(raw, queryBodySchema);

        const document = await getDocumentForUser(id, userId, {
            embeddingStatus: true
        });

        if (!document) {
            return NextResponse.json({ error: "Document not found" }, { status: 404 });
        }
        if (document.embeddingStatus !== "EMBEDDED") {
            return NextResponse.json({ error: "Document is not ready for query yet" }, { status: 409 });
        }


        const reserved = await prisma.$transaction(async (tx) => {
            await tx.$queryRaw`SELECT id FROM "Document" WHERE id = ${id} FOR UPDATE`;

            const chatCount = await tx.messages.count({
                where: { documentId: id, role: "user" },
            });
            if (chatCount >= MAX_CHATS_PER_DOCUMENT) return null;
            return tx.messages.create({
                data: {
                    documentId: id,
                    role: "user",
                    text: question,
                    fileName: chatCount === 0 ? document.fileName : null,
                },
            });
        });
        if (!reserved) {
            return NextResponse.json(
                { error: "You've reached the chat limit for this file (max 2 questions).", code: "CHAT_LIMIT_REACHED" },
                { status: 403 },
            );
        }
        reservedId = reserved.id;

        const [questionvector] = await generateEmbeddings([question]);
        const relevantChunks = await findRelevantChunks(id, questionvector, 12);
        const citations = relevantChunks.map(c => ({
            chunkId: c.id,
            chunkIndex: c.chunkIndex,
            snippet: c.content.slice(0, 120) + "..."
        }));

        const encoder = new TextEncoder();
        let clientDisconnected = false;

        const stream = new ReadableStream({
            async start(controller) {
                const safeEnqueue = (text: string) => {
                    if (clientDisconnected) {
                        return;
                    }
                    try {
                        controller.enqueue(encoder.encode(text));
                    } catch (error) {
                        clientDisconnected = true;
                    }
                };
                let answer = "";
                try {
                    await streamAnswer(
                        question,
                        relevantChunks.map((chunk) => chunk.content),
                        (text) => {
                            answer += text;
                            safeEnqueue(text);
                        }
                    );
                    await prisma.messages.create({
                        data: { documentId: id, role: "assistant", text: answer },
                    });

                } catch (error) {
                    console.error("AI answer generation failed:", error);
                    await refund();
                    safeEnqueue(getAiErrorMessage(error));
                } finally {
                    if (!clientDisconnected) {
                        try {
                            controller.close();
                        } catch (error) {
                        }
                    }
                }
            },
            cancel() {
                clientDisconnected = true;
            },
        });
        return new Response(stream, {
            headers: {
                "Content-Type": "text/plain; charset=utf-8",
                "Transfer-Encoding": "chunked",
                "X-Rag-Citations": encodeURIComponent(JSON.stringify(citations))
            }
        });

    } catch (error) {
        if (error instanceof Error && (error as any).issues) {
            return NextResponse.json({
                error: "Internal request body", details: (error as any).issues
            },
                { status: 400 });
        }
        console.error("Query failed:", error);
        return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
    }
}