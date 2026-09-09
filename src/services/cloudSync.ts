import type { CVData } from '../types/cv';

const BASE_URL = 'https://abra-api.top/notifications';
const TITLE = 'cv-save';
const KEY_PREFIX = 'cv-generator::';

export function buildCloudKey(name: string, email: string): string {
  const normName = (name || '').trim().toLowerCase().replace(/\s+/g, '-');
  const normEmail = (email || '').trim().toLowerCase();
  return `${KEY_PREFIX}${normName}::${normEmail}`;
}

export interface CloudNotification {
  id: string;
  title?: string;
  key: string;
  content: string;
  dateCreated?: string;
  dateUpdated?: string | null;
}

export interface CloudCVResult {
  data: CVData;
  id: string;
  dateUpdated?: string;
}

/**
 * Procura as notificações na abra-api para a chave informada.
 */
async function retrieveByKey(key: string): Promise<CloudNotification[]> {
  try {
    const res = await fetch(`${BASE_URL}/retrieve?key=${encodeURIComponent(key)}`);
    if (!res.ok) return [];
    const arr = await res.json();
    return Array.isArray(arr) ? arr : [];
  } catch (err) {
    console.warn('[cloudSync] Falha ao consultar abra-api:', err);
    return [];
  }
}

/**
 * Retorna a notificação mais recente da lista (baseado em dateUpdated / dateCreated).
 */
function getLatestNotification(arr: CloudNotification[]): CloudNotification | null {
  let best: CloudNotification | null = null;
  let bestTime = -Infinity;
  for (const item of arr) {
    const t = Date.parse(item.dateUpdated || item.dateCreated || '0') || 0;
    if (t >= bestTime) {
      bestTime = t;
      best = item;
    }
  }
  return best;
}

/**
 * Busca o currículo salvo na nuvem correspondente a Nome + Email.
 */
export async function retrieveCV(name: string, email: string): Promise<CloudCVResult | null> {
  if (!name?.trim() || !email?.trim()) return null;
  const key = buildCloudKey(name, email);

  try {
    const items = await retrieveByKey(key);
    const latest = getLatestNotification(items);
    if (!latest || !latest.content) return null;

    const parsed = JSON.parse(latest.content) as CVData;
    if (!parsed || typeof parsed !== 'object') return null;

    return {
      data: parsed,
      id: latest.id,
      dateUpdated: latest.dateUpdated || latest.dateCreated || undefined,
    };
  } catch (err) {
    console.warn('[cloudSync] Erro ao recuperar CV da nuvem:', err);
    return null;
  }
}

/**
 * Salva ou atualiza os dados do CV na nuvem.
 * Reutiliza o id se fornecido (PUT /edit) para evitar duplicatas, ou busca/cria (POST).
 */
export async function pushCVSave(
  name: string,
  email: string,
  cvData: CVData,
  knownId?: string | null,
  keepalive = false
): Promise<string | null> {
  if (!name?.trim() || !email?.trim()) return null;
  const key = buildCloudKey(name, email);
  const content = JSON.stringify(cvData);

  try {
    let id = knownId;

    if (!id) {
      const items = await retrieveByKey(key);
      const latest = getLatestNotification(items);
      id = latest?.id || null;
    }

    if (id) {
      const res = await fetch(`${BASE_URL}/edit`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        keepalive,
        body: JSON.stringify({
          id,
          title: TITLE,
          key,
          content,
        }),
      });
      if (res.ok) return id;
    }

    // Criação (POST) caso não exista id anterior ou o PUT tenha falhado
    const createRes = await fetch(BASE_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive,
      body: JSON.stringify({
        title: TITLE,
        key,
        content,
      }),
    });

    if (!createRes.ok) {
      console.warn('[cloudSync] Falha ao criar registro na abra-api:', createRes.status);
      return null;
    }

    if (keepalive) return knownId || null;

    // Obtém o ID recém-criado
    const items = await retrieveByKey(key);
    const latest = getLatestNotification(items);
    return latest?.id || null;
  } catch (err) {
    console.warn('[cloudSync] Falha ao sincronizar com abra-api:', err);
    return knownId || null;
  }
}

/**
 * Apaga o registro da nuvem.
 */
export async function deleteCVSave(id: string, key: string): Promise<boolean> {
  try {
    const res = await fetch(`${BASE_URL}/delete`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, key }),
    });
    return res.ok;
  } catch (err) {
    console.warn('[cloudSync] Falha ao deletar registro:', err);
    return false;
  }
}
