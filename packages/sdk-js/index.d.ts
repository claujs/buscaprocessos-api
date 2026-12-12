export declare const DEFAULT_BASE_URL = "https://api.buscaprocessos.app.br";

export declare class BuscaProcessosApiError extends Error {
  status: number;
  code: string;
  body: unknown;
  requestId: string | null;
  constructor(
    message: string,
    options?: {
      status?: number;
      code?: string;
      body?: unknown;
      requestId?: string | null;
    },
  );
}

export declare function formatCnj(value: string): string;
export declare function calculateCnjCheckDigits(body18Digits: string): string | null;
export declare function isValidCnj(value: string): boolean;
export declare function verifyWebhookSignature(
  rawBody: string | Buffer,
  signatureHeader: string | null | undefined,
  secret: string,
): boolean;

export interface BuscaProcessosClientOptions {
  apiKey: string;
  baseUrl?: string;
  maxWaitMs?: number;
  fetchImpl?: typeof fetch;
}

export interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  query?: Record<string, string | number | boolean | string[] | undefined | null>;
  body?: unknown;
  autoPoll?: boolean;
  headers?: Record<string, string>;
}

export declare class BuscaProcessosClient {
  readonly apiKey: string;
  readonly baseUrl: string;
  readonly maxWaitMs: number;
  constructor(options: BuscaProcessosClientOptions);
  request<T = Record<string, unknown>>(path: string, options?: RequestOptions): Promise<T>;
  listarProcessosPorDocumento(params: {
    cpfCnpj: string;
    limit?: 50 | 100;
    page?: number;
    tribunais?: string[];
  }): Promise<Record<string, unknown>>;
  obterResumoEnvolvido(params: { cpfCnpj: string }): Promise<Record<string, unknown>>;
  consultarProcessoPorCnj(cnj: string): Promise<Record<string, unknown>>;
  listarMovimentacoesCnj(
    cnj: string,
    params?: { page?: number; limit?: number },
  ): Promise<Record<string, unknown>>;
  consultarMandadosPrisao(params: { cpf: string }): Promise<Record<string, unknown>>;
  listarIntimacoesOab(params: {
    uf: string;
    numero: string;
    desde?: string;
    /** @deprecated Use desde. */
    dataInicio?: string;
    page?: number;
  }): Promise<Record<string, unknown>>;
  listarPrecatorios(params?: Record<string, string | number | undefined>): Promise<Record<string, unknown>>;
  criarMonitoramentoProcesso(payload: Record<string, unknown>): Promise<Record<string, unknown>>;
  criarRadarNovosProcessos(payload: Record<string, unknown>): Promise<Record<string, unknown>>;
  consultarSaldo(): Promise<{ data: { credits: number; currency: string; accountStatus: string } }>;
}
