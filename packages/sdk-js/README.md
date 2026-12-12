# `@buscaprocessos/sdk` — SDK Oficial de Processos Judiciais (Node.js & TypeScript)

[![Status Tribunais Brasileiros](https://buscaprocessos.app.br/status/selo/hub.svg)](https://buscaprocessos.app.br/status)

Cliente oficial, sem dependências externas (`zero-dependency`), para consumir a **[API Jurídica BuscaProcessos](https://buscaprocessos.app.br/api-integracoes)**:

- Consulta unificada de processos por **CPF** e **CNPJ** (alternativa direta ao DataJud, que não permite busca por documento)
- Capa, partes e movimentações por **número único CNJ** (`NNNNNNN-DD.AAAA.J.TR.OOOO`)
- **Polling assíncrono automático (`HTTP 202`)** via `statusUrl` e `Retry-After`
- Verificação criptográfica constante (`timingSafeEqual`) para webhooks **`X-BuscaProcessos-Signature` (HMAC-SHA256)**
- Validador offline **ISO 7064 Mod 97-10** (Resolução CNJ nº 65/2008)

[Criar conta e obter chave da API](https://buscaprocessos.app.br/api-integracoes/cadastrar?sdk=nodejs)

[Guia de uso e métodos](https://docs.buscaprocessos.app.br/docs/sdk-nodejs)

## Instalação

Configure BUSCAPROCESSOS_API_KEY no ambiente do servidor. Nunca exponha a chave no navegador ou no repositório.
Para testar sem consumir créditos, execute apenas a consulta de saldo. As buscas processuais podem consumir créditos.

```bash
npm install https://buscaprocessos.app.br/downloads/sdk/buscaprocessos-sdk-1.0.0.tgz
```

## Exemplo Rápido

```ts
import {
  BuscaProcessosClient,
  isValidCnj,
  verifyWebhookSignature,
} from "@buscaprocessos/sdk";

const client = new BuscaProcessosClient({
  apiKey: process.env.BUSCAPROCESSOS_API_KEY!,
});

console.log(await client.consultarSaldo());

// 1. Consulta processos por CNPJ (aguarda automaticamente se retornar HTTP 202)
const processos = await client.listarProcessosPorDocumento({
  cpfCnpj: "00000000000191",
  limit: 50,
});

// 2. Validação local gratuita de número CNJ antes de chamar a rede
if (isValidCnj("1002456-57.2024.8.26.0100")) {
  const capa = await client.consultarProcessoPorCnj("1002456-57.2024.8.26.0100");
  console.log(capa);
}
```

## Verificação de Webhooks (`HMAC-SHA256`)

```ts
const valido = verifyWebhookSignature(
  rawBodyBuffer,
  req.headers["x-buscaprocessos-signature"],
  process.env.BUSCAPROCESSOS_WEBHOOK_SECRET!,
);
```

## Links Úteis

- **Portal e Console da API (pré-pago, sem mensalidade):** [buscaprocessos.app.br/api-integracoes](https://buscaprocessos.app.br/api-integracoes)
- **Validador e Calculadora CNJ Online Grátis:** [buscaprocessos.app.br/ferramentas/validador-numero-cnj](https://buscaprocessos.app.br/ferramentas/validador-numero-cnj)
- **Monitor de Disponibilidade dos 57 Tribunais (PJe, e-SAJ, eproc):** [buscaprocessos.app.br/status](https://buscaprocessos.app.br/status)
- **Servidor MCP Oficial para Agentes de IA:** [buscaprocessos.app.br/api-mcp-juridico](https://buscaprocessos.app.br/api-mcp-juridico)
