import { json } from "zod";

export type DocStatus = "PENDING" | "EMBEDDED" | "FAILED" | string;

export interface StudyDocument {
    id: string;
    fileName: string;
    size: number;
    mimetype: string;
    createdAt: string;
    uploadedStatus: DocStatus;
    extractedStatus: DocStatus;
    embeddingStatus: DocStatus;
    extractionError?: string | null,
    embeddingError?: string | null
}

export interface ChatMessage {
    id: string;
    role: "user" | "assistant";
    text: string;
    fileName?: string;
    isNotice?: boolean;
    isError?: boolean;
    question?: string;
    createdAt?: string;
}

export type UploadStage = "idle" | "uploading" | "processing" | "ready" | "failed";

export const MAX_UPLOAD_BYTES = 1 * 1024 * 1024;

export const ALLOWED_MIME = [
    "application/pdf",
    "text/plain",
    "text/markdown",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
];

export function kindFromMime(mimetype: string): "pdf" | "doc" | "txt" {
    if (mimetype === "application/pdf") return "pdf";
    if (mimetype.includes("wordprocessingml")) return "doc";
    return "txt";
}

export function formatDate(iso: string) {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    return d.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
    });
}

export async function fetchDocuments(): Promise<StudyDocument[]> {
    const res = await fetch("/api/documents");

    if (!res.ok) {
        const data = await res.json().catch(() => null);

        throw new Error(
            data?.error ??
            `Failed to fetch documents (HTTP ${res.status})`,
        );
    }

    const data = await res.json();
    return data.documents ?? [];
}

export async function fetchMessages(docId: string): Promise<ChatMessage[]> {
    const res = await fetch(`/api/documents/${docId}/messages`);
    if (!res.ok) throw new Error("failed to load messages");
    const data = await res.json();
    return (data.messages ?? []).map(
        (m: { id?: string; role: string; text: string; fileName?: string }, i: number) => ({
            id: m.id ?? `m-${i}`,
            role: m.role === "user" ? "user" : "assistant",
            text: m.text,
            ...(m.fileName ? { fileName: m.fileName } : {}),
        }),
    );
}

export async function persistMessage(
    docId: string,
    message: { role: "user" | "assistant"; text: string; fileName?: string },
) {
    await fetch(`/api/documents/${docId}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(message),
    });
}

export async function deleteDocument(docId: string) {
    await fetch(`/api/documents/${docId}/delete`, { method: "DELETE" });
}

export async function uploadDocument(file: File): Promise<string> {
    const res = await fetch("/api/upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            fileName: file.name,
            contentType: file.type,
            size: file.size,
        }),
    });

    if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data?.error ?? "Upload rejected.");
    }

    const { presignedUrl, documentId } = await res.json();
    const uploadResponse = await fetch(presignedUrl, {
        method: "PUT",
        body: file,
        headers: { "Content-Type": file.type },
    })
    if (!uploadResponse.ok) {
        throw new Error("File upload to storage failed")
    }

    const confirmRes = await fetch(`/api/documents/${documentId}/confirm`, { method: "POST" });
    if (!confirmRes.ok) {
        const data = await confirmRes.json().catch(() => ({}));
        throw new Error(
            data?.error ?? `Upload confirmation failed (HTTP ${confirmRes.status})`);
    }
    return documentId as string;
}

export class ChatApiError extends Error {
    code?: string;
    constructor(message: string, code?: string) {
        super(message);
        this.code = code;
    }
}

export async function streamAnswer(
    docId: string,
    question: string,
    onChunk: (chunk: string) => void,
    onCitations?: (citations: Array<{ chunkId: string, chunkIndex: number, snippet: string }>) => void
): Promise<string> {
    const controller = new AbortController();
    let timeoutId = setTimeout(() => controller.abort(), 25_000);

    try {
        const res = await fetch(`/api/documents/${docId}/query`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
            },
            body: JSON.stringify({ question }),
            signal: controller.signal,
        });

        if (!res.ok) {
            const data = await res.json().catch(() => null);
            throw new ChatApiError(
                data?.error ?? `Unable to generate an answer (HTTP ${res.status}).`,
                data?.code,
            );
        }
        const rawCitations = res.headers.get("X-Rag-Citations");
        if (rawCitations && onCitations) {
            try {
                const parsed = JSON.parse(decodeURIComponent(rawCitations));
                onCitations(parsed);
            } catch (e) {
                console.log("failed to parse citations header :", e);
            }
        }

        if (!res.body) {
            throw new Error("The server did not return an answer stream.");
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let fullAnswer = "";

        while (true) {
            const { done, value } = await reader.read();

            if (done) {
                break;
            }

            clearTimeout(timeoutId);
            timeoutId = setTimeout(() => controller.abort(), 45_000);
            const chunk = decoder.decode(value, { stream: true });

            fullAnswer += chunk;
            onChunk(chunk);
        }

        const finalChunk = decoder.decode();

        if (finalChunk) {
            fullAnswer += finalChunk;
            onChunk(finalChunk);
        }

        return fullAnswer;
    } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") {
            throw new Error("The request timed out. Check your connection and try again.");
        }
        if (error instanceof TypeError) {
            throw new Error("Network error — check your connection and try again.");
        }
        throw error;
    } finally {
        clearTimeout(timeoutId);
    }
}