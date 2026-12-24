import { pipeline, env, FeatureExtractionPipeline } from "@xenova/transformers";
env.cacheDir = process.env.XENOVA_CACHE_DIR || "/tmp/xenova-cache";

const EMBEDDING_MODEL = "Xenova/all-MiniLM-L6-v2";
const BATCH_SIZE = 8;

let embedderPromise: Promise<FeatureExtractionPipeline> | null = null;

function getEmbedder(): Promise<FeatureExtractionPipeline> {
    if (!embedderPromise) {
        embedderPromise = pipeline("feature-extraction", EMBEDDING_MODEL, {
            quantized: true,
        }).catch((error) => {
            embedderPromise = null;
            throw error;
        });
    }
    return embedderPromise;
}

export async function generateEmbeddings(texts: string[]): Promise<number[][]> {
    if (!texts || texts.length === 0) return [];

    const embedder = await getEmbedder();
    const results: number[][] = [];

    for (let i = 0; i < texts.length; i += BATCH_SIZE) {
        const batch = texts.slice(i, i + BATCH_SIZE);
        const output = await embedder(batch, { pooling: "mean", normalize: true });

        if (batch.length === 1) {
            results.push(Array.from(output.data as Float32Array));
        } else {
            const dims = output.dims;
            const vecSize = dims[dims.length - 1];
            const rawData = output.data as Float32Array;

            for (let b = 0; b < batch.length; b++) {
                const start = b * vecSize;
                const end = start + vecSize;
                results.push(Array.from(rawData.subarray(start, end)));
            }
        }
    }

    return results;
}