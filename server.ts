import express from "express";
import path from "path";
import dotenv from "dotenv";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI, Type } from "@google/genai";

dotenv.config();

const app = express();
const PORT = 3000;

app.use(express.json({ limit: "25mb" }));
app.use(express.urlencoded({ extended: true, limit: "25mb" }));

const getGeminiClient = () => {
  const apiKey = process.env.GEMINI_API_KEY;
  return new GoogleGenAI({
    apiKey: apiKey || "dummy_key",
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
};

app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString() });
});

app.post("/api/ocr", async (req, res) => {
  try {
    const { imageBase64, mimeType } = req.body;

    if (!imageBase64) {
      return res.status(400).json({ error: "Image base64 content is required" });
    }

    const ai = getGeminiClient();
    const cleanBase64 = imageBase64.replace(/^data:image\/\w+;base64,/, "");

    const promptText = `
Analiza la imagen adjunta correspondiente a un comprobante de pago, transferencia bancaria, pago móvil o soporte de retención en Venezuela.
Extrae la información relevante con la máxima precisión posible según estas reglas:

1. BANCO: Identifica cuál de los siguientes bancos autorizados corresponde a la cuenta receptora o emisora señalada en el comprobante:
   - "Venezuela 0098", "Venezuela 7538", "Venezuela 7525", "Vzla 4863"
   - "Banesco 4371", "Banesco 2181", "Banesco 2713", "Banesco 2761", "Banesco 9282", "Banesco 2155", "Banesco 0166", "Banesco 9107"
   - "Prov 1049", "Prov 3902", "Prov 0163"
   - "Bnc 3735", "Banplus 4752", "Banplus 6005", "Bancamiga", "Plaza"

2. REF: Número de referencia bancaria o número de transacción único.
3. FECHA: Fecha del pago o transacción en formato DD/MM/YYYY.
4. CLIENTE: Nombre de la persona o razón social del pagador / emisor si es visible. Si no, "Cliente No Identificado".
5. MONTO_BS: Monto numérico exacto en Bolívares (Bs.). Ejemplo: 1250.00
6. MONTO_USD: Monto equivalente en Dólares ($) si se menciona o calculable.
7. IMPACTO: Clasifica el tipo de impacto financiero entre uno de los siguientes valores exactos:
   - "Ingreso Banco Hoy"
   - "Ingreso Fecha Anterior / Extemporáneo"
   - "Cruce de Cuentas"
   - "Retención (IVA / ISLR)"
`;

    const response = await ai.models.generateContent({
      model: "gemini-3.6-flash",
      contents: {
        parts: [
          {
            inlineData: {
              data: cleanBase64,
              mimeType: mimeType || "image/png",
            },
          },
          { text: promptText },
        ],
      },
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            banco: { type: Type.STRING },
            ref: { type: Type.STRING },
            fecha: { type: Type.STRING },
            cliente: { type: Type.STRING },
            montoBs: { type: Type.NUMBER },
            montoUSD: { type: Type.NUMBER },
            impacto: { type: Type.STRING },
            confianza: { type: Type.NUMBER },
            resumen: { type: Type.STRING },
          },
          required: ["banco", "ref", "fecha", "montoBs"],
        },
      },
    });

    const extractedText = response.text || "{}";
    const data = JSON.parse(extractedText);

    return res.json({ success: true, data });
  } catch (err: any) {
    console.error("Error in /api/ocr endpoint:", err);
    return res.status(500).json({
      error: "Error processing OCR with Gemini API",
      message: err.message || "Internal server error",
    });
  }
});

async function start() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running at http://0.0.0.0:${PORT}`);
  });
}

start();
