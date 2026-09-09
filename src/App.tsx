import React, { useState, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import i18n from './i18n';
import './App.css';
import { initialCVData, isCVDataEmpty } from './types/cv';
import type { CVData, Experience, Education, Testimonial, TranslationMap } from './types/cv';
import { PDFImporter } from './components/PDFImporter';
import { translateText } from './services/translation';
import { retrieveCV, pushCVSave, buildCloudKey } from './services/cloudSync';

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
    testimonials: (raw.testimonials || []).map(t => ({
      ...t,
      roleTranslations: sanitizeTranslationMap(t.roleTranslations),
      contentTranslations: sanitizeTranslationMap(t.contentTranslations),
    })),
  };
}

function hasMissingTranslations(cvData: CVData, targetLang: SupportedLang): boolean {
  if (targetLang === 'pt-BR') return false;

  if (cvData.summary?.trim() && !cvData.summaryTranslations?.[targetLang]) return true;

  for (const exp of cvData.experiences) {
    if (exp.title?.trim() && !exp.titleTranslations?.[targetLang]) return true;
    if (exp.description?.trim() && !exp.descTranslations?.[targetLang]) return true;
  }

  for (const edu of cvData.education) {
    if (edu.degree?.trim() && !edu.degreeTranslations?.[targetLang]) return true;
  }

  for (const t of cvData.testimonials || []) {
    if (t.role?.trim() && !t.roleTranslations?.[targetLang]) return true;
    if (t.content?.trim() && !t.contentTranslations?.[targetLang]) return true;
  }

  return false;
}

async function translateCVData(
  sourceData: CVData,
  targetLang: SupportedLang,
  fromLang: SupportedLang = 'pt-BR'
): Promise<CVData> {
  if (targetLang === fromLang) return sourceData;

  const newData = structuredClone(sourceData) as CVData;
  let changed = false;

  const getSourceText = (text: string, map?: TranslationMap): string => {
    if (map?.[fromLang]) return map[fromLang];
    return text;
  };

  // 1. Traduzir Resumo
  const summaryText = getSourceText(newData.summary, newData.summaryTranslations);
  if (summaryText && !newData.summaryTranslations?.[targetLang]) {
    const translated = await translateText(summaryText, fromLang, targetLang);
    if (translated !== null && !isCorruptedTranslation(translated)) {
      newData.summaryTranslations = {
        ...newData.summaryTranslations,
        [targetLang]: translated,
      };
      changed = true;
    }
  }

  // 2. Traduzir Experiências
  for (const exp of newData.experiences) {
    const titleText = getSourceText(exp.title, exp.titleTranslations);
    if (titleText && !exp.titleTranslations?.[targetLang]) {
      const translated = await translateText(titleText, fromLang, targetLang);
      if (translated !== null && !isCorruptedTranslation(translated)) {
        exp.titleTranslations = { ...exp.titleTranslations, [targetLang]: translated };
        changed = true;
      }
    }
    const descText = getSourceText(exp.description, exp.descTranslations);
    if (descText && !exp.descTranslations?.[targetLang]) {
      const translated = await translateText(descText, fromLang, targetLang);
      if (translated !== null && !isCorruptedTranslation(translated)) {
        exp.descTranslations = { ...exp.descTranslations, [targetLang]: translated };
        changed = true;
      }
    }
  }

  // 3. Traduzir Educação
  for (const edu of newData.education) {
    const degreeText = getSourceText(edu.degree, edu.degreeTranslations);
    if (degreeText && !edu.degreeTranslations?.[targetLang]) {
      const translated = await translateText(degreeText, fromLang, targetLang);
      if (translated !== null && !isCorruptedTranslation(translated)) {
        edu.degreeTranslations = { ...edu.degreeTranslations, [targetLang]: translated };
        changed = true;
      }
    }
  }

  // 4. Traduzir Depoimentos
  for (const t of newData.testimonials || []) {
    const roleText = getSourceText(t.role, t.roleTranslations);
    if (roleText && !t.roleTranslations?.[targetLang]) {
      const translated = await translateText(roleText, fromLang, targetLang);
      if (translated !== null && !isCorruptedTranslation(translated)) {
        t.roleTranslations = { ...t.roleTranslations, [targetLang]: translated };
        changed = true;
      }
    }
    const contentText = getSourceText(t.content, t.contentTranslations);
    if (contentText && !t.contentTranslations?.[targetLang]) {
      const translated = await translateText(contentText, fromLang, targetLang);
      if (translated !== null && !isCorruptedTranslation(translated)) {
        t.contentTranslations = { ...t.contentTranslations, [targetLang]: translated };
        changed = true;
      }
    }
  }

  return changed ? newData : sourceData;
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

  // Cloud Sync states
  const [cloudSyncStatus, setCloudSyncStatus] = useState<'idle' | 'syncing' | 'synced' | 'error'>('idle');
  const [cloudPromptData, setCloudPromptData] = useState<CVData | null>(null);
  const cloudIdRef = useRef<string | null>(null);
  const checkedCloudKeyRef = useRef<string>('');
  const lastAttemptedSignatureRef = useRef<string>('');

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

  // 1. Busca dados salvos na nuvem quando o usuário preenche Nome e Email
  useEffect(() => {
    const name = data.name?.trim();
    const email = data.email?.trim();
    if (!name || !email || !email.includes('@') || name.length < 2) return;

    const currentKey = buildCloudKey(name, email);
    if (checkedCloudKeyRef.current === currentKey) return;
    checkedCloudKeyRef.current = currentKey;

    let isMounted = true;
    retrieveCV(name, email).then(result => {
      if (!isMounted || !result) return;
      cloudIdRef.current = result.id;

      const remoteSanitized = sanitizeData(result.data);
      const isLocalEmpty =
        !data.summary?.trim() &&
        data.experiences.length === 0 &&
        data.education.length === 0 &&
        data.skills.length === 0 &&
        (!data.testimonials || data.testimonials.length === 0);

      if (isLocalEmpty) {
        setData(remoteSanitized);
        showNotification(t('cloudRestoredSuccess'));
      } else if (JSON.stringify(remoteSanitized) !== JSON.stringify(data)) {
        setCloudPromptData(remoteSanitized);
      }
    });

    return () => {
      isMounted = false;
    };
  }, [data.name, data.email]);

  // 2. Auto-save para nuvem com debounce
  useEffect(() => {
    const name = data.name?.trim();
    const email = data.email?.trim();
    if (!name || !email || !email.includes('@') || name.length < 2) return;
    if (cloudPromptData) return; // Não sobrescreve enquanto houver modal de restauração aberto

    setCloudSyncStatus('syncing');
    const timer = setTimeout(async () => {
      try {
        const id = await pushCVSave(name, email, data, cloudIdRef.current);
        if (id) {
          cloudIdRef.current = id;
          setCloudSyncStatus('synced');
        } else {
          setCloudSyncStatus('idle');
        }
      } catch {
        setCloudSyncStatus('error');
      }
    }, 1500);

    return () => clearTimeout(timer);
  }, [data, cloudPromptData]);

  // 3. Salva antes de fechar a aba via beacon (keepalive)
  useEffect(() => {
    const handleBeforeUnload = () => {
      if (data.name?.trim() && data.email?.trim() && data.email.includes('@')) {
        pushCVSave(data.name, data.email, data, cloudIdRef.current, true);
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [data]);

  // 4. Auto-traduz ao visualizar no modo Preview se houver textos novos ou pendentes
  useEffect(() => {
    if (activeTab !== 'preview' || currentLang === 'pt-BR') return;
    if (!hasMissingTranslations(data, currentLang)) return;

    const dataSig = `${currentLang}::${JSON.stringify(data)}`;
    if (lastAttemptedSignatureRef.current === dataSig) return;
    lastAttemptedSignatureRef.current = dataSig;

    let isMounted = true;
    setIsTranslating(true);
    translateCVData(data, currentLang, 'pt-BR')
      .then(translatedData => {
        if (isMounted && translatedData !== data) {
          setData(translatedData);
        }
      })
      .finally(() => {
        if (isMounted) setIsTranslating(false);
      });

    return () => {
      isMounted = false;
    };
  }, [activeTab, currentLang, data]);

  const handleImportSuccess = (importedData: CVData) => {
    setData(sanitizeData(importedData));
    setActiveTab('edit');
    showNotification(t('importSuccess'));
  };

  const handleClear = () => {
    if (window.confirm(t('clearConfirm'))) {
      setData(initialCVData);
      localStorage.removeItem('cv-data');
      cloudIdRef.current = null;
      checkedCloudKeyRef.current = '';
      showNotification(t('clear') + ' - OK');
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    setData(prev => {
      if (name === 'summary') {
        return { ...prev, summary: value, summaryTranslations: undefined };
      }
      return { ...prev, [name]: value };
    });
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
      experiences: prev.experiences.map(exp => {
        if (exp.id !== id) return exp;
        if (field === 'title') {
          return { ...exp, title: value, titleTranslations: undefined };
        }
        if (field === 'description') {
          return { ...exp, description: value, descTranslations: undefined };
        }
        return { ...exp, [field]: value };
      }),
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
      education: prev.education.map(edu => {
        if (edu.id !== id) return edu;
        if (field === 'degree') {
          return { ...edu, degree: value, degreeTranslations: undefined };
        }
        return { ...edu, [field]: value };
      }),
    }));
  };

  const removeEducation = (id: string) => {
    setData(prev => ({
      ...prev,
      education: prev.education.filter(edu => edu.id !== id),
    }));
  };

  const addTestimonial = () => {
    setData(prev => ({
      ...prev,
      testimonials: [
        ...(prev.testimonials || []),
        { id: crypto.randomUUID(), role: '', company: '', content: '' },
      ],
    }));
  };

  const updateTestimonial = (id: string, field: keyof Testimonial, value: string) => {
    setData(prev => ({
      ...prev,
      testimonials: (prev.testimonials || []).map(t => {
        if (t.id !== id) return t;
        if (field === 'role') {
          return { ...t, role: value, roleTranslations: undefined };
        }
        if (field === 'content') {
          return { ...t, content: value, contentTranslations: undefined };
        }
        return { ...t, [field]: value };
      }),
    }));
  };

  const removeTestimonial = (id: string) => {
    setData(prev => ({
      ...prev,
      testimonials: (prev.testimonials || []).filter(t => t.id !== id),
    }));
  };

  const handleSkillsChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setData(prev => ({
      ...prev,
      skills: e.target.value.split(',').map(s => s.trim()),
    }));
  };

  const handleTabChange = async (tab: 'edit' | 'preview') => {
    setActiveTab(tab);
    if (tab === 'preview' && currentLang !== 'pt-BR' && hasMissingTranslations(data, currentLang)) {
      setIsTranslating(true);
      try {
        const translatedData = await translateCVData(data, currentLang, 'pt-BR');
        if (translatedData !== data) setData(translatedData);
      } finally {
        setIsTranslating(false);
      }
    }
  };

  const handlePrint = async () => {
    if (currentLang !== 'pt-BR' && hasMissingTranslations(data, currentLang)) {
      setIsTranslating(true);
      try {
        const translatedData = await translateCVData(data, currentLang, 'pt-BR');
        if (translatedData !== data) setData(translatedData);
      } finally {
        setIsTranslating(false);
      }
    }
    setActiveTab('preview');
    setTimeout(() => window.print(), 150);
  };

  const changeLanguage = async (lang: SupportedLang) => {
    if (lang === currentLang) return;

    setCurrentLang(lang);
    localStorage.setItem('cv-language', lang);
    await i18n.changeLanguage(lang);

    if (lang !== 'pt-BR') {
      setIsTranslating(true);
      try {
        const translatedData = await translateCVData(data, lang, 'pt-BR');
        if (translatedData !== data) setData(translatedData);
      } finally {
        setIsTranslating(false);
      }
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
      {cloudPromptData && (
        <div className="modal-backdrop no-print">
          <div className="modal-dialog">
            <div className="modal-header">
              <span className="modal-icon">☁️</span>
              <h3>{t('cloudModalTitle')}</h3>
            </div>
            <p className="modal-desc">{t('cloudModalDesc')}</p>
            <div className="modal-preview-box">
              <strong>{cloudPromptData.name}</strong> {cloudPromptData.email && <span>({cloudPromptData.email})</span>}
              {cloudPromptData.summary && (
                <p className="modal-preview-text">
                  {cloudPromptData.summary.length > 140
                    ? `${cloudPromptData.summary.slice(0, 140)}...`
                    : cloudPromptData.summary}
                </p>
              )}
            </div>
            <div className="modal-actions">
              <button
                type="button"
                className="modal-btn-confirm"
                onClick={() => {
                  setData(sanitizeData(cloudPromptData));
                  setCloudPromptData(null);
                  showNotification(t('cloudRestoredSuccess'));
                }}
              >
                {t('cloudModalRestore')}
              </button>
              <button
                type="button"
                className="modal-btn-cancel"
                onClick={() => setCloudPromptData(null)}
              >
                {t('cloudModalIgnore')}
              </button>
            </div>
          </div>
        </div>
      )}

      <header className="no-print">
        <div className="header-brand">
          <div className="title-row">
            <h1>{t('title')}</h1>
            {data.name?.trim() && data.email?.trim() && (
              <span className={`cloud-badge cloud-badge-${cloudSyncStatus}`} title="Abra API Cloud Sync">
                {cloudSyncStatus === 'syncing' && `⏳ ${t('cloudSyncing')}`}
                {cloudSyncStatus === 'synced' && t('cloudSynced')}
                {cloudSyncStatus === 'idle' && t('cloudSynced')}
                {cloudSyncStatus === 'error' && '⚠️ Offline'}
              </span>
            )}
          </div>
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
            onClick={() => handleTabChange('edit')}
            className={activeTab === 'edit' ? 'active' : ''}
          >
            {t('edit')}
          </button>
          <button
            onClick={() => handleTabChange('preview')}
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
            <div className="section-header-flex">
              <div>
                <h2>{t('testimonials')}</h2>
                <p className="hint">{t('testimonialsHint')}</p>
              </div>
              <button type="button" className="add-btn-small" onClick={addTestimonial}>
                {t('add')}
              </button>
            </div>
            {(data.testimonials || []).map(item => (
              <div key={item.id} className="item-group">
                <div className="form-grid">
                  <input
                    placeholder={t('testimonialRolePlaceholder')}
                    value={item.role}
                    onChange={e => updateTestimonial(item.id, 'role', e.target.value)}
                  />
                  <input
                    placeholder={t('testimonialCompanyPlaceholder')}
                    value={item.company || ''}
                    onChange={e => updateTestimonial(item.id, 'company', e.target.value)}
                  />
                </div>
                <textarea
                  placeholder={t('testimonialContentPlaceholder')}
                  value={item.content}
                  onChange={e => updateTestimonial(item.id, 'content', e.target.value)}
                  rows={3}
                />
                <button
                  type="button"
                  className="remove-btn"
                  onClick={() => removeTestimonial(item.id)}
                >
                  {t('remove')}
                </button>
              </div>
            ))}
            {(!data.testimonials || data.testimonials.length === 0) && (
              <p className="hint">{t('noTestimonials')}</p>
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

          {data.testimonials && data.testimonials.length > 0 && data.testimonials.some(t => t.content?.trim()) && (
            <section className="cv-section">
              <h2>{t('testimonials')}</h2>
              <div className="testimonials-list">
                {data.testimonials
                  .filter(t => t.content?.trim())
                  .map(item => (
                    <div key={item.id} className="cv-testimonial-card">
                      <p className="cv-testimonial-text">
                        “{tr(item.content, item.contentTranslations)}”
                      </p>
                      <div className="cv-testimonial-author">
                        — <strong>{tr(item.role, item.roleTranslations)}</strong>
                        {item.company && <span> · {item.company}</span>}
                      </div>
                    </div>
                  ))}
              </div>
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
