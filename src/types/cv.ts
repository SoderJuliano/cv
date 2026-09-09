export interface TranslationMap {
  [lang: string]: string;
}

export interface Experience {
  id: string;
  title: string;
  company: string;
  period: string;
  description: string;
  titleTranslations?: TranslationMap;
  descTranslations?: TranslationMap;
}

export interface Education {
  id: string;
  degree: string;
  school: string;
  period: string;
  degreeTranslations?: TranslationMap;
}

export interface Testimonial {
  id: string;
  role: string;
  company?: string;
  content: string;
  roleTranslations?: TranslationMap;
  contentTranslations?: TranslationMap;
}

export interface CVData {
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
  testimonials?: Testimonial[];
}

export const initialCVData: CVData = {
  name: '',
  email: '',
  phone: '',
  linkedin: '',
  website: '',
  summary: '',
  experiences: [],
  education: [],
  skills: [],
  testimonials: [],
};

export function isCVDataEmpty(data: CVData): boolean {
  return (
    !data.name?.trim() &&
    !data.email?.trim() &&
    !data.phone?.trim() &&
    !data.linkedin?.trim() &&
    !data.website?.trim() &&
    !data.summary?.trim() &&
    (!data.experiences || data.experiences.length === 0) &&
    (!data.education || data.education.length === 0) &&
    (!data.skills || data.skills.filter(s => s?.trim()).length === 0) &&
    (!data.testimonials || data.testimonials.length === 0)
  );
}

