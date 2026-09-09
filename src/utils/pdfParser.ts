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

/**
 * Merges visual lines into paragraphs.
 * If lines are closely spaced vertically (diff <= 18 points), they are treated as wrapped lines of the same paragraph (joined with a space).
 * If there is a larger vertical gap (diff > 18 points) or a page change, a new paragraph (\n\n) is created.
 */
function mergeTextLines(lines: ReconstructedLine[]): string {
  if (lines.length === 0) return '';
  const paragraphs: string[] = [];
  let currentPara: string[] = [];
  let lastY: number | null = null;
  let lastPage: number | null = null;

  for (const item of lines) {
    const text = item.text.trim();
    if (!text) continue;

    const isNewParagraph =
      lastY !== null &&
      lastPage !== null &&
      (lastPage !== item.page || Math.abs(lastY - item.y) > 18);

    if (isNewParagraph && currentPara.length > 0) {
      paragraphs.push(currentPara.join(' '));
      currentPara = [];
    }

    currentPara.push(text);
    lastY = item.y;
    lastPage = item.page;
  }

  if (currentPara.length > 0) {
    paragraphs.push(currentPara.join(' '));
  }

  return paragraphs.join('\n\n');
}

/**
 * Merges description lines for experiences.
 * Respects bullet points and wraps multi-line sentences cleanly.
 */
function mergeDescriptionLines(lines: ReconstructedLine[]): string {
  if (lines.length === 0) return '';
  const resultLines: string[] = [];
  let currentChunk = '';
  let lastY: number | null = null;
  let lastPage: number | null = null;

  for (const item of lines) {
    const text = item.text.trim();
    if (!text) continue;

    const isBullet = /^[•·\-*–—\u2022\u2023\u25E6\u2043\u2219]|\d+\.\s/.test(text);
    const isNewBlock =
      lastY !== null &&
      lastPage !== null &&
      (lastPage !== item.page || Math.abs(lastY - item.y) > 18 || isBullet);

    if (isNewBlock && currentChunk) {
      resultLines.push(currentChunk);
      currentChunk = '';
    }

    if (currentChunk) {
      currentChunk += ' ' + text;
    } else {
      currentChunk = text;
    }

    lastY = item.y;
    lastPage = item.page;
  }

  if (currentChunk) {
    resultLines.push(currentChunk);
  }

  return resultLines.join('\n');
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
      const cleanSkill = line.replace(/\s*\([^)]*\)/g, '').trim();
      if (cleanSkill && !result.skills.includes(cleanSkill)) {
        result.skills.push(cleanSkill);
      }
    }
  }

  // 2. Process Right Column (Name, Summary, Experience, Education)
  let section: 'header' | 'summary' | 'experience' | 'education' = 'header';
  const summaryLineItems: ReconstructedLine[] = [];
  const expLineItems: ReconstructedLine[] = [];
  const eduLineItems: ReconstructedLine[] = [];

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
      summaryLineItems.push(item);
    } else if (section === 'experience') {
      expLineItems.push(item);
    } else if (section === 'education') {
      eduLineItems.push(item);
    }
  }

  // Correctly merge summary paragraphs without creating blank lines for wrapped lines
  result.summary = mergeTextLines(summaryLineItems);

  // Parse Experiences
  const dateIndices: number[] = [];
  for (let i = 0; i < expLineItems.length; i++) {
    if (isDateLine(expLineItems[i].text)) {
      dateIndices.push(i);
    }
  }

  let lastCompany = '';
  for (let idx = 0; idx < dateIndices.length; idx++) {
    const dateIdx = dateIndices[idx];
    const period = expLineItems[dateIdx].text.trim();
    const title = expLineItems[dateIdx - 1]?.text.trim() || '';

    const prevDateIdx = idx > 0 ? dateIndices[idx - 1] : -1;
    const company = dateIdx - 2 > prevDateIdx ? expLineItems[dateIdx - 2]?.text.trim() : lastCompany;
    lastCompany = company;

    // Determine description lines
    const nextStartIdx = idx < dateIndices.length - 1
      ? dateIndices[idx + 1] - (dateIndices[idx + 1] - 2 > dateIdx ? 2 : 1)
      : expLineItems.length;

    let descStart = dateIdx + 1;
    if (descStart < nextStartIdx && /Brazil|Brasil|United States|Estados Unidos|Região|,/i.test(expLineItems[descStart]?.text)) {
      descStart++;
    }

    const descItems = expLineItems.slice(descStart, nextStartIdx);

    result.experiences.push({
      id: crypto.randomUUID(),
      title,
      company,
      period,
      description: mergeDescriptionLines(descItems),
    });
  }

  // Parse Education
  let currentEduSchool = '';
  for (let i = 0; i < eduLineItems.length; i++) {
    const line = eduLineItems[i].text.trim();
    const periodMatch = line.match(/[·•-]?\s*\(([\d]{4}\s*[-–—]\s*[\d]{4}|[\d]{4})\)/);
    if (periodMatch) {
      const period = periodMatch[1];
      const degree = line.replace(/[·•-]?\s*\([\d]{4}\s*[-–—]\s*[\d]{4}\)|[·•-]?\s*\([\d]{4}\)/, '').trim().replace(/^[·•,\s]+|[·•,\s]+$/g, '');
      result.education.push({
        id: crypto.randomUUID(),
        school: currentEduSchool || 'Instituição de Ensino',
        degree: degree || line,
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
  const summaryLineItems: ReconstructedLine[] = [];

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
      summaryLineItems.push(lines[i]);
    } else if (currentSection === 'skills') {
      const items = line.split(/[,•|]/).map(s => s.trim()).filter(Boolean);
      result.skills.push(...items);
    }
  }

  result.summary = mergeTextLines(summaryLineItems);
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
          testimonials: parsed.testimonials?.map(t => ({ ...t, id: t.id || crypto.randomUUID() })) || [],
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
