// Conversa com o Supabase (projeto "lightining"). A chave abaixo é a pública, feita para
// ficar no site: quem protege os dados é a regra do banco, que só mostra a cada conta o que é dela.
const URL_BASE = 'https://pmyatmdqrtffgvjuzigi.supabase.co';
const CHAVE_PUBLICA = 'sb_publishable_ETh_Nafk82Htd4u_GC_8Xw_sxijMKij';
const SESSAO_KEY = 'lightining-sessao';

export class PrecisaEntrar extends Error {}

export function lerSessao() {
  try {
    const session = JSON.parse(localStorage.getItem(SESSAO_KEY) || 'null');
    return session?.refresh_token && session?.userId ? session : null;
  } catch {
    return null;
  }
}

function guardarSessao(reply) {
  const session = {
    access_token: reply.access_token,
    refresh_token: reply.refresh_token,
    expira: Date.now() + (reply.expires_in - 60) * 1000,
    userId: reply.user.id,
    email: reply.user.email || '',
    nome: reply.user.user_metadata?.name || reply.user.user_metadata?.full_name || '',
    foto: reply.user.user_metadata?.avatar_url || '',
  };
  localStorage.setItem(SESSAO_KEY, JSON.stringify(session));
  return session;
}

async function auth(path, body) {
  const response = await fetch(`${URL_BASE}/auth/v1/${path}`, {
    method: 'POST',
    headers: { apikey: CHAVE_PUBLICA, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const reply = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(reply.msg || reply.error_description || 'Falha ao entrar');
    error.status = response.status;
    error.code = reply.error_code;
    throw error;
  }
  return reply;
}

export async function entrar(email, password) {
  return guardarSessao(await auth('token?grant_type=password', { email, password }));
}

// Devolve a sessão, ou null quando falta confirmar o e-mail.
export async function criarConta(email, password) {
  const reply = await auth('signup', { email, password });
  return reply.access_token ? guardarSessao(reply) : null;
}

export function sair() {
  const session = lerSessao();
  localStorage.removeItem(SESSAO_KEY);
  if (session) {
    fetch(`${URL_BASE}/auth/v1/logout?scope=local`, {
      method: 'POST',
      headers: { apikey: CHAVE_PUBLICA, Authorization: `Bearer ${session.access_token}` },
    }).catch(() => {});
  }
}

let renovando = null;
async function tokenValido(force) {
  const session = lerSessao();
  if (!session) throw new PrecisaEntrar();
  if (!force && Date.now() < session.expira) return session.access_token;
  if (!renovando) {
    renovando = auth('token?grant_type=refresh_token', { refresh_token: session.refresh_token })
      .then((reply) => guardarSessao(reply).access_token)
      .catch((error) => {
        if (error.status >= 400 && error.status < 500 && error.status !== 429) {
          localStorage.removeItem(SESSAO_KEY);
          throw new PrecisaEntrar();
        }
        throw error;
      })
      .finally(() => { renovando = null; });
  }
  return renovando;
}

async function tabela(method, query, body, retried = false) {
  const token = await tokenValido(retried);
  const response = await fetch(`${URL_BASE}/rest/v1/registros${query}`, {
    method,
    cache: 'no-store',
    headers: {
      apikey: CHAVE_PUBLICA,
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      Prefer: 'return=representation',
    },
    body: body && JSON.stringify(body),
  });
  if (response.status === 401 && !retried) return tabela(method, query, body, true);
  if (response.status === 409) return [];
  if (!response.ok) throw new Error(`Banco respondeu ${response.status}`);
  return response.json();
}

const COLUNAS = 'select=dados,versao';

export async function lerRegistro(userId) {
  return (await tabela('GET', `?user_id=eq.${userId}&${COLUNAS}`))[0] || null;
}

// Os dois devolvem null quando alguém gravou antes: é preciso ler de novo e juntar.
export async function criarRegistro(dados) {
  return (await tabela('POST', `?${COLUNAS}`, { dados }))[0] || null;
}

export async function gravarRegistro(userId, versao, dados) {
  return (await tabela('PATCH', `?user_id=eq.${userId}&versao=eq.${versao}&${COLUNAS}`, { dados }))[0] || null;
}

// Completa e-mail, nome e foto de uma sessão antiga, que só guardava o id.
export async function completarSessao() {
  const token = await tokenValido(false);
  const response = await fetch(`${URL_BASE}/auth/v1/user`, { headers: { apikey: CHAVE_PUBLICA, Authorization: `Bearer ${token}` } });
  if (!response.ok) return lerSessao();
  const user = await response.json();
  const session = { ...lerSessao(), email: user.email || '', nome: user.user_metadata?.name || user.user_metadata?.full_name || '', foto: user.user_metadata?.avatar_url || '' };
  localStorage.setItem(SESSAO_KEY, JSON.stringify(session));
  return session;
}
