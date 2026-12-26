import { useCallback, useEffect, useRef, useState } from 'react';
import { iguais, juntar, normalizar } from './dados';
import { criarRegistro, gravarRegistro, lerRegistro, PrecisaEntrar } from './banco';

const ANTIGO_KEY = 'constancy-gym-v1'; // registro de antes do banco; nunca é apagado
const MIGRADO_KEY = 'lightining-migrado';
const COPIA_KEY = 'lightining-copia'; // só segura o que ainda não chegou ao banco (academia sem sinal)

const ler = (key) => {
  try {
    return JSON.parse(localStorage.getItem(key) || 'null');
  } catch {
    return null;
  }
};

function estadoInicial(userId) {
  const copy = ler(COPIA_KEY);
  if (copy?.userId === userId) return { base: normalizar(copy.base), data: normalizar(copy.data), pronto: true };
  const old = localStorage.getItem(MIGRADO_KEY) ? null : ler(ANTIGO_KEY);
  // Base vazia: tudo o que está no aparelho conta como novo e se soma ao que houver no banco.
  return { base: normalizar(null), data: normalizar(old), pronto: Boolean(old) };
}

export default function useRegistro(userId, onPrecisaEntrar) {
  const [inicial] = useState(() => estadoInicial(userId));
  const [data, setData] = useState(inicial.data);
  const [pronto, setPronto] = useState(inicial.pronto);
  const [falhou, setFalhou] = useState(false);
  const base = useRef(inicial.base);
  const atual = useRef(inicial.data);
  const ocupado = useRef(false);
  const denovo = useRef(false);
  const ativo = useRef(true);
  const [sincronizado, setSincronizado] = useState(false);
  // Desenha de novo quando a gravação termina: a base fica num ref e o "Salvando" dependia dela.
  const [, setGravado] = useState(0);

  const guardarCopia = useCallback(() => {
    localStorage.setItem(COPIA_KEY, JSON.stringify({ userId, base: base.current, data: atual.current }));
  }, [userId]);

  const mudar = useCallback((change) => {
    const next = typeof change === 'function' ? change(atual.current) : change;
    if (next === atual.current) return;
    atual.current = next;
    guardarCopia();
    setData(next);
  }, [guardarCopia]);

  const sincronizar = useCallback(async () => {
    if (ocupado.current) {
      denovo.current = true;
      return;
    }
    ocupado.current = true;
    try {
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const row = await lerRegistro(userId);
        const sent = atual.current;
        const merged = row ? juntar(base.current, sent, normalizar(row.dados)) : sent;
        let saved = row;
        if (!row) saved = await criarRegistro(merged);
        else if (!iguais(merged, normalizar(row.dados))) saved = await gravarRegistro(userId, row.versao, merged);
        if (!ativo.current) return;
        if (saved) {
          // O que mudou na tela durante o envio continua valendo e vai na próxima volta.
          const next = juntar(sent, atual.current, merged);
          base.current = merged;
          atual.current = next;
          guardarCopia();
          localStorage.setItem(MIGRADO_KEY, userId);
          setData((shown) => (iguais(shown, next) ? shown : next));
          setPronto(true);
          setFalhou(false);
          setSincronizado(true);
          setGravado((n) => n + 1);
          return;
        }
      }
      throw new Error('Muitas gravações ao mesmo tempo');
    } catch (error) {
      if (!ativo.current) return;
      if (error instanceof PrecisaEntrar) onPrecisaEntrar();
      else setFalhou(true);
    } finally {
      ocupado.current = false;
      if (denovo.current && ativo.current) {
        denovo.current = false;
        sincronizar();
      }
    }
  }, [userId, guardarCopia, onPrecisaEntrar]);

  // Grava a cada mudança.
  useEffect(() => {
    if (sincronizado && !iguais(base.current, data)) sincronizar();
  }, [data, sincronizado, sincronizar]);

  // Lê ao abrir e ao voltar para o app, e tenta de novo enquanto não conseguir.
  useEffect(() => {
    ativo.current = true;
    const refresh = () => { if (document.visibilityState === 'visible') sincronizar(); };
    refresh();
    const events = [[window, 'online'], [window, 'pageshow'], [document, 'visibilitychange']];
    events.forEach(([target, name]) => target.addEventListener(name, refresh));
    return () => {
      ativo.current = false;
      events.forEach(([target, name]) => target.removeEventListener(name, refresh));
    };
  }, [sincronizar]);
  useEffect(() => {
    if (!falhou) return undefined;
    const interval = window.setInterval(sincronizar, 20000);
    return () => window.clearInterval(interval);
  }, [falhou, sincronizar]);

  return { data, setData: mudar, pronto, falhou, pendente: !iguais(base.current, data), sincronizar };
}
