import React, { useCallback, useState } from 'react';
import { Icon } from '@iconify/react';
import App from './App';
import { criarConta, entrar, lerSessao, sair } from './banco';
import useRegistro from './useRegistro';

const MENSAGENS = {
  invalid_credentials: 'E-mail ou senha incorretos.',
  email_not_confirmed: 'Confirme seu e-mail pelo link que enviamos e tente de novo.',
  user_already_exists: 'Esse e-mail já tem conta. Toque em Entrar.',
  weak_password: 'Use uma senha com pelo menos 6 caracteres.',
  over_email_send_rate_limit: 'Muitos e-mails enviados. Tente de novo em uma hora.',
  email_address_invalid: 'Esse e-mail não foi aceito.',
};

function Entrada({ onEntrar }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(creating) {
    if (!email.trim() || password.length < 6) {
      setMessage('Preencha o e-mail e uma senha com pelo menos 6 caracteres.');
      return;
    }
    setBusy(true);
    setMessage('');
    try {
      const session = await (creating ? criarConta : entrar)(email.trim(), password);
      if (session) {
        onEntrar(session);
        return;
      }
      setMessage('Enviamos um link para o seu e-mail. Abra o link, volte aqui e toque em Entrar.');
    } catch (error) {
      setMessage(MENSAGENS[error.code] || (error.status ? 'Não foi possível entrar. Tente de novo.' : 'Sem conexão. Tente de novo.'));
    }
    setBusy(false);
  }

  return (
    <main className="app-shell conta-tela">
      <form className="conta-form" onSubmit={(event) => { event.preventDefault(); submit(false); }}>
        <h1>Lightining</h1>
        <p>Entre para guardar seus treinos no banco. O histórico deste aparelho vai junto.</p>
        <label htmlFor="conta-email">E-mail</label>
        <input id="conta-email" type="email" autoComplete="email" autoCapitalize="none" value={email} onChange={(event) => setEmail(event.target.value)} />
        <label htmlFor="conta-senha">Senha</label>
        <input id="conta-senha" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} />
        <p className="conta-mensagem" role="status">{message}</p>
        <button type="submit" className="day-sheet-primary" disabled={busy}>Entrar</button>
        <button type="button" className="day-sheet-secondary" disabled={busy} onClick={() => submit(true)}>Criar conta</button>
      </form>
    </main>
  );
}

function Registro({ userId, onSair }) {
  const { data, setData, pronto, falhou, pendente, sincronizar } = useRegistro(userId, onSair);
  if (!pronto) {
    return (
      <main className="app-shell conta-tela">
        <div className="conta-form">
          <p role="status">{falhou ? 'Não foi possível abrir seus treinos.' : 'Abrindo seus treinos…'}</p>
          {falhou && <button type="button" className="day-sheet-primary" onClick={sincronizar}>Tentar de novo</button>}
        </div>
      </main>
    );
  }
  // Enquanto grava: só as 3 bolinhas, sem texto.
  const status = falhou
    ? (pendente ? 'Sem conexão · será salvo quando voltar' : 'Sem conexão')
    : pendente
      ? <span className="conta-salvando" aria-label="Salvando"><i /><i /><i /></span>
      : 'Salvo no banco';
  const leave = () => {
    if (pendente && !window.confirm('Há mudanças que ainda não foram salvas no banco. Sair mesmo assim?')) return;
    sair();
    onSair();
  };
  return (
    <App
      data={data}
      setData={setData}
      acaoTopo={<button type="button" className="conta-sair" onClick={leave} aria-label="Sair da conta" title="Sair"><Icon icon="mdi:logout" aria-hidden="true" /></button>}
      rodape={<footer className="conta-rodape"><span role="status">{status}</span></footer>}
    />
  );
}

export default function Conta() {
  const [userId, setUserId] = useState(() => lerSessao()?.userId || null);
  const onSair = useCallback(() => setUserId(null), []);
  return userId
    ? <Registro key={userId} userId={userId} onSair={onSair} />
    : <Entrada onEntrar={(session) => setUserId(session.userId)} />;
}
