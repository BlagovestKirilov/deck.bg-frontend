import apiClient from './apiClient';
import {ProfileResponse, SettingsResponse, StatsResponse} from '../types/user.types';
import {t} from '../i18n';

export const userService = {
    getProfile: async (signal?: AbortSignal): Promise<ProfileResponse> => {
        const {data} = await apiClient.get<ProfileResponse>('/user/profile', {signal});
        return data;
    },
    /** The statistics page: the record at every game. */
    getStats: async (signal?: AbortSignal): Promise<StatsResponse> => {
        const {data} = await apiClient.get<StatsResponse>('/user/stats', {signal});
        return data;
    },
    /** The settings page: name, address, whether it is confirmed, language. */
    getSettings: async (signal?: AbortSignal): Promise<SettingsResponse> => {
        const {data} = await apiClient.get<SettingsResponse>('/user/settings', {signal});
        return data;
    },
    resendEmail: async (): Promise<{ success: boolean; message: string }> => {
        try {
            await apiClient.post('/user/confirm-email');
            return { success: true, message: t('profile.emailSent') };
        } catch (error: any) {
            if (error.response?.status === 400) {
                return { success: false, message: t('profile.alreadyConfirmed') };
            }
            throw error;
        }
    },
    changePassword: async (currentPassword: string, newPassword: string): Promise<{ success: boolean; message: string }> => {
        try {
            const { data } = await apiClient.post<{ token?: string; refreshToken?: string } | ''>(
                '/user/change-password', { currentPassword, newPassword });
            // Changing the password ends every session from before it, this
            // one included: the answer carries the pair that replaces it.
            if (data && data.token) localStorage.setItem('token', data.token);
            if (data && data.refreshToken) localStorage.setItem('refreshToken', data.refreshToken);
            return { success: true, message: t('profile.passwordChanged') };
        } catch (error: any) {
            if (error.response?.status === 400) {
                const errorMessage = error.response?.data?.message || '';
                if (errorMessage === 'Username or password is incorrect.') {
                    return { success: false, message: t('profile.currentWrong') };
                }
                return { success: false, message: t('profile.passwordNotChanged') };
            }
            throw error;
        }
    },
    /**
     * Confirms the deletion with the token from the email. Unauthenticated —
     * the person following the link is usually logged out. The token goes in
     * the body, not the query string, so it stays out of access logs.
     */
    confirmDeletion: async (token: string): Promise<boolean> => {
        try {
            await apiClient.post('/user/confirm-deletion', { token });
            return true;
        } catch (error: any) {
            if (error.response?.status === 400) return false;
            throw error;
        }
    },
    sendUserDeletionEmail: async (password: string): Promise<{ success: boolean; message: string }> => {
        try {
            await apiClient.post('/user/delete-user', { password });
            return { success: true, message: t('profile.deleteEmailSent') };
        } catch (error: any) {
            if (error.response?.status === 400) {
                return { success: false, message: t('profile.wrongPassword') };
            }
            throw error;
        }
    },
}
