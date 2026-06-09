import { useState, useEffect } from 'react'
import './App.css'

interface Experience {
  id: string;
  title: string;
  company: string;
  period: string;
  description: string;
}

interface Education {
  id: string;
  degree: string;
  school: string;
  period: string;
}

interface CVData {
  name: string;
  email: string;
  phone: string;
  linkedin: string;
  website: string;
  summary: string;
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

function App() {
  const [data, setData] = useState<CVData>(() => {
    const saved = localStorage.getItem('cv-data');
    return saved ? JSON.parse(saved) : initialData;
  });

  const [activeTab, setActiveTab] = useState<'edit' | 'preview'>('edit');
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    const saved = localStorage.getItem('dark-mode');
    return saved === 'true';
  });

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

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    setData(prev => ({ ...prev, [name]: value }));
  };

  const addExperience = () => {
    setData(prev => ({
      ...prev,
      experiences: [...prev.experiences, { id: crypto.randomUUID(), title: '', company: '', period: '', description: '' }]
    }));
  };

  const updateExperience = (id: string, field: keyof Experience, value: string) => {
    setData(prev => ({
      ...prev,
      experiences: prev.experiences.map(exp => exp.id === id ? { ...exp, [field]: value } : exp)
    }));
  };

  const removeExperience = (id: string) => {
    setData(prev => ({
      ...prev,
      experiences: prev.experiences.filter(exp => exp.id !== id)
    }));
  };

  const addEducation = () => {
    setData(prev => ({
      ...prev,
      education: [...prev.education, { id: crypto.randomUUID(), degree: '', school: '', period: '' }]
    }));
  };

  const updateEducation = (id: string, field: keyof Education, value: string) => {
    setData(prev => ({
      ...prev,
      education: prev.education.map(edu => edu.id === id ? { ...edu, [field]: value } : edu)
    }));
  };

  const removeEducation = (id: string) => {
    setData(prev => ({
      ...prev,
      education: prev.education.filter(edu => edu.id !== id)
    }));
  };

  const handleSkillsChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setData(prev => ({ ...prev, skills: e.target.value.split(',').map(s => s.trim()) }));
  };

  const handlePrint = () => {
    setActiveTab('preview');
    setTimeout(() => window.print(), 100);
  };

  return (
    <div className="container">
      <header className="no-print">
        <h1>CV Generator</h1>
        <div className="controls">
          <button onClick={() => setDarkMode(!darkMode)} className="theme-toggle">
            {darkMode ? '☀️ Modo Claro' : '🌙 Modo Escuro'}
          </button>
          <button onClick={() => setActiveTab('edit')} className={activeTab === 'edit' ? 'active' : ''}>Editar</button>
          <button onClick={() => setActiveTab('preview')} className={activeTab === 'preview' ? 'active' : ''}>Visualizar</button>
          <button onClick={handlePrint} className="print-btn">Imprimir / PDF</button>
        </div>
      </header>

      {activeTab === 'edit' ? (
        <main className="edit-form no-print">
          <section>
            <h2>Dados Pessoais</h2>
            <input name="name" placeholder="Nome Completo" value={data.name} onChange={handleChange} />
            <input name="email" placeholder="Email" value={data.email} onChange={handleChange} />
            <input name="phone" placeholder="Telefone" value={data.phone} onChange={handleChange} />
            <input name="linkedin" placeholder="LinkedIn URL" value={data.linkedin} onChange={handleChange} />
            <input name="website" placeholder="Website / Portfolio" value={data.website} onChange={handleChange} />
          </section>

          <section>
            <h2>Resumo Profissional</h2>
            <textarea name="summary" placeholder="Escreva um breve resumo..." value={data.summary} onChange={handleChange} rows={4} />
          </section>

          <section>
            <h2>Experiência</h2>
            {data.experiences.map(exp => (
              <div key={exp.id} className="item-group">
                <input placeholder="Cargo" value={exp.title} onChange={e => updateExperience(exp.id, 'title', e.target.value)} />
                <input placeholder="Empresa" value={exp.company} onChange={e => updateExperience(exp.id, 'company', e.target.value)} />
                <input placeholder="Período (ex: Jan 2020 - Out 2023)" value={exp.period} onChange={e => updateExperience(exp.id, 'period', e.target.value)} />
                <textarea placeholder="Descrição das atividades" value={exp.description} onChange={e => updateExperience(exp.id, 'description', e.target.value)} rows={3} />
                <button className="remove-btn" onClick={() => removeExperience(exp.id)}>Remover</button>
              </div>
            ))}
            <button onClick={addExperience}>+ Adicionar Experiência</button>
          </section>

          <section>
            <h2>Educação</h2>
            {data.education.map(edu => (
              <div key={edu.id} className="item-group">
                <input placeholder="Grau / Curso" value={edu.degree} onChange={e => updateEducation(edu.id, 'degree', e.target.value)} />
                <input placeholder="Instituição" value={edu.school} onChange={e => updateEducation(edu.id, 'school', e.target.value)} />
                <input placeholder="Período" value={edu.period} onChange={e => updateEducation(edu.id, 'period', e.target.value)} />
                <button className="remove-btn" onClick={() => removeEducation(edu.id)}>Remover</button>
              </div>
            ))}
            <button onClick={addEducation}>+ Adicionar Educação</button>
          </section>

          <section>
            <h2>Habilidades</h2>
            <input placeholder="Habilidade 1, Habilidade 2, ..." value={data.skills.join(', ')} onChange={handleSkillsChange} />
            <p className="hint">Separe as habilidades por vírgula.</p>
          </section>
        </main>
      ) : (
        <main className="cv-preview">
          <header className="cv-header">
            <h1>{data.name || 'Seu Nome'}</h1>
            <div className="contact-info">
              {data.email && <span>{data.email}</span>}
              {data.phone && <span>{data.phone}</span>}
              {data.linkedin && <span><a href={data.linkedin} target="_blank" rel="noreferrer">LinkedIn</a></span>}
              {data.website && <span><a href={data.website} target="_blank" rel="noreferrer">Website</a></span>}
            </div>
          </header>

          {data.summary && (
            <section className="cv-section">
              <h2>Resumo</h2>
              <p>{data.summary}</p>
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
                  <div className="cv-item-sub">{exp.company}</div>
                  <p className="cv-item-desc">{exp.description}</p>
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
                  <div className="cv-item-sub">{edu.school}</div>
                </div>
              ))}
            </section>
          )}

          {data.skills.length > 0 && data.skills[0] !== "" && (
            <section className="cv-section">
              <h2>Habilidades</h2>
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
  )
}

export default App
