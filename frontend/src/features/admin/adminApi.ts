/** ESSI officer: sign-in, dashboard, establishments, workers and their dependents, registration and change-request review. */
import { baseApi } from '@/services/api/baseApi';
import type {
  AdminAudit, AdminAuditDetail, AdminDashboard, AdminEmployer, AdminEmployerDetail, AdminWorker, AdminWorkerDetail, ApplicationDetail, ApplicationList, ApplicationStatus,
  AdminProfile, AuditTrailEntry, ChangeRequest, Dependent, DependentInput, Eligibility, Message, PartnerKey, PartnerKeyCreated, PartnerKind, TokenResponse,
} from '@/services/api/types';

export interface WorkerQuery {
  q?: string;
  status?: string;
  employer_id?: number;
  offset?: number;
  limit?: number;
}

const DEPENDENT_TAGS = ['AdminWorkers', 'AdminDashboard', 'AdminEmployers', 'Employees'] as const;

export const adminApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    adminLogin: build.mutation<TokenResponse, { username: string; password: string }>({
      query: (body) => ({ url: '/admin/login', method: 'POST', body }),
    }),
    /** The signed-in staff member chooses their own password (also ends the "must change" state of a new or reset account). */
    changeAdminPassword: build.mutation<TokenResponse, { current_password: string; new_password: string }>({
      query: (body) => ({ url: '/admin/change-password', method: 'POST', body }),
    }),
    getAdminProfile: build.query<AdminProfile, void>({
      query: () => '/admin/profile',
      providesTags: ['StaffProfile'],
    }),
    /** Own name, e-mail (where reset codes go) and mobile number; the current password confirms it. */
    updateAdminProfile: build.mutation<AdminProfile, { current_password: string; full_name?: string; email?: string; mobile?: string }>({
      query: (body) => ({ url: '/admin/profile', method: 'PUT', body }),
      invalidatesTags: ['StaffProfile'],
    }),
    /** Forgot password (signed out): a code goes to the e-mail / mobile on the account. */
    requestAdminPasswordReset: build.mutation<Message, { username: string }>({
      query: (body) => ({ url: '/admin/password-reset/request', method: 'POST', body }),
    }),
    confirmAdminPasswordReset: build.mutation<Message, { username: string; code: string; new_password: string }>({
      query: (body) => ({ url: '/admin/password-reset/confirm', method: 'POST', body }),
    }),
    getAuditTrail: build.query<AuditTrailEntry[], { ein?: string; limit?: number }>({
      query: ({ ein, limit = 200 }) => ({ url: '/admin/audit', params: { limit, ...(ein ? { ein } : {}) } }),
      providesTags: ['AuditTrail'],
    }),
    getAdminDashboard: build.query<AdminDashboard, void>({
      query: () => '/admin/dashboard',
      providesTags: ['AdminDashboard'],
    }),
    getAdminEmployers: build.query<AdminEmployer[], { q?: string; status?: string }>({
      query: ({ q, status }) => ({ url: '/admin/employers', params: { ...(q ? { q } : {}), ...(status ? { status } : {}) } }),
      providesTags: ['AdminEmployers'],
    }),
    getAdminEmployer: build.query<AdminEmployerDetail, number>({
      query: (id) => `/admin/employers/${id}`,
      providesTags: ['AdminEmployers', 'AdminWorkers'],
    }),
    getAdminWorkers: build.query<{ total: number; items: AdminWorker[] }, WorkerQuery>({
      query: (p) => ({ url: '/admin/employees', params: Object.fromEntries(Object.entries(p).filter(([, v]) => v !== '' && v !== undefined)) }),
      providesTags: ['AdminWorkers'],
    }),
    getAdminWorker: build.query<AdminWorkerDetail, number>({
      query: (id) => `/admin/employees/${id}`,
      providesTags: ['AdminWorkers'],
    }),
    addDependent: build.mutation<Dependent, { employeeId: number; body: DependentInput }>({
      query: ({ employeeId, body }) => ({ url: `/admin/employees/${employeeId}/dependents`, method: 'POST', body }),
      invalidatesTags: [...DEPENDENT_TAGS],
    }),
    updateDependent: build.mutation<Dependent, { id: number; body: DependentInput }>({
      query: ({ id, body }) => ({ url: `/admin/dependents/${id}`, method: 'PUT', body }),
      invalidatesTags: [...DEPENDENT_TAGS],
    }),
    deleteDependent: build.mutation<Message, number>({
      query: (id) => ({ url: `/admin/dependents/${id}`, method: 'DELETE' }),
      invalidatesTags: [...DEPENDENT_TAGS],
    }),
    getApplications: build.query<ApplicationList, ApplicationStatus>({
      query: (status) => ({ url: '/admin/applications', params: { status } }),
      providesTags: ['Applications'],
    }),
    getApplication: build.query<ApplicationDetail, number>({
      query: (id) => `/admin/applications/${id}`,
      providesTags: ['Applications'],
    }),
    postProgress: build.mutation<ApplicationDetail, { id: number; stage: number; note: string }>({
      query: ({ id, ...body }) => ({ url: `/admin/applications/${id}/progress`, method: 'POST', body }),
      invalidatesTags: ['Applications', 'Outbox'],
    }),
    /** Send the application back for correction (not a rejection): a reason and the documents to upload again. */
    returnApplication: build.mutation<ApplicationDetail, { id: number; reason: string; documents: { doc_type: string; note: string }[] }>({
      query: ({ id, ...body }) => ({ url: `/admin/applications/${id}/return`, method: 'POST', body }),
      invalidatesTags: ['Applications', 'Outbox'],
    }),
    approveApplication: build.mutation<ApplicationDetail, number>({
      query: (id) => ({ url: `/admin/applications/${id}/approve`, method: 'POST' }),
      invalidatesTags: ['Applications', 'Outbox', 'AdminDashboard', 'AdminEmployers'],
    }),
    rejectApplication: build.mutation<ApplicationDetail, { id: number; reason: string }>({
      query: ({ id, reason }) => ({ url: `/admin/applications/${id}/reject`, method: 'POST', body: { reason } }),
      invalidatesTags: ['Applications', 'Outbox'],
    }),
    getChangeRequestsForReview: build.query<ChangeRequest[], string>({
      query: (status) => ({ url: '/admin/change-requests', params: { status } }),
      providesTags: ['ChangeRequests'],
    }),
    decideChangeRequest: build.mutation<ChangeRequest, { id: number; status: string; remarks?: string }>({
      query: ({ id, ...body }) => ({ url: `/admin/change-requests/${id}/decision`, method: 'POST', body }),
      invalidatesTags: ['ChangeRequests', 'Profile', 'Notifications', 'Outbox'],
    }),
    getAdminAudits: build.query<AdminAudit[], string | void>({
      query: (status) => ({ url: '/admin/audits', params: status ? { status } : {} }),
      providesTags: ['Audits'],
    }),
    getAdminAudit: build.query<AdminAuditDetail, number>({
      query: (id) => `/admin/audits/${id}`,
      providesTags: ['Audits'],
    }),
    openAudits: build.mutation<{ created: number; skipped: number }, { year: number; due_date: string; employer_id?: number }>({
      query: (body) => ({ url: '/admin/audits', method: 'POST', body }),
      invalidatesTags: ['Audits', 'Outbox'],
    }),
    assessAudit: build.mutation<AdminAuditDetail, { id: number; assessed_contribution: number; remarks: string }>({
      query: ({ id, ...body }) => ({ url: `/admin/audits/${id}/assess`, method: 'POST', body }),
      invalidatesTags: ['Audits', 'Outbox'],
    }),
    returnAudit: build.mutation<AdminAuditDetail, { id: number; remarks: string }>({
      query: ({ id, ...body }) => ({ url: `/admin/audits/${id}/return`, method: 'POST', body }),
      invalidatesTags: ['Audits', 'Outbox'],
    }),
    settleAudit: build.mutation<AdminAuditDetail, { id: number; reference: string }>({
      query: ({ id, ...body }) => ({ url: `/admin/audits/${id}/settle`, method: 'POST', body }),
      invalidatesTags: ['Audits'],
    }),
    extendAudit: build.mutation<AdminAuditDetail, { id: number; due_date: string }>({
      query: ({ id, due_date }) => ({ url: `/admin/audits/${id}/extend`, method: 'POST', body: { due_date } }),
      invalidatesTags: ['Audits', 'Outbox'],
    }),
    extendAudits: build.mutation<{ updated: number; skipped: number }, { year: number; due_date: string; audit_ids?: number[] }>({
      query: (body) => ({ url: '/admin/audits/extend', method: 'POST', body }),
      invalidatesTags: ['Audits', 'Outbox'],
    }),
    setAuditPopup: build.mutation<AdminAuditDetail, { id: number; enabled: boolean }>({
      query: ({ id, enabled }) => ({ url: `/admin/audits/${id}/popup`, method: 'POST', body: { enabled } }),
      invalidatesTags: ['Audits'],
    }),
    setAuditsPopup: build.mutation<{ updated: number }, { year?: number; enabled: boolean }>({
      query: (body) => ({ url: '/admin/audits/popup', method: 'POST', body }),
      invalidatesTags: ['Audits'],
    }),
    getPartnerKeys: build.query<PartnerKey[], void>({
      query: () => '/admin/partner-keys',
      providesTags: ['PartnerKeys'],
    }),
    createPartnerKey: build.mutation<PartnerKeyCreated, { name: string; kind: PartnerKind }>({
      query: (body) => ({ url: '/admin/partner-keys', method: 'POST', body }),
      invalidatesTags: ['PartnerKeys'],
    }),
    revokePartnerKey: build.mutation<PartnerKey, number>({
      query: (id) => ({ url: `/admin/partner-keys/${id}/revoke`, method: 'POST' }),
      invalidatesTags: ['PartnerKeys'],
    }),
    deletePartnerKey: build.mutation<Message, number>({
      query: (id) => ({ url: `/admin/partner-keys/${id}`, method: 'DELETE' }),
      invalidatesTags: ['PartnerKeys'],
    }),
    checkEligibility: build.mutation<Eligibility, string>({
      // a mutation, not a query: every check is a fresh lookup and is written to the audit trail
      query: (number) => ({ url: `/admin/eligibility/${encodeURIComponent(number.trim())}` }),
    }),
  }),
});

export const {
  useGetAdminDashboardQuery, useGetAdminEmployersQuery, useGetAdminEmployerQuery, useGetAdminWorkersQuery, useGetAdminWorkerQuery,
  useAddDependentMutation, useUpdateDependentMutation, useDeleteDependentMutation,
  useAdminLoginMutation, useChangeAdminPasswordMutation, useGetAdminProfileQuery, useUpdateAdminProfileMutation, useRequestAdminPasswordResetMutation, useConfirmAdminPasswordResetMutation, useGetAuditTrailQuery, useGetApplicationsQuery, useGetApplicationQuery, usePostProgressMutation, useApproveApplicationMutation, useReturnApplicationMutation,
  useRejectApplicationMutation, useGetChangeRequestsForReviewQuery, useDecideChangeRequestMutation,
  useGetAdminAuditsQuery, useGetAdminAuditQuery, useOpenAuditsMutation, useAssessAuditMutation, useReturnAuditMutation, useSettleAuditMutation, useExtendAuditMutation, useExtendAuditsMutation, useSetAuditPopupMutation, useSetAuditsPopupMutation,
  useGetPartnerKeysQuery, useCreatePartnerKeyMutation, useRevokePartnerKeyMutation, useDeletePartnerKeyMutation, useCheckEligibilityMutation,
} = adminApi;
