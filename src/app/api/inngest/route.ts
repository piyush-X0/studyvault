import { inngest } from "@/lib/inngest";
import { prisma } from "@/lib/prisma";
import { serve } from "inngest/next";
import { runPipeline } from "@/lib/pipeline";

export const maxDuration = 60;

const processDocument = inngest.createFunction({
    id: "process-document",
    triggers: [{ event: "document/uploaded" }],
    retries: 3,
    concurrency: { limit: 2 },
    onFailure: async ({ event, error }) => {
        const payload = event.data as { documentId?: string };
        if (!payload?.documentId) return;
        await prisma.document.updateMany({
            where: { id: payload.documentId },
            data: {
                embeddingStatus: "FAILED",
                embeddingError: error?.message ?? "Unknown pipeline error"
            }
        });
    },
},
    async ({ event, step }) => {
        await step.run("run-pipeline", () => runPipeline(event.data.documentId, event.data.userId));
    });
export const { GET, POST, PUT } = serve({
    client: inngest,
    functions: [processDocument],
});