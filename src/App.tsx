import { useState, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import i18n from './i18n'
import './App.css'
import { translateText } from './services/translation'

interface TranslationMap {
  [lang: string]: string;
}

interface Experience {
  id: string;
  title: string;
  company: string;
  period: string;
  description: string;
  titleTranslations?: TranslationMap;
  descTranslations?: TranslationMap;
}

interface Education {
  id: string;
  degree: string;
  school: string;
  period: string;
  degreeTranslations?: TranslationMap;
}

interface CVData {
  name: string;
  email: string;
  phone: string;
  linkedin: string;
  website: string;
  summary: string;
  summaryTranslations?: TranslationMap;
  experiences: Experience[];
  education: Education[];
  skills: string[];
}

const initialData: CVData = {
  name: '',
  email: '',
  phone: '',
  linkedin: '',
  website: '',
  summary: '',
  experiences: [],
  education: [],
  skills: [],
};

const SUPPORTED_LANGS = ['pt-BR', 'en-US', 'es-ES'] as const;
type SupportedLang = typeof SUPPORTED_LANGS[number];

function getSavedLanguage(): SupportedLang {
  const saved = localStorage.getItem('cv-language');
  if (saved && SUPPORTED_LANGS.includes(saved as SupportedLang)) {
    return saved as SupportedLang;
  }
  return 'pt-BR';
}

function isCorruptedTranslation(text: string): boolean {
  if (!text) return false;
  const upper = text.toUpperCase();
  return (
    upper.includes('QUERY LENGTH LIMIT') ||
    upper.includes('MAX ALLOWED QUERY') ||
    upper.includes('TOO MANY REQUESTS') ||
    upper.includes('MYMEMORY WARNING')
  );
}

function sanitizeTranslationMap(map?: TranslationMap): TranslationMap | undefined {
  if (!map) return map;
  const clean: TranslationMap = {};
  for (const [lang, val] of Object.entries(map)) {
    if (!isCorruptedTranslation(val)) clean[lang] = val;
  }
  return Object.keys(clean).length > 0 ? clean : undefined;
}

function sanitizeData(raw: CVData): CVData {
  return {
    ...raw,
    summaryTranslations: sanitizeTranslationMap(raw.summaryTranslations),
    experiences: raw.experiences.map(exp => ({
      ...exp,
      titleTranslations: sanitizeTranslationMap(exp.titleTranslations),
      descTranslations: sanitizeTranslationMap(exp.descTranslations),
    })),
    education: raw.education.map(edu => ({
      ...edu,
      degreeTranslations: sanitizeTranslationMap(edu.degreeTranslations),
    })),
  };
}

function App() {
  const { t } = useTranslation();

  const [data, setData] = useState<CVData>(() => {
    const saved = localStorage.getItem('cv-data');
    const parsed = saved ? JSON.parse(saved) : initialData;
    return sanitizeData(parsed);
  });

  const [activeTab, setActiveTab] = useState<'edit' | 'preview'>('edit');

  const [darkMode, setDarkMode] = useState<boolean>(() => {
    return localStorage.getItem('dark-mode') === 'true';
  });

  const [currentLang, setCurrentLang] = useState<SupportedLang>(getSavedLanguage);
  const [isTranslating, setIsTranslating] = useState(false);

  useEffect(() => {
    localStorage.setItem('cv-data', JSON.stringify(data));
  }, [data]);

  useEffect(() => {
    localStorage.setItem('dark-mode', darkMode.toString());
    document.body.classList.toggle('dark-theme', darkMode);
    document.body.classList.toggle('light-theme', !darkMode);
  }, [darkMode]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    setData(prev => ({ ...prev, [name]: value }));
  };

  const addExperience = () => {
    setData(prev => ({
      ...prev,
      experiences: [...prev.experiences, { id: crypto.randomUUID(), title: '', company: '', period: '', description: '' }],
    }));
  };

  const updateExperience = (id: string, field: keyof Experience, value: string) => {
    setData(prev => ({
      ...prev,
      experiences: prev.experiences.map(exp =>
        exp.id === id ? { ...exp, [field]: value } : exp
      ),
    }));
  };

  const removeExperience = (id: string) => {
    setData(prev => ({ ...prev, experiences: prev.experiences.filter(e => e.id !== id) }));
  };

  const addEducation = () => {
    setData(prev => ({
      ...prev,
      education: [...prev.education, { id: crypto.randomUUID(), degree: '', school: '', period: '' }],
    }));
  };

  const updateEducation = (id: string, field: keyof Education, value: string) => {
    setData(prev => ({
      ...prev,
      education: prev.education.map(edu =>
        edu.id === id ? { ...edu, [field]: value } : edu
      ),
    }));
  };

  const removeEducation = (id: string) => {
    setData(prev => ({ ...prev, education: prev.education.filter(e => e.id !== id) }));
  };

  const handleSkillsChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setData(prev => ({ ...prev, skills: e.target.value.split(',').map(s => s.trim()) }));
  };

  const handlePrint = () => {
    setActiveTab('preview');
    setTimeout(() => window.print(), 100);
  };

  const changeLanguage = async (lang: SupportedLang) => {
    if (lang === currentLang) return;

    const fromLang = currentLang; // idioma que está sendo exibido agora

    setCurrentLang(lang);
    localStorage.setItem('cv-language', lang);
    await i18n.changeLanguage(lang);

    setIsTranslating(true);
    try {
      const newData = structuredClone(data) as CVData;
      let changed = false;

      // Texto atualmente exibido no idioma de origem
      const getDisplayed = (text: string, map?: TranslationMap): string => {
        if (map?.[fromLang]) return map[fromLang];
        return text;
      };

      // Resumo
      const summaryText = getDisplayed(newData.summary, newData.summaryTranslations);
      if (summaryText && !newData.summaryTranslations?.[lang]) {
        const translated = await translateText(summaryText, fromLang, lang);
        if (translated !== null && !isCorruptedTranslation(translated)) {
          newData.summaryTranslations = { ...newData.summaryTranslations, [lang]: translated };
          changed = true;
        }
      }

      // Experiências
      for (const exp of newData.experiences) {
        const titleText = getDisplayed(exp.title, exp.titleTranslations);
        if (titleText && !exp.titleTranslations?.[lang]) {
          const translated = await translateText(titleText, fromLang, lang);
          if (translated !== null && !isCorruptedTranslation(translated)) {
            exp.titleTranslations = { ...exp.titleTranslations, [lang]: translated };
            changed = true;
          }
        }
        const descText = getDisplayed(exp.description, exp.descTranslations);
        if (descText && !exp.descTranslations?.[lang]) {
          const translated = await translateText(descText, fromLang, lang);
          if (translated !== null && !isCorruptedTranslation(translated)) {
            exp.descTranslations = { ...exp.descTranslations, [lang]: translated };
            changed = true;
          }
        }
      }

      // Educação
      for (const edu of newData.education) {
        const degreeText = getDisplayed(edu.degree, edu.degreeTranslations);
        if (degreeText && !edu.degreeTranslations?.[lang]) {
          const translated = await translateText(degreeText, fromLang, lang);
          if (translated !== null && !isCorruptedTranslation(translated)) {
            edu.degreeTranslations = { ...edu.degreeTranslations, [lang]: translated };
            changed = true;
          }
        }
      }

      if (changed) setData(newData);
    } finally {
      setIsTranslating(false);
    }
  };

  // Retorna tradução para o idioma atual; se não tiver, retorna o texto original
  const tr = (text: string, map?: TranslationMap) => {
    if (map?.[currentLang]) return map[currentLang];
    return text;
  };

  return (
    <div className="container">
      <header className="no-print">
        <h1>CV Generator</h1>
        <div className="controls">
          <select
            className="lang-select"
            value={currentLang}
            onChange={e => changeLanguage(e.target.value as SupportedLang)}
            disabled={isTranslating}
          >
            <option value="pt-BR">🇧🇷 PT</option>
            <option value="en-US">🇺🇸 EN</option>
            <option value="es-ES">🇪🇸 ES</option>
          </select>

          <button onClick={() => setDarkMode(!darkMode)} className="theme-toggle">
            {darkMode ? `☀️ ${t('lightMode')}` : `🌙 ${t('darkMode')}`}
          </button>
          <button onClick={() => setActiveTab('edit')} className={activeTab === 'edit' ? 'active' : ''}>{t('edit')}</button>
          <button onClick={() => setActiveTab('preview')} className={activeTab === 'preview' ? 'active' : ''}>{t('preview')}</button>
          <button onClick={handlePrint} className="print-btn">{t('print')}</button>
        </div>
      </header>

      {isTranslating && (
        <div className="translating-bar no-print">
          <span className="translating-spinner" />
          {t('translating')}
        </div>
      )}

      {activeTab === 'edit' ? (
        <main className="edit-form no-print">
          <section>
            <h2>{t('personalData')}</h2>
            <input name="name" placeholder="Nome Completo" value={data.name} onChange={handleChange} />
            <input name="email" placeholder="Email" value={data.email} onChange={handleChange} />
            <input name="phone" placeholder="Telefone" value={data.phone} onChange={handleChange} />
            <input name="linkedin" placeholder="LinkedIn URL" value={data.linkedin} onChange={handleChange} />
            <input name="website" placeholder="Website / Portfolio" value={data.website} onChange={handleChange} />
          </section>

          <section>
            <h2>{t('summary')}</h2>
            <textarea name="summary" placeholder="Escreva um breve resumo..." value={data.summary} onChange={handleChange} rows={4} />
          </section>

          <section>
            <h2>{t('experience')}</h2>
            {data.experiences.map(exp => (
              <div key={exp.id} className="item-group">
                <input placeholder="Cargo" value={exp.title} onChange={e => updateExperience(exp.id, 'title', e.target.value)} />
                <input placeholder="Empresa" value={exp.company} onChange={e => updateExperience(exp.id, 'company', e.target.value)} />
                <input placeholder="Período (ex: Jan 2020 - Out 2023)" value={exp.period} onChange={e => updateExperience(exp.id, 'period', e.target.value)} />
                <textarea placeholder="Descrição das atividades" value={exp.description} onChange={e => updateExperience(exp.id, 'description', e.target.value)} rows={3} />
                <button className="remove-btn" onClick={() => removeExperience(exp.id)}>{t('remove')}</button>
              </div>
            ))}
            <button onClick={addExperience}>{t('addExperience')}</button>
          </section>

          <section>
            <h2>{t('education')}</h2>
            {data.education.map(edu => (
              <div key={edu.id} className="item-group">
                <input placeholder="Grau / Curso" value={edu.degree} onChange={e => updateEducation(edu.id, 'degree', e.target.value)} />
                <input placeholder="Instituição" value={edu.school} onChange={e => updateEducation(edu.id, 'school', e.target.value)} />
                <input placeholder="Período" value={edu.period} onChange={e => updateEducation(edu.id, 'period', e.target.value)} />
                <button className="remove-btn" onClick={() => removeEducation(edu.id)}>{t('remove')}</button>
              </div>
            ))}
            <button onClick={addEducation}>{t('addEducation')}</button>
          </section>

          <section>
            <h2>{t('skills')}</h2>
            <input placeholder="Habilidade 1, Habilidade 2, ..." value={data.skills.join(', ')} onChange={handleSkillsChange} />
            <p className="hint">{t('skillsHint')}</p>
          </section>
        </main>
      ) : (
        <main className="cv-preview">
          <header className="cv-header">
            <h1>{data.name || t('yourName')}</h1>
            <div className="contact-info">
              {data.email && <span>{data.email}</span>}
              {data.phone && <span>{data.phone}</span>}
              {data.linkedin && <span><a href={data.linkedin} target="_blank" rel="noreferrer">LinkedIn</a></span>}
              {data.website && <span><a href={data.website} target="_blank" rel="noreferrer">Website</a></span>}
            </div>
          </header>

          {data.summary && (
            <section className="cv-section">
              <h2>{t('resumoSection')}</h2>
              <p>{tr(data.summary, data.summaryTranslations)}</p>
            </section>
          )}

          {data.experiences.length > 0 && (
            <section className="cv-section">
              <h2>{t('experienceProfessional')}</h2>
              {data.experiences.map(exp => (
                <div key={exp.id} className="cv-item">
                  <div className="cv-item-header">
                    <strong>{tr(exp.title, exp.titleTranslations)}</strong>
                    <span>{exp.period}</span>
                  </div>
                  <div className="cv-item-sub">{exp.company}</div>
                  <p className="cv-item-desc">{tr(exp.description, exp.descTranslations)}</p>
                </div>
              ))}
            </section>
          )}

          {data.education.length > 0 && (
            <section className="cv-section">
              <h2>{t('education')}</h2>
              {data.education.map(edu => (
                <div key={edu.id} className="cv-item">
                  <div className="cv-item-header">
                    <strong>{tr(edu.degree, edu.degreeTranslations)}</strong>
                    <span>{edu.period}</span>
                  </div>
                  <div className="cv-item-sub">{edu.school}</div>
                </div>
              ))}
            </section>
          )}

          {data.skills.length > 0 && data.skills[0] !== '' && (
            <section className="cv-section">
              <h2>{t('skills')}</h2>
              <div className="skills-list">
                {data.skills.map((skill, index) => (
                  <span key={index} className="skill-tag">{skill}</span>
                ))}
              </div>
            </section>
          )}
        </main>
      )}
    </div>
  );
}

export default App;
