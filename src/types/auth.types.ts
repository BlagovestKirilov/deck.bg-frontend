export interface AuthRequest {
    username: string;
    password: string;
    email?: string;
    /** At registration: the language the site was in, so the confirmation email is too. */
    language?: 'bg' | 'en';
}

// Your Java AuthResponse with @JsonInclude(NON_NULL)
export interface AuthResponse {
    status: string;
    message: string;
    token?: string;
    refreshToken?: string;
    /** The session's name - sent for a guest, whose name the server made up. */
    username?: string;
}

export interface ApiError {
    error?: string;
    message: string;
}