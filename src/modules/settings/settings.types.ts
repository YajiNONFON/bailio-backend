export interface PlatformSettings {
  platformName: string; primaryColor: string; currency: string; vocabulary: 'Locataire' | 'Résident';
  periodicities: { MENSUELLE: boolean; TRIMESTRIELLE: boolean; SEMESTRIELLE: boolean; ANNUELLE: boolean };
  modules: { announcements: boolean; expenses: boolean; deposit: boolean; reports: boolean };
  noticeDays: number; toleranceDays: number; advanceMonths: number; dueDay: number | null;
  notifications: { app: boolean; email: boolean; whatsapp: boolean }; feeCatalog: string[];
}
