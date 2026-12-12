import { createHmac, timingSafeEqual } from "node:crypto";

export const DEFAULT_BASE_URL = "https://api.buscaprocessos.app.br";

export class BuscaProcessosApiError extends Error {
  constructor(message, { status, code, body, requestId } = {}) {
    super(message);
    this.name = "BuscaProcessosApiError";
    this.status = status ?? 500;
    this.code = code ?? "API_ERROR";
    this.body = body ?? null;
    this.requestId = requestId ?? null;
  }
}

/**
 * Remove caracteres não numéricos e formata no padrão oficial NNNNNNN-DD.AAAA.J.TR.OOOO.
 */
export function formatCnj(value) {
  const d = String(value ?? "").replace(/\D/g, "").slice(0, 20);
  if (d.length !== 20) return d;
  return `${d.slice(0, 7)}-${d.slice(7, 9)}.${d.slice(9, 13)}.${d.slice(13, 14)}.${d.slice(14, 16)}.${d.slice(16, 20)}`;
}

/**
 * Calcula os 2 dígitos verificadores (DD) a partir dos 18 dígitos sem DD (Resolução CNJ nº 65/2008).
 */
export function calculateCnjCheckDigits(body18Digits) {
  const clean = String(body18Digits ?? "").replace(/\D/g, "");
  if (clean.length !== 18) return null;
  const remainder = Number(BigInt(`${clean}00`) % 97n);
  return String(98 - remainder).padStart(2, "0");
}

/**
 * Valida os 20 dígitos do número único CNJ via ISO 7064 Mod 97-10.
 */
export function isValidCnj(value) {
  const d = String(value ?? "").replace(/\D/g, "");
  if (d.length !== 20) return false;
  const body = `${d.slice(0, 7)}${d.slice(9, 20)}00`;
  const expected = 98 - Number(BigInt(body) % 97n);
  return expected === Number.parseInt(d.slice(7, 9), 10);
}

/**
 * Verifica a assinatura HMAC-SHA256 (`X-BuscaProcessos-Signature: sha256=...`) sobre o corpo bruto do webhook.
 */
export function verifyWebhookSignature(rawBody, signatureHeader, secret) {
  if (!secret || !signatureHeader || rawBody == null) return false;
  const headerStr = String(signatureHeader).trim();
  const hex = headerStr.toLowerCase().startsWith("sha256=")
    ? headerStr.slice(7)
    : headerStr;
  if (!/^[a-f0-9]{64}$/i.test(hex)) return false;

  const payloadBuffer = Buffer.isBuffer(rawBody)
    ? rawBody
    : Buffer.from(String(rawBody), "utf8");
  const expected = createHmac("sha256", String(secret)).update(payloadBuffer).digest();
  const provided = Buffer.from(hex, "hex");
  if (expected.length !== provided.length) return false;
  return timingSafeEqual(provided, expected);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class BuscaProcessosClient {
  constructor({
    apiKey = "",
    baseUrl = DEFAULT_BASE_URL,
    maxWaitMs = 90_000,
    fetchImpl = globalThis.fetch,
  } = {}) {
    if (typeof apiKey !== "string" || !apiKey.trim()) {
      throw new Error("BuscaProcessosClient requer uma `apiKey` válida.");
    }
    if (typeof fetchImpl !== "function") {
      throw new Error("Ambiente sem `fetch` global disponível; informe `fetchImpl`.");
    }
    this.apiKey = apiKey.trim();
    this.baseUrl = baseUrl.replace(/\/+$/, "");
    this.maxWaitMs = maxWaitMs;
    this.fetchImpl = fetchImpl;
  }

  async request(path, { method = "GET", query, body, autoPoll = true, headers = {} } = {}) {
    const url = new URL(path.startsWith("http") ? path : `${this.baseUrl}${path}`);
    if (url.origin !== new URL(this.baseUrl).origin) throw new Error("Origem inválida.");
    if (query && typeof query === "object") {
      for (const [k, v] of Object.entries(query)) {
        if (v === undefined || v === null || v === "") continue;
        if (Array.isArray(v)) {
          for (const item of v) url.searchParams.append(k, String(item));
        } else {
          url.searchParams.set(k, String(v));
        }
      }
    }

    const reqHeaders = {
      Accept: "application/json",
      "X-API-Key": this.apiKey,
      ...headers,
    };
    let serializedBody;
    if (body !== undefined) {
      reqHeaders["Content-Type"] = "application/json";
      serializedBody = JSON.stringify(body);
    }

    const startedAt = Date.now();
    let response = await this.fetchImpl(url.toString(), {
      method,
      redirect: "error",
      headers: reqHeaders,
      body: serializedBody,
    });

    let parsed = await this.#parseJsonSafe(response);

    while (autoPoll && response.status === 202) {
      if (Date.now() - startedAt >= this.maxWaitMs) {
        throw new BuscaProcessosApiError(
          `Tempo limite (${this.maxWaitMs}ms) atingido aguardando consulta assíncrona.`,
          {
            status: 202,
            code: "CLIENT_POLL_TIMEOUT",
            body: parsed,
            requestId: parsed?.data?.requestId ?? null,
          },
        );
      }

      const locationHeader = response.headers.get("location");
      const statusUrl = parsed?.data?.statusUrl || locationHeader;
      if (!statusUrl) throw new Error("HTTP 202 sem URL de acompanhamento.");
      const next = new URL(statusUrl, this.baseUrl);
      if (next.origin !== url.origin) throw new Error("Origem inválida.");

      const retryAfterHeader = Number(response.headers.get("retry-after"));
      const waitMs =
        Number.isFinite(parsed?.data?.pollAfterMs) && parsed.data.pollAfterMs > 0
          ? parsed.data.pollAfterMs
          : Number.isFinite(retryAfterHeader) && retryAfterHeader > 0
            ? retryAfterHeader * 1_000
            : 2_000;

      await sleep(Math.min(waitMs, 10_000));
      response = await this.fetchImpl(
        next.toString(),
        {
          method: "GET",
          redirect: "error",
          headers: {
            Accept: "application/json",
            "X-API-Key": this.apiKey,
          },
        },
      );
      parsed = await this.#parseJsonSafe(response);
    }

    if (!response.ok) {
      throw new BuscaProcessosApiError(
        parsed?.error?.message || `BuscaProcessos API retornou HTTP ${response.status}`,
        {
          status: response.status,
          code: parsed?.error?.code || `HTTP_${response.status}`,
          body: parsed,
          requestId: parsed?.error?.requestId || parsed?.meta?.requestId || null,
        },
      );
    }

    return parsed;
  }

  async #parseJsonSafe(response) {
    const text = await response.text();
    if (!text) return null;
    try {
      return JSON.parse(text);
    } catch {
      return { raw: text };
    }
  }

  listarProcessosPorDocumento({ cpfCnpj = "", limit = 50, page = 1, tribunais = undefined } = {}) {
    return this.request("/v1/processos", {
      query: { cpf_cnpj: cpfCnpj, limit, page, tribunais },
    });
  }

  obterResumoEnvolvido({ cpfCnpj = "" } = {}) {
    return this.request("/v1/envolvidos/resumo", {
      query: { cpf_cnpj: cpfCnpj },
    });
  }

  consultarProcessoPorCnj(cnj) {
    const clean = String(cnj ?? "").replace(/\D/g, "");
    return this.request(`/v1/processos/cnj/${encodeURIComponent(clean)}`);
  }

  listarMovimentacoesCnj(cnj, { page = 1, limit = 50 } = {}) {
    const clean = String(cnj ?? "").replace(/\D/g, "");
    return this.request(`/v1/processos/cnj/${encodeURIComponent(clean)}/movimentacoes`, {
      query: { page, limit },
    });
  }

  consultarMandadosPrisao({ cpf } = {}) {
    return this.request("/v1/mandados", { query: { cpf } });
  }

  listarIntimacoesOab({ uf, numero, dataInicio, dataFim, desde, page = 1 } = {}) {
    if (dataFim) throw new Error("A API de intimações aceita apenas a data inicial (desde).");
    return this.request("/v1/intimacoes", {
      query: { oabs: uf + ":" + numero, desde: desde ?? dataInicio, page },
    });
  }

  listarPrecatorios(params = {}) {
    return this.request("/v1/precatorios", { query: params });
  }

  criarMonitoramentoProcesso(payload) {
    return this.request("/v1/monitoramentos/processos", {
      method: "POST",
      body: payload,
    });
  }

  criarRadarNovosProcessos(payload) {
    return this.request("/v1/monitoramentos/novos-processos", {
      method: "POST",
      body: payload,
    });
  }

  consultarSaldo() {
    return this.request("/v1/conta/saldo");
  }
}
