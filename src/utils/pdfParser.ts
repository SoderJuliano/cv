import * as pdfjsLib from 'pdfjs-dist';
import pdfjsWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { initialCVData } from '../types/cv';
import type { CVData } from '../types/cv';

// Configure worker for Vite environment
pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorker;

interface TextItem {
  str: string;
  x: number;
  y: number;
  page: number;
}

interface ReconstructedLine {
  page: number;
  y: number;
  text: string;
}

function isDateLine(text: string): boolean {
  const months = '(janeiro|fevereiro|março|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro|jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez|january|february|march|april|may|june|july|august|september|october|november|december|present|presente|atual)';
  const pattern = new RegExp(`(${months}\\s+de\\s+\\d{4}|${months}\\s+\\d{4}|\\d{4})\\s*[-–—·]\\s*(${months}\\s+de\\s+\\d{4}|${months}\\s+\\d{4}|\\d{4}|${months})`, 'i');
  return pattern.test(text);
}

function reconstructLines(items: TextItem[]): ReconstructedLine[] {
  const lines: ReconstructedLine[] = [];
  let currentLine: TextItem[] = [];
  let currentY: number | null = null;
  let currentPage: number | null = null;

  for (const item of items) {
    if (currentPage !== item.page || currentY === null || Math.abs(currentY - item.y) > 4) {
      if (currentLine.length > 0 && currentY !== null && currentPage !== null) {
        currentLine.sort((a, b) => a.x - b.x);
        lines.push({ page: currentPage, y: currentY, text: currentLine.map(i => i.str).join(' ').trim() });
      }
      currentLine = [item];
      currentY = item.y;
      currentPage = item.page;
    } else {
      currentLine.push(item);
    }
  }

  if (currentLine.length > 0 && currentY !== null && currentPage !== null) {
    currentLine.sort((a, b) => a.x - b.x);
    lines.push({ page: currentPage, y: currentY, text: currentLine.map(i => i.str).join(' ').trim() });
  }

  return lines;
}

function parseLinkedInPDF(leftLines: ReconstructedLine[], rightLines: ReconstructedLine[]): CVData {
  const result: CVData = {
    ...initialCVData,
    experiences: [],
    education: [],
    skills: [],
  };

  // 1. Process Left Column (Contacts, Skills)
  let currentLeftSec = '';
  for (const item of leftLines) {
    const line = item.text.trim();
    if (!line) continue;

    if (/^Contato|^Contact/i.test(line)) {
      currentLeftSec = 'contact';
      continue;
    } else if (/^Principais competências|^Top Skills/i.test(line)) {
      currentLeftSec = 'skills';
      continue;
    } else if (/^Certifications|^Certificações|^Idiomas|^Languages/i.test(line)) {
      currentLeftSec = 'certs';
      continue;
    }

    if (currentLeftSec === 'contact') {
      if (line.includes('@') && !result.email) {
        result.email = line;
      } else if (/linkedin\.com/i.test(line) && !result.linkedin) {
        result.linkedin = line.startsWith('http') ? line : 'https://' + line;
      } else if (/\.(app|com|io|dev|me|org|net|br)/i.test(line) && !line.includes('linkedin.com') && !result.website) {
        result.website = line.startsWith('http') ? line : 'https://' + line;
      } else if (/^\+?\d[\d\s()-]{6,}\d$/.test(line) || /\(Mobile\)|\(Home\)/i.test(line)) {
        const cleaned = line.replace(/\(Mobile\)|\(Home\)/gi, '').trim();
        if (cleaned && !result.phone) result.phone = cleaned;
      }
    } else if (currentLeftSec === 'skills') {
      if (line && !line.startsWith('(')) {
        result.skills.push(line);
      }
    }
  }

  // 2. Process Right Column (Name, Summary, Experience, Education)
  let section: 'header' | 'summary' | 'experience' | 'education' = 'header';
  const summaryLines: string[] = [];
  const expLines: string[] = [];
  const eduLines: string[] = [];

  for (const item of rightLines) {
    const line = item.text.trim();
    if (!line) continue;

    if (/^Resumo$|^Summary$/i.test(line)) {
      section = 'summary';
      continue;
    } else if (/^Experiência$|^Experience$/i.test(line)) {
      section = 'experience';
      continue;
    } else if (/^Formação acadêmica$|^Education$/i.test(line)) {
      section = 'education';
      continue;
    }

    if (section === 'header') {
      if (!result.name) {
        result.name = line;
      }
    } else if (section === 'summary') {
      summaryLines.push(line);
    } else if (section === 'experience') {
      expLines.push(line);
    } else if (section === 'education') {
      eduLines.push(line);
    }
  }

  result.summary = summaryLines.join('\n\n');

  // Parse Experiences
  const dateIndices: number[] = [];
  for (let i = 0; i < expLines.length; i++) {
    if (isDateLine(expLines[i])) {
      dateIndices.push(i);
    }
  }

  let lastCompany = '';
  for (let idx = 0; idx < dateIndices.length; idx++) {
    const dateIdx = dateIndices[idx];
    const period = expLines[dateIdx];
    const title = expLines[dateIdx - 1] || '';

    const prevDateIdx = idx > 0 ? dateIndices[idx - 1] : -1;
    const company = dateIdx - 2 > prevDateIdx ? expLines[dateIdx - 2] : lastCompany;
    lastCompany = company;

    // Determine description lines
    const nextStartIdx = idx < dateIndices.length - 1
      ? dateIndices[idx + 1] - (dateIndices[idx + 1] - 2 > dateIdx ? 2 : 1)
      : expLines.length;

    let descStart = dateIdx + 1;
    if (descStart < nextStartIdx && /Brazil|Brasil|United States|Estados Unidos|Região|,/i.test(expLines[descStart])) {
      descStart++;
    }

    const descLines = expLines.slice(descStart, nextStartIdx);

    result.experiences.push({
      id: crypto.randomUUID(),
      title,
      company,
      period,
      description: descLines.join('\n'),
    });
  }

  // Parse Education
  let currentEduSchool = '';
  for (let i = 0; i < eduLines.length; i++) {
    const line = eduLines[i];
    const periodMatch = line.match(/[·•-]?\s*\(([\d]{4}\s*[-–—]\s*[\d]{4}|[\d]{4})\)/);
    if (periodMatch) {
      const period = periodMatch[1];
      const degree = line.replace(/[·•-]?\s*\([\d]{4}\s*[-–—]\s*[\d]{4}\)|[·•-]?\s*\([\d]{4}\)/, '').trim().replace(/^[·•,\s]+|[·•,\s]+$/g, '');
      result.education.push({
        id: crypto.randomUUID(),
        school: currentEduSchool || 'Instituição de Ensino',
        degree,
        period,
      });
      currentEduSchool = '';
    } else {
      if (!currentEduSchool) {
        currentEduSchool = line;
      } else {
        result.education.push({
          id: crypto.randomUUID(),
          school: currentEduSchool,
          degree: line,
          period: '',
        });
        currentEduSchool = '';
      }
    }
  }

  return result;
}

function parseStandardPDF(lines: ReconstructedLine[]): CVData {
  const result: CVData = {
    ...initialCVData,
    experiences: [],
    education: [],
    skills: [],
  };

  let currentSection = 'header';
  const summaryLines: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].text.trim();
    if (!line) continue;

    if (/^Resumo$|^Summary$/i.test(line)) {
      currentSection = 'summary';
      continue;
    } else if (/^Experiência Profissional$|^Experiência$|^Experience$/i.test(line)) {
      currentSection = 'experience';
      continue;
    } else if (/^Educação$|^Education$|^Formação Acadêmica$/i.test(line)) {
      currentSection = 'education';
      continue;
    } else if (/^Habilidades$|^Skills$/i.test(line)) {
      currentSection = 'skills';
      continue;
    }

    if (currentSection === 'header') {
      if (!result.name) {
        result.name = line;
      } else {
        if (line.includes('@')) result.email = line;
        else if (/linkedin\.com/i.test(line)) result.linkedin = line.startsWith('http') ? line : 'https://' + line;
        else if (/^\+?\d[\d\s()-]{6,}\d$/.test(line)) result.phone = line;
        else if (/\.(com|org|net|app|dev|io)/i.test(line)) result.website = line.startsWith('http') ? line : 'https://' + line;
      }
    } else if (currentSection === 'summary') {
      summaryLines.push(line);
    } else if (currentSection === 'skills') {
      const items = line.split(/[,•|]/).map(s => s.trim()).filter(Boolean);
      result.skills.push(...items);
    }
  }

  result.summary = summaryLines.join('\n\n');
  return result;
}

export async function parsePDFFile(file: File): Promise<CVData> {
  const arrayBuffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer) }).promise;

  const leftItems: TextItem[] = [];
  const rightItems: TextItem[] = [];
  const allItems: TextItem[] = [];
  let fullText = '';

  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();

    const pageItems: TextItem[] = (content.items as Array<{ str?: string; transform?: number[] }>)
      .filter(item => typeof item.str === 'string' && item.str.trim() !== '' && Array.isArray(item.transform) && item.transform[5] > 20)
      .map(item => ({
        str: (item.str || '').trim(),
        x: Math.round(item.transform?.[4] ?? 0),
        y: Math.round(item.transform?.[5] ?? 0),
        page: i,
      }));

    pageItems.sort((a, b) => b.y - a.y);

    const left = pageItems.filter(item => item.x < 190);
    const right = pageItems.filter(item => item.x >= 190);

    leftItems.push(...left);
    rightItems.push(...right);
    allItems.push(...pageItems);

    fullText += ' ' + pageItems.map(it => it.str).join(' ');
  }

  // 1. Check for encoded CV Generator JSON payload
  const metaMatch = fullText.match(/%%CV_DATA_START%%(.*?)%%CV_DATA_END%%/);
  if (metaMatch && metaMatch[1]) {
    try {
      const jsonStr = decodeURIComponent(escape(atob(metaMatch[1].trim())));
      const parsed = JSON.parse(jsonStr) as CVData;
      if (parsed && typeof parsed === 'object') {
        return {
          ...initialCVData,
          ...parsed,
          experiences: parsed.experiences?.map(exp => ({ ...exp, id: exp.id || crypto.randomUUID() })) || [],
          education: parsed.education?.map(edu => ({ ...edu, id: edu.id || crypto.randomUUID() })) || [],
          skills: parsed.skills || [],
        };
      }
    } catch {
      // fallback to visual parsing
    }
  }

  // 2. Detect LinkedIn format
  const isLinkedIn =
    leftItems.some(it => /Contato|Principais competências|Certifications/i.test(it.str)) ||
    allItems.some(it => /linkedin\.com|Page \d+ of \d+/i.test(it.str));

  if (isLinkedIn && leftItems.length > 0) {
    const leftLines = reconstructLines(leftItems);
    const rightLines = reconstructLines(rightItems);
    return parseLinkedInPDF(leftLines, rightLines);
  }

  // 3. Fallback: Parse generic / CV generator layout
  const allLines = reconstructLines(allItems);
  return parseStandardPDF(allLines);
}
