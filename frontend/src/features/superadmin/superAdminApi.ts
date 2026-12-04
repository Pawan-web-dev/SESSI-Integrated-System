/** Super admin: Directorates and staff accounts. (Partner keys and the audit trail use the shared calls in features/admin/adminApi.ts.) */
import { baseApi } from '@/services/api/baseApi';
import type { Directorate, DirectorateInput, StaffAccount, StaffInput, StaffIssued, SuperOverview } from '@/services/api/types';

export const superAdminApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    getSuperOverview: build.query<SuperOverview, void>({
      query: () => '/super/overview',
      providesTags: ['SuperOverview'],
    }),
    getDirectorates: build.query<Directorate[], void>({
      query: () => '/super/directorates',
      providesTags: ['Directorates'],
    }),
    createDirectorate: build.mutation<Directorate, DirectorateInput>({
      query: (body) => ({ url: '/super/directorates', method: 'POST', body }),
      invalidatesTags: ['Directorates', 'SuperOverview'],
    }),
    updateDirectorate: build.mutation<Directorate, { code: string; name?: string; active?: boolean; districts?: string[] }>({
      query: ({ code, ...body }) => ({ url: `/super/directorates/${code}`, method: 'PUT', body }),
      invalidatesTags: ['Directorates', 'SuperOverview'],
    }),
    getStaff: build.query<StaffAccount[], void>({
      query: () => '/super/staff',
      providesTags: ['Staff'],
    }),
    /** The answer holds the temporary password: it is shown once and never again. */
    createStaff: build.mutation<StaffIssued, StaffInput>({
      query: (body) => ({ url: '/super/staff', method: 'POST', body }),
      invalidatesTags: ['Staff', 'Directorates', 'SuperOverview'],
    }),
    updateStaff: build.mutation<StaffAccount, { id: number; full_name?: string; active?: boolean; directorate_code?: string; email?: string; mobile?: string }>({
      query: ({ id, ...body }) => ({ url: `/super/staff/${id}`, method: 'PUT', body }),
      invalidatesTags: ['Staff', 'Directorates', 'SuperOverview'],
    }),
    unlockStaff: build.mutation<StaffAccount, number>({
      query: (id) => ({ url: `/super/staff/${id}/unlock`, method: 'POST' }),
      invalidatesTags: ['Staff'],
    }),
    resetStaffPassword: build.mutation<StaffIssued, number>({
      query: (id) => ({ url: `/super/staff/${id}/reset-password`, method: 'POST' }),
      invalidatesTags: ['Staff'],
    }),
  }),
});

export const {
  useGetSuperOverviewQuery, useGetDirectoratesQuery, useCreateDirectorateMutation, useUpdateDirectorateMutation,
  useGetStaffQuery, useCreateStaffMutation, useUpdateStaffMutation, useResetStaffPasswordMutation, useUnlockStaffMutation,
} = superAdminApi;
