export interface AssignmentView { id: string; propertyId: string; agencyId: string; agencyName: string; status: 'ACTIVE' | 'ENDED'; startedOn: Date; endedOn: Date | null }
