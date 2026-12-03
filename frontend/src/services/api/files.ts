/** Addresses of uploaded documents. Show one with dispatch(openDocument({ path, name })) – see features/documents. */

/** Admin: a document of a registration application. */
export const adminDocumentUrl = (applicationId: number, documentId: number) => `/admin/applications/${applicationId}/documents/${documentId}`;

/** Admin: a document of an annual audit. */
export const adminAuditDocumentUrl = (auditId: number, documentId: number) => `/admin/audits/${auditId}/documents/${documentId}`;

/** Employer: a document of the company's own annual audit. */
export const employerAuditDocumentUrl = (auditId: number, documentId: number) => `/employer/audits/${auditId}/documents/${documentId}/file`;

/** Employer: one of the employer's own documents. */
export const employerDocumentUrl = (documentId: number) => `/employer/documents/${documentId}/file`;
