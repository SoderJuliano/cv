import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

import ptBR from './locales/pt-BR/translation.json';
import enUS from './locales/en-US/translation.json';
import esES from './locales/es-ES/translation.json';

// Lê o idioma salvo. Sem LanguageDetector para evitar normalização
// incorreta de en-US → en que quebra o <select>
const savedLanguage = localStorage.getItem('cv-language') || 'pt-BR';

i18n
  .use(initReactI18next)
  .init({
    resources: {
      'pt-BR': { translation: ptBR },
      'en-US': { translation: enUS },
      'es-ES': { translation: esES },
    },
    lng: savedLanguage,
    fallbackLng: 'pt-BR',
    interpolation: { escapeValue: false },
  });

export default i18n;

