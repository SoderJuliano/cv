import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import i18n from './i18n';
import './App.css';
import { initialCVData, isCVDataEmpty } from './types/cv';
import type { CVData, Experience, Education, TranslationMap } from './types/cv';
import { PDFImporter } from './components/PDFImporter';
import { translateText } from './services/translation';

const SUPPORTED_LANGS = ['pt-BR', 'en-US', 'es-ES'] as const;
type SupportedLang = (typeof SUPPORTED_LANGS)[number];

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
    experiences: (raw.experiences || []).map(exp => ({
      ...exp,
      titleTranslations: sanitizeTranslationMap(exp.titleTranslations),
      descTranslations: sanitizeTranslationMap(exp.descTranslations),
    })),
    education: (raw.education || []).map(edu => ({
      ...edu,
      degreeTranslations: sanitizeTranslationMap(edu.degreeTranslations),
    })),
    skills: raw.skills || [],
  };
}

function App() {
  const { t } = useTranslation();

  const [data, setData] = useState<CVData>(() => {
    const saved = localStorage.getItem('cv-data');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        return sanitizeData(parsed);
      } catch {
        return initialCVData;
      }
    }
    return initialCVData;
  });

  const [activeTab, setActiveTab] = useState<'edit' | 'preview'>('edit');
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    const saved = localStorage.getItem('dark-mode');
    return saved === 'true';
  });

  const [currentLang, setCurrentLang] = useState<SupportedLang>(getSavedLanguage);
  const [isTranslating, setIsTranslating] = useState(false);
  const [notification, setNotification] = useState<string | null>(null);

  useEffect(() => {
    localStorage.setItem('cv-data', JSON.stringify(data));
  }, [data]);

  useEffect(() => {
    localStorage.setItem('dark-mode', darkMode.toString());
    if (darkMode) {
      document.body.classList.add('dark-theme');
      document.body.classList.remove('light-theme');
    } else {
      document.body.classList.add('light-theme');
      document.body.classList.remove('dark-theme');
    }
  }, [darkMode]);

  const showNotification = (msg: string) => {
    setNotification(msg);
    setTimeout(() => {
      setNotification(null);
    }, 4500);
  };

  const handleImportSuccess = (importedData: CVData) => {
    setData(sanitizeData(importedData));
    setActiveTab('edit');
    showNotification(t('importSuccess'));
  };

  const handleClear = () => {
    if (window.confirm(t('clearConfirm'))) {
      setData(initialCVData);
      localStorage.removeItem('cv-data');
      showNotification(t('clear') + ' - OK');
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    setData(prev => ({ ...prev, [name]: value }));
  };

  const addExperience = () => {
    setData(prev => ({
      ...prev,
      experiences: [
        ...prev.experiences,
        { id: crypto.randomUUID(), title: '', company: '', period: '', description: '' },
      ],
    }));
  };

  const updateExperience = (id: string, field: keyof Experience, value: string) => {
    setData(prev => ({
      ...prev,
      experiences: prev.experiences.map(exp => (exp.id === id ? { ...exp, [field]: value } : exp)),
    }));
  };

  const removeExperience = (id: string) => {
    setData(prev => ({
      ...prev,
      experiences: prev.experiences.filter(exp => exp.id !== id),
    }));
  };

  const addEducation = () => {
    setData(prev => ({
      ...prev,
      education: [
        ...prev.education,
        { id: crypto.randomUUID(), degree: '', school: '', period: '' },
      ],
    }));
  };

  const updateEducation = (id: string, field: keyof Education, value: string) => {
    setData(prev => ({
      ...prev,
      education: prev.education.map(edu => (edu.id === id ? { ...edu, [field]: value } : edu)),
    }));
  };

  const removeEducation = (id: string) => {
    setData(prev => ({
      ...prev,
      education: prev.education.filter(edu => edu.id !== id),
    }));
  };

  const handleSkillsChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setData(prev => ({
      ...prev,
      skills: e.target.value.split(',').map(s => s.trim()),
    }));
  };

  const handlePrint = () => {
    setActiveTab('preview');
    setTimeout(() => window.print(), 150);
  };

  const changeLanguage = async (lang: SupportedLang) => {
    if (lang === currentLang) return;

    const fromLang = currentLang;
    setCurrentLang(lang);
    localStorage.setItem('cv-language', lang);
    await i18n.changeLanguage(lang);

    setIsTranslating(true);
    try {
      const newData = structuredClone(data) as CVData;
      let changed = false;

      const getDisplayed = (text: string, map?: TranslationMap): string => {
        if (map?.[fromLang]) return map[fromLang];
        return text;
      };

      // Traduzir Resumo
      const summaryText = getDisplayed(newData.summary, newData.summaryTranslations);
      if (summaryText && !newData.summaryTranslations?.[lang]) {
        const translated = await translateText(summaryText, fromLang, lang);
        if (translated !== null && !isCorruptedTranslation(translated)) {
          newData.summaryTranslations = {
            ...newData.summaryTranslations,
            [lang]: translated,
          };
          changed = true;
        }
      }

      // Traduzir Experiências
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

      // Traduzir Educação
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

  const tr = (text: string, map?: TranslationMap) => {
    if (map?.[currentLang]) return map[currentLang];
    return text;
  };

  const isEmpty = isCVDataEmpty(data);

  // Encode JSON safely for embedding into printable view (100% roundtrip accuracy)
  const encodedCVData = (() => {
    try {
      return btoa(unescape(encodeURIComponent(JSON.stringify(data))));
    } catch {
      return '';
    }
  })();

  return (
    <div className="container">
      <header className="no-print">
        <div className="header-brand">
          <h1>{t('title')}</h1>
          <span className="badge-subtitle">{t('subtitle')}</span>
        </div>
        <div className="controls">
          <select
            className="lang-select"
            value={currentLang}
            onChange={e => changeLanguage(e.target.value as SupportedLang)}
            disabled={isTranslating}
            title="Selecionar idioma / Select language"
          >
            <option value="pt-BR">🇧🇷 PT</option>
            <option value="en-US">🇺🇸 EN</option>
            <option value="es-ES">🇪🇸 ES</option>
          </select>

          <button
            onClick={() => setDarkMode(!darkMode)}
            className="theme-toggle"
            title="Alternar tema claro/escuro"
          >
            {darkMode ? `☀️ ${t('lightMode')}` : `🌙 ${t('darkMode')}`}
          </button>

          <PDFImporter onImportSuccess={handleImportSuccess} />

          {!isEmpty && (
            <button
              onClick={handleClear}
              className="clear-btn"
              title={t('clearConfirm')}
            >
              🗑️ {t('clear')}
            </button>
          )}

          <button
            onClick={() => setActiveTab('edit')}
            className={activeTab === 'edit' ? 'active' : ''}
          >
            {t('edit')}
          </button>
          <button
            onClick={() => setActiveTab('preview')}
            className={activeTab === 'preview' ? 'active' : ''}
          >
            {t('preview')}
          </button>
          <button onClick={handlePrint} className="print-btn">
            🖨️ {t('print')}
          </button>
        </div>
      </header>

      {isTranslating && (
        <div className="translating-bar no-print">
          <span className="translating-spinner" />
          {t('translating')}
        </div>
      )}

      {notification && (
        <div className="notification-banner no-print">
          <span>{notification}</span>
          <button onClick={() => setNotification(null)}>✕</button>
        </div>
      )}

      {activeTab === 'edit' ? (
        <main className="edit-form no-print">
          <section>
            <h2>{t('personalData')}</h2>
            <div className="form-grid">
              <input
                name="name"
                placeholder={t('fullName')}
                value={data.name}
                onChange={handleChange}
              />
              <input
                name="email"
                placeholder={t('email')}
                value={data.email}
                onChange={handleChange}
              />
              <input
                name="phone"
                placeholder={t('phone')}
                value={data.phone}
                onChange={handleChange}
              />
              <input
                name="linkedin"
                placeholder={t('linkedin')}
                value={data.linkedin}
                onChange={handleChange}
              />
              <input
                name="website"
                placeholder={t('website')}
                value={data.website}
                onChange={handleChange}
              />
            </div>
          </section>

          <section>
            <h2>{t('summary')}</h2>
            <textarea
              name="summary"
              placeholder={t('summaryPlaceholder')}
              value={data.summary}
              onChange={handleChange}
              rows={5}
            />
          </section>

          <section>
            <div className="section-header-flex">
              <h2>{t('experience')}</h2>
              <button type="button" className="add-btn-small" onClick={addExperience}>
                {t('add')}
              </button>
            </div>
            {data.experiences.map(exp => (
              <div key={exp.id} className="item-group">
                <div className="form-grid">
                  <input
                    placeholder={t('titlePlaceholder')}
                    value={exp.title}
                    onChange={e => updateExperience(exp.id, 'title', e.target.value)}
                  />
                  <input
                    placeholder={t('companyPlaceholder')}
                    value={exp.company}
                    onChange={e => updateExperience(exp.id, 'company', e.target.value)}
                  />
                </div>
                <input
                  placeholder={t('periodPlaceholder')}
                  value={exp.period}
                  onChange={e => updateExperience(exp.id, 'period', e.target.value)}
                />
                <textarea
                  placeholder={t('descPlaceholder')}
                  value={exp.description}
                  onChange={e => updateExperience(exp.id, 'description', e.target.value)}
                  rows={4}
                />
                <button
                  type="button"
                  className="remove-btn"
                  onClick={() => removeExperience(exp.id)}
                >
                  {t('remove')}
                </button>
              </div>
            ))}
            {data.experiences.length === 0 && (
              <p className="hint">{t('noExperiences')}</p>
            )}
          </section>

          <section>
            <div className="section-header-flex">
              <h2>{t('education')}</h2>
              <button type="button" className="add-btn-small" onClick={addEducation}>
                {t('add')}
              </button>
            </div>
            {data.education.map(edu => (
              <div key={edu.id} className="item-group">
                <div className="form-grid">
                  <input
                    placeholder={t('degreePlaceholder')}
                    value={edu.degree}
                    onChange={e => updateEducation(edu.id, 'degree', e.target.value)}
                  />
                  <input
                    placeholder={t('schoolPlaceholder')}
                    value={edu.school}
                    onChange={e => updateEducation(edu.id, 'school', e.target.value)}
                  />
                </div>
                <input
                  placeholder={t('eduPeriodPlaceholder')}
                  value={edu.period}
                  onChange={e => updateEducation(edu.id, 'period', e.target.value)}
                />
                <button
                  type="button"
                  className="remove-btn"
                  onClick={() => removeEducation(edu.id)}
                >
                  {t('remove')}
                </button>
              </div>
            ))}
            {data.education.length === 0 && (
              <p className="hint">{t('noEducation')}</p>
            )}
          </section>

          <section>
            <h2>{t('skills')}</h2>
            <input
              placeholder={t('skillsPlaceholder')}
              value={data.skills.join(', ')}
              onChange={handleSkillsChange}
            />
            <p className="hint">{t('skillsHint')}</p>
          </section>
        </main>
      ) : (
        <main className="cv-preview">
          {/* Hidden metadata string to guarantee 100% precision when re-importing site-generated PDFs */}
          <div className="cv-metadata-hidden" aria-hidden="true">
            {`%%CV_DATA_START%%${encodedCVData}%%CV_DATA_END%%`}
          </div>

          <header className="cv-header">
            <h1>{data.name || t('yourName')}</h1>
            <div className="contact-info">
              {data.email && <span>📧 {data.email}</span>}
              {data.phone && <span>📱 {data.phone}</span>}
              {data.linkedin && (
                <span>
                  🔗{' '}
                  <a href={data.linkedin} target="_blank" rel="noreferrer">
                    {t('linkedinLabel')}
                  </a>
                </span>
              )}
              {data.website && (
                <span>
                  🌐{' '}
                  <a href={data.website} target="_blank" rel="noreferrer">
                    {t('websiteLabel')}
                  </a>
                </span>
              )}
            </div>
          </header>

          {data.summary && (
            <section className="cv-section">
              <h2>{t('resumoSection')}</h2>
              <p className="summary-text">{tr(data.summary, data.summaryTranslations)}</p>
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
                  {exp.company && <div className="cv-item-sub">{exp.company}</div>}
                  {exp.description && (
                    <p className="cv-item-desc">{tr(exp.description, exp.descTranslations)}</p>
                  )}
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
                  {edu.school && <div className="cv-item-sub">{edu.school}</div>}
                </div>
              ))}
            </section>
          )}

          {data.skills.length > 0 && data.skills.some(s => s.trim()) && (
            <section className="cv-section">
              <h2>{t('skills')}</h2>
              <div className="skills-list">
                {data.skills
                  .filter(skill => skill.trim() !== '')
                  .map((skill, index) => (
                    <span key={index} className="skill-tag">
                      {skill}
                    </span>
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
