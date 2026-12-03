import { USE_SUPABASE } from './config';
import * as local from './authService.local';
import * as remote from './authService.supabase';

/** Escolhe a implementação: Supabase (com .env) ou modo demonstração local. A interface é a mesma. */
const impl: typeof local = USE_SUPABASE ? (remote as unknown as typeof local) : local;

export const listUsers = impl.listUsers;
export const getSessionUser = impl.getSessionUser;
export const login = impl.login;
export const loginDemo = impl.loginDemo;
export const register = impl.register;
export const logout = impl.logout;
export const updateProfile = impl.updateProfile;
export const changePassword = impl.changePassword;
export const requestPasswordReset = impl.requestPasswordReset;
