import { useState, useEffect } from 'react';
import './App.css';
import { initialCVData, isCVDataEmpty } from './types/cv';
import type { CVData, Experience, Education } from './types/cv';
import { PDFImporter } from './components/PDFImporter';

function App() {
  const [data, setData] = useState<CVData>(() => {
    const saved = localStorage.getItem('cv-data');
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch {
        return initialCVData;
      }
    }
    return initialCVData;
  });

  const [manualMode, setManualMode] = useState<boolean>(() => {
    const saved = localStorage.getItem('cv-data');
    return saved ? !isCVDataEmpty(JSON.parse(saved)) : false;
  });

  const [activeTab, setActiveTab] = useState<'edit' | 'preview'>('edit');
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    const saved = localStorage.getItem('dark-mode');
    return saved === 'true';
  });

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
    setData(importedData);
    setManualMode(true);
    setActiveTab('edit');
    showNotification('✓ Dados importados do PDF com sucesso! Você pode editá-los abaixo.');
  };

  const handleClear = () => {
    if (window.confirm('Tem certeza que deseja limpar todos os dados do currículo e recomeçar?')) {
      setData(initialCVData);
      setManualMode(false);
      localStorage.removeItem('cv-data');
      showNotification('Dados limpos com sucesso.');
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

  const isEmpty = isCVDataEmpty(data);
  const showEmptyHero = isEmpty && !manualMode;

  // Encode JSON safely for embedding into printable view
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
          <h1>CV Generator</h1>
          <span className="badge-subtitle">com importação de PDF & LinkedIn</span>
        </div>
        <div className="controls">
          <button onClick={() => setDarkMode(!darkMode)} className="theme-toggle" title="Alternar tema claro/escuro">
            {darkMode ? '☀️ Claro' : '🌙 Escuro'}
          </button>
          
          <PDFImporter onImportSuccess={handleImportSuccess} />

          {!isEmpty && (
            <button onClick={handleClear} className="clear-btn" title="Limpar dados e começar novo CV">
              🗑️ Limpar
            </button>
          )}

          <button onClick={() => setActiveTab('edit')} className={activeTab === 'edit' ? 'active' : ''}>
            Editar
          </button>
          <button onClick={() => setActiveTab('preview')} className={activeTab === 'preview' ? 'active' : ''}>
            Visualizar
          </button>
          <button onClick={handlePrint} className="print-btn">
            🖨️ Imprimir / PDF
          </button>
        </div>
      </header>

      {notification && (
        <div className="notification-banner no-print">
          <span>{notification}</span>
          <button onClick={() => setNotification(null)}>✕</button>
        </div>
      )}

      {activeTab === 'edit' ? (
        showEmptyHero ? (
          <PDFImporter
            isHeroMode
            onImportSuccess={handleImportSuccess}
            onStartManual={() => setManualMode(true)}
          />
        ) : (
          <main className="edit-form no-print">
            <section>
              <h2>Dados Pessoais</h2>
              <div className="form-grid">
                <input name="name" placeholder="Nome Completo" value={data.name} onChange={handleChange} />
                <input name="email" placeholder="Email" value={data.email} onChange={handleChange} />
                <input name="phone" placeholder="Telefone / Celular" value={data.phone} onChange={handleChange} />
                <input name="linkedin" placeholder="LinkedIn URL" value={data.linkedin} onChange={handleChange} />
                <input name="website" placeholder="Website / Portfólio" value={data.website} onChange={handleChange} />
              </div>
            </section>

            <section>
              <h2>Resumo Profissional</h2>
              <textarea
                name="summary"
                placeholder="Escreva um breve resumo da sua trajetória profissional..."
                value={data.summary}
                onChange={handleChange}
                rows={5}
              />
            </section>

            <section>
              <div className="section-header-flex">
                <h2>Experiência Profissional</h2>
                <button type="button" className="add-btn-small" onClick={addExperience}>+ Adicionar</button>
              </div>
              {data.experiences.map(exp => (
                <div key={exp.id} className="item-group">
                  <div className="form-grid">
                    <input
                      placeholder="Cargo"
                      value={exp.title}
                      onChange={e => updateExperience(exp.id, 'title', e.target.value)}
                    />
                    <input
                      placeholder="Empresa"
                      value={exp.company}
                      onChange={e => updateExperience(exp.id, 'company', e.target.value)}
                    />
                  </div>
                  <input
                    placeholder="Período (ex: Julho de 2022 - Presente)"
                    value={exp.period}
                    onChange={e => updateExperience(exp.id, 'period', e.target.value)}
                  />
                  <textarea
                    placeholder="Descrição das atividades e responsabilidades..."
                    value={exp.description}
                    onChange={e => updateExperience(exp.id, 'description', e.target.value)}
                    rows={4}
                  />
                  <button className="remove-btn" onClick={() => removeExperience(exp.id)}>
                    Remover
                  </button>
                </div>
              ))}
              {data.experiences.length === 0 && (
                <p className="hint">Nenhuma experiência adicionada.</p>
              )}
            </section>

            <section>
              <div className="section-header-flex">
                <h2>Educação e Formação Acadêmica</h2>
                <button type="button" className="add-btn-small" onClick={addEducation}>+ Adicionar</button>
              </div>
              {data.education.map(edu => (
                <div key={edu.id} className="item-group">
                  <div className="form-grid">
                    <input
                      placeholder="Grau / Curso (ex: Tecnólogo em Análise de Sistemas)"
                      value={edu.degree}
                      onChange={e => updateEducation(edu.id, 'degree', e.target.value)}
                    />
                    <input
                      placeholder="Instituição de Ensino"
                      value={edu.school}
                      onChange={e => updateEducation(edu.id, 'school', e.target.value)}
                    />
                  </div>
                  <input
                    placeholder="Período (ex: 2018 - 2019)"
                    value={edu.period}
                    onChange={e => updateEducation(edu.id, 'period', e.target.value)}
                  />
                  <button className="remove-btn" onClick={() => removeEducation(edu.id)}>
                    Remover
                  </button>
                </div>
              ))}
              {data.education.length === 0 && (
                <p className="hint">Nenhuma formação adicionada.</p>
              )}
            </section>

            <section>
              <h2>Principais Competências / Habilidades</h2>
              <input
                placeholder="TypeScript, Java, React, Docker, Spring Boot, ..."
                value={data.skills.join(', ')}
                onChange={handleSkillsChange}
              />
              <p className="hint">Separe as habilidades por vírgula.</p>
            </section>
          </main>
        )
      ) : (
        <main className="cv-preview">
          {/* Hidden metadata string to guarantee 100% precision when re-importing site-generated PDFs */}
          <div className="cv-metadata-hidden" aria-hidden="true">
            {`%%CV_DATA_START%%${encodedCVData}%%CV_DATA_END%%`}
          </div>

          <header className="cv-header">
            <h1>{data.name || 'Seu Nome'}</h1>
            <div className="contact-info">
              {data.email && <span>📧 {data.email}</span>}
              {data.phone && <span>📱 {data.phone}</span>}
              {data.linkedin && (
                <span>
                  🔗 <a href={data.linkedin} target="_blank" rel="noreferrer">LinkedIn</a>
                </span>
              )}
              {data.website && (
                <span>
                  🌐 <a href={data.website} target="_blank" rel="noreferrer">Portfólio / Site</a>
                </span>
              )}
            </div>
          </header>

          {data.summary && (
            <section className="cv-section">
              <h2>Resumo</h2>
              <p className="summary-text">{data.summary}</p>
            </section>
          )}

          {data.experiences.length > 0 && (
            <section className="cv-section">
              <h2>Experiência Profissional</h2>
              {data.experiences.map(exp => (
                <div key={exp.id} className="cv-item">
                  <div className="cv-item-header">
                    <strong>{exp.title}</strong>
                    <span>{exp.period}</span>
                  </div>
                  {exp.company && <div className="cv-item-sub">{exp.company}</div>}
                  {exp.description && <p className="cv-item-desc">{exp.description}</p>}
                </div>
              ))}
            </section>
          )}

          {data.education.length > 0 && (
            <section className="cv-section">
              <h2>Educação</h2>
              {data.education.map(edu => (
                <div key={edu.id} className="cv-item">
                  <div className="cv-item-header">
                    <strong>{edu.degree}</strong>
                    <span>{edu.period}</span>
                  </div>
                  {edu.school && <div className="cv-item-sub">{edu.school}</div>}
                </div>
              ))}
            </section>
          )}

          {data.skills.length > 0 && data.skills.some(s => s.trim()) && (
            <section className="cv-section">
              <h2>Habilidades</h2>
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
