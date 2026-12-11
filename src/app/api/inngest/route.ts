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
        await prisma.document.updateMany({
            where: { id: event.data.event.data.documentId },
            data: {
                embeddingStatus: "FAILED",
                embeddingError: error.message
            }
        })
    },
},
    async ({ event, step }) => {
        await step.run("run-pipeline", () => runPipeline(event.data.documentId));
    });
export const { GET, POST, PUT } = serve({
    client: inngest,
    functions: [processDocument],
});