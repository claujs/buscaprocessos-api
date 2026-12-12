# `buscaprocessos` — SDK Oficial Python de Processos Judiciais

[![Status Tribunais Brasileiros](https://buscaprocessos.app.br/status/selo/hub.svg)](https://buscaprocessos.app.br/status)

Cliente oficial Python (biblioteca padrão, sem dependências externas) para a **[API Jurídica BuscaProcessos](https://buscaprocessos.app.br/api-integracoes)**:

- Consulta processual unificada por **CPF** e **CNPJ** em tribunais brasileiros
- Capa, partes e movimentações por **número único CNJ**
- **Polling automático (`HTTP 202`)** via `statusUrl` e `Retry-After`
- Validação criptográfica `HMAC-SHA256` (`X-BuscaProcessos-Signature`) com `hmac.compare_digest`
- Validador offline **ISO 7064 Mod 97-10** (Resolução CNJ nº 65/2008)

[Criar conta e obter chave da API](https://buscaprocessos.app.br/api-integracoes/cadastrar?sdk=python)

[Guia de uso e métodos](https://docs.buscaprocessos.app.br/docs/sdk-python)

## Instalação

Configure BUSCAPROCESSOS_API_KEY no ambiente do servidor. Nunca exponha a chave no navegador ou no repositório.
Para testar sem consumir créditos, execute apenas a consulta de saldo. As buscas processuais podem consumir créditos.

```bash
python -m pip install https://buscaprocessos.app.br/downloads/sdk/buscaprocessos-1.0.0-py3-none-any.whl
```

## Uso Rápido

```python
import os
from buscaprocessos import BuscaProcessosClient, is_valid_cnj

client = BuscaProcessosClient(api_key=os.environ["BUSCAPROCESSOS_API_KEY"])

print(client.consultar_saldo())

# Consulta por CNPJ (aguarda automaticamente se retornar HTTP 202)
processos = client.listar_processos_por_documento("00000000000191", limit=50)

# Validação local antes da chamada de rede
if is_valid_cnj("1002456-57.2024.8.26.0100"):
    capa = client.consultar_processo_por_cnj("1002456-57.2024.8.26.0100")
```

## Links Oficiais

- **Portal e Console da API:** [buscaprocessos.app.br/api-integracoes](https://buscaprocessos.app.br/api-integracoes)
- **Guia de Integração Python e Node.js:** [buscaprocessos.app.br/blog/integrar-api-processos-python-node](https://buscaprocessos.app.br/blog/integrar-api-processos-python-node)
- **Validador CNJ Online Grátis:** [buscaprocessos.app.br/ferramentas/validador-numero-cnj](https://buscaprocessos.app.br/ferramentas/validador-numero-cnj)
- **Status dos 57 Tribunais em Tempo Real:** [buscaprocessos.app.br/status](https://buscaprocessos.app.br/status)
