export class ErroApi extends Error {
  constructor(readonly status: number, mensagem: string, readonly campos: Record<string, string> = {}) {
    super(mensagem);
  }
}

let renovando: Promise<unknown> | null = null;

function chamar(metodo: string, url: string, corpo?: unknown) {
  const arquivo = corpo instanceof Blob;
  return fetch(`/api${url}`, {
    method: metodo,
    headers: {
      'content-type': arquivo ? corpo.type || 'application/octet-stream' : 'application/json',
      'x-requisicao': 'web',
    },
    body: corpo === undefined ? undefined : arquivo ? corpo : JSON.stringify(corpo),
  });
}

const MAXIMO_ARQUIVO = 10 * 1024 * 1024;

export async function api<T = void>(url: string, metodo = 'GET', corpo?: unknown): Promise<T> {
  // Avisa antes de gastar a internet com um envio que o servidor vai recusar.
  if (corpo instanceof Blob && corpo.size > MAXIMO_ARQUIVO) {
    throw new ErroApi(413, 'O arquivo é grande demais. Arquivos podem ter até 10 MB.');
  }
  let resposta: Response;
  try {
    resposta = await chamar(metodo, url, corpo);
    if (resposta.status === 401 && !url.startsWith('/auth/')) {
      // Uma renovação por vez; em outra aba o cookie já pode ter sido trocado, por isso tentamos de novo.
      renovando ??= chamar('POST', '/auth/renovar').finally(() => (renovando = null));
      await renovando;
      resposta = await chamar(metodo, url, corpo);
      if (resposta.status === 401) {
        const volta = encodeURIComponent(location.pathname + location.search);
        location.assign(`/entrar?voltar=${volta}`);
      }
    }
  } catch {
    throw new ErroApi(0, 'Sem conexão com o servidor. Verifique a internet e tente de novo.');
  }
  if (resposta.status === 204) return undefined as T;
  const dados = await resposta.json().catch(() => null);
  if (!resposta.ok) {
    throw new ErroApi(resposta.status, dados?.erro ?? 'O servidor não respondeu. Tente de novo.', dados?.campos);
  }
  return dados as T;
}
