import React, { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { CVData } from '../types/cv';
import { parsePDFFile } from '../utils/pdfParser';

interface PDFImporterProps {
  onImportSuccess: (data: CVData) => void;
  isHeroMode?: boolean;
  onStartManual?: () => void;
}

export const PDFImporter: React.FC<PDFImporterProps> = ({
  onImportSuccess,
  isHeroMode = false,
  onStartManual,
}) => {
  const { t } = useTranslation();
  const [isDragging, setIsDragging] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const processFile = async (file: File) => {
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      setErrorMessage('Por favor, selecione um arquivo em formato PDF.');
      return;
    }

    setErrorMessage(null);
    setIsLoading(true);

    try {
      const parsedData = await parsePDFFile(file);
      onImportSuccess(parsedData);
    } catch (err) {
      console.error('Erro ao processar PDF:', err);
      setErrorMessage('Não foi possível extrair os dados do PDF. Verifique se o arquivo está legível.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      processFile(file);
    }
    // Reset value so same file can be chosen again if needed
    e.target.value = '';
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      processFile(file);
    }
  };

  if (isHeroMode) {
    return (
      <div className="empty-state-card">
        <div
          className={`dropzone ${isDragging ? 'dragging' : ''} ${isLoading ? 'loading' : ''}`}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          onClick={() => !isLoading && fileInputRef.current?.click()}
        >
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleFileChange}
            accept=".pdf,application/pdf"
            style={{ display: 'none' }}
          />

          {isLoading ? (
            <div className="importer-loading">
              <div className="spinner"></div>
              <h3>Extraindo informações do PDF...</h3>
              <p>Mapeando dados pessoais, experiências, formação e competências.</p>
            </div>
          ) : (
            <>
              <div className="dropzone-icon">📄</div>
              <h2>Comece importando seu currículo ou perfil</h2>
              <p className="dropzone-subtitle">
                Arraste e solte aqui o <strong>PDF exportado do LinkedIn</strong> ou um <strong>PDF gerado por este site</strong>.
              </p>
              <button
                type="button"
                className="import-action-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  fileInputRef.current?.click();
                }}
              >
                📁 Selecionar arquivo PDF
              </button>

              <div className="supported-tags">
                <span className="badge">✓ PDF do LinkedIn</span>
                <span className="badge">✓ PDF do CV Generator</span>
                <span className="badge">✓ 100% no seu navegador</span>
              </div>
            </>
          )}

          {errorMessage && <div className="importer-error">{errorMessage}</div>}
        </div>

        {onStartManual && !isLoading && (
          <div className="manual-fallback">
            <span>ou</span>
            <button type="button" className="text-button" onClick={onStartManual}>
              ✍️ Preencher manualmente
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <>
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleFileChange}
        accept=".pdf,application/pdf"
        style={{ display: 'none' }}
      />
      <button
        type="button"
        className="controls-btn import-toolbar-btn"
        onClick={() => fileInputRef.current?.click()}
        disabled={isLoading}
        title="Carregar informações de um PDF do LinkedIn ou gerado anteriormente"
      >
        {isLoading ? '⏳ Carregando...' : `📥 ${t('importPdf')}`}
      </button>
      {errorMessage && (
        <div className="toast-error" onClick={() => setErrorMessage(null)}>
          {errorMessage} ✕
        </div>
      )}
    </>
  );
};
