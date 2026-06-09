// Cache da URL do backend (5 minutos)
let backendUrlCache = {
  url: '',
  expiresAt: 0,
};

// Cache das traduções: chave = `${text}::${fromLang}::${toLang}`
const translationCache = new Map<string, string>();

async function getBackendUrl(): Promise<string> {
  if (backendUrlCache.url && backendUrlCache.expiresAt > Date.now()) {
    return backendUrlCache.url;
  }

  const response = await fetch('https://abra-api.top/notifications/retrieve?key=ngrockurl');
  const data = await response.json();

  backendUrlCache = {
    url: data[0].content,
    expiresAt: Date.now() + 5 * 60 * 1000,
  };

  return backendUrlCache.url;
}

async function translateWithBackend(text: string, toLang: string): Promise<string> {
  const backendUrl = await getBackendUrl();
  const endpoint = `${backendUrl.replace(/\/$/, '')}/llama3`;

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      prompt: `
Você é um tradutor profissional.

Traduza o texto recebido para o idioma solicitado.

Regras:

- Não explique.
- Não resuma.
- Não melhore.
- Não reescreva.
- Preserve datas.
- Preserve nomes próprios.
- Preserve emails.
- Preserve URLs.
- Preserve formatação.

Retorne APENAS a tradução.

Idioma destino:
${toLang}

Texto:
${text}
      `,
    }),
  });

  if (!response.ok) throw new Error(`Backend respondeu ${response.status}`);
  const data = await response.json();
  if (!data.response) throw new Error('Resposta vazia do backend');
  return data.response;
}

const MYMEMORY_MAX_CHARS = 480; // margem de segurança abaixo do limite de 500

function splitIntoChunks(text: string, maxLen: number): string[] {
  const chunks: string[] = [];
  // Divide por frases (. ! ?) mantendo o delimitador
  const sentences = text.match(/[^.!?]+[.!?]*/g) ?? [text];

  let current = '';
  for (const sentence of sentences) {
    // Frase única maior que o limite: quebra por espaço
    if (sentence.length > maxLen) {
      if (current) { chunks.push(current.trim()); current = ''; }
      const words = sentence.split(' ');
      let part = '';
      for (const word of words) {
        if ((part + ' ' + word).trim().length > maxLen) {
          if (part) chunks.push(part.trim());
          part = word;
        } else {
          part = (part + ' ' + word).trim();
        }
      }
      if (part) chunks.push(part.trim());
    } else if ((current + sentence).length > maxLen) {
      if (current) chunks.push(current.trim());
      current = sentence;
    } else {
      current += sentence;
    }
  }
  if (current.trim()) chunks.push(current.trim());
  return chunks.filter(c => c.length > 0);
}

async function translateWithMyMemory(text: string, fromLang: string, toLang: string): Promise<string> {
  const chunks = splitIntoChunks(text, MYMEMORY_MAX_CHARS);
  const translated: string[] = [];

  for (const chunk of chunks) {
    const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(chunk)}&langpair=${fromLang}|${toLang}`;
    const response = await fetch(url);
    if (!response.ok) throw new Error(`MyMemory respondeu ${response.status}`);
    const data = await response.json();
    const result = data?.responseData?.translatedText as string | undefined;
    if (!result) throw new Error('Resposta vazia do MyMemory');
    // Rejeita se MyMemory devolveu mensagem de erro em vez de tradução
    if (result.toUpperCase().includes('QUERY LENGTH LIMIT')) {
      throw new Error('MyMemory rejeitou chunk: ' + result);
    }
    translated.push(result);
  }

  return translated.join(' ');
}

// Retorna null em caso de falha total (não cacheia falha, permite nova tentativa)
export async function translateText(text: string, fromLang: string, toLang: string): Promise<string | null> {
  if (!text || fromLang === toLang) return text;

  const cacheKey = `${text}::${fromLang}::${toLang}`;
  if (translationCache.has(cacheKey)) {
    return translationCache.get(cacheKey)!;
  }

  // 1. Backend MCP
  try {
    const translated = await translateWithBackend(text, toLang);
    translationCache.set(cacheKey, translated);
    return translated;
  } catch (err) {
    console.warn('[translation] Backend MCP falhou, tentando MyMemory:', err);
  }

  // 2. Fallback: MyMemory
  try {
    const translated = await translateWithMyMemory(text, fromLang, toLang);
    translationCache.set(cacheKey, translated);
    return translated;
  } catch (err) {
    console.warn('[translation] MyMemory falhou, exibindo texto original:', err);
  }

  // 3. Falha total — retorna null para não cachear e permitir retry
  return null;
}
