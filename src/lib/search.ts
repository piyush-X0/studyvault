import { prisma } from "./prisma";

export interface RelevantChunk {
    id: string;
    content: string;
    chunkIndex: number;
}

export async function findRelevantChunks(
    documentId: string,
    queryvector: number[],
    topK: number = 12): Promise<RelevantChunk[]> {

    const vectorLiterals = `[${queryvector.join(",")}]`;

    const chunks = await prisma.$queryRaw<RelevantChunk[]>`
    SELECT id, content, "chunkIndex"
    FROM "DocumentChunks"
    WHERE "documentId" = ${documentId}
    ORDER BY embedding <=> ${vectorLiterals}::vector
    LIMIT ${topK}`;

    return chunks;
}

