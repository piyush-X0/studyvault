import mammoth from "mammoth";

export async function extractText(buffer: Buffer, mimetype: string): Promise<string> {
    let rawText: string;
    switch (mimetype) {
        case "application/pdf": {
            const pdfParseModule = await import("pdf-parse")
            const parsePdf = (pdfParseModule as any).default ?? pdfParseModule.PDFParse ?? pdfParseModule;

            if (typeof parsePdf !== "function" && typeof parsePdf.PDFParse !== "function") {
                throw new Error("failed to load pdf parser module correctly .");
            }
            try {
                const parser = typeof parsePdf == "function"
                    ? await parsePdf(buffer)
                    : new parsePdf.PDFParse({ data: buffer });
                rawText = parser.text ?? (typeof parser.getText == "function" ? await parser.getText() : "");
            } catch (error) {
                throw new Error(`Pdf parsing failed : ${error instanceof Error ? error.message : "Unknown Error"}`);
            }
            break;
        }
        case "application/vnd.openxmlformats-officedocument.wordprocessingml.document": {
            const { value } = await mammoth.extractRawText({ buffer });
            rawText = value;
            break;
        }
        case "text/plain":
        case "text/markdown": {
            rawText = buffer.toString("utf-8");
            break;
        }
        default: throw Error(`Unsupported mimetype for this extraction : ${mimetype}`);
    }
    if (!rawText.trim()) {
        throw new Error(`Extraction produced no text ( possibly a scanned/image only file )`);
    }
    return rawText.replace(/\u0000/g, "");
}