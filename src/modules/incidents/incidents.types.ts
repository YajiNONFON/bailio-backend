import type { IncidentStatus, Urgency } from '../../generated/enums.js';
export interface IncidentView { id: string; unit: { id: string; label: string; propertyId: string }; tenant: { id: string; name: string } | null; category: string; description: string; urgency: Urgency; status: IncidentStatus; createdAt: Date; commentCount: number }
export interface CommentView { id: string; author: { id: string; name: string; role: string }; text: string; createdAt: Date }
